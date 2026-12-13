import * as z from "zod";
import type { Assessment } from "./assessment-model.ts";
import { feasibilitySteps, type StepId } from "../app/prototype.ts";

const text = z.string().trim().max(4000);
const id = z.string().min(1).max(100).regex(/^[\w-]+$/);
const amount = z.number().finite().min(0).max(1e12).nullable();
export const costBases = ["Additional investment", "Total investment", "Not specified"] as const;
export const technicalStatuses = ["Not checked", "Feasible", "Needs specialist", "Not feasible"] as const;
export const scenarioSchema = z.strictObject({
  id, title: z.string().trim().max(200), measures: text, componentIds: z.array(id).max(100),
  technicalStatus: z.enum(technicalStatuses), technicalFinding: text, specialistCheck: text,
  benefitType: z.enum(["Energy savings", "Energy generation"]),
  costBasis: z.enum(costBases).default("Additional investment"), costLow: amount, costHigh: amount, savingsLow: amount, savingsHigh: amount, estimateNote: text, source: text,
}).superRefine((row, ctx) => {
  for (const [low, high] of [["costLow", "costHigh"], ["savingsLow", "savingsHigh"]] as const) {
    if (row[low] !== null && row[high] !== null && row[low]! > row[high]!) ctx.addIssue({ code: "custom", path: [high], message: "The high estimate must be at least the low estimate." });
  }
  if (new Set(row.componentIds).size !== row.componentIds.length) ctx.addIssue({ code: "custom", path: ["componentIds"], message: "Choose each component once." });
});
export const feasibilityDataSchema = z.strictObject({
  reviewed: z.boolean(), reviewNotes: text, scenarios: z.array(scenarioSchema).max(20),
  baselineScope: z.string().trim().max(500), baselineKwh: amount,
  selectedScenarioId: z.string().max(100), decisionReason: text, decisionQuestions: text,
}).superRefine((data, ctx) => {
  if (new Set(data.scenarios.map(row => row.id)).size !== data.scenarios.length) ctx.addIssue({ code: "custom", path: ["scenarios"], message: "Each scenario needs a unique ID." });
  if (data.selectedScenarioId && !data.scenarios.some(row => row.id === data.selectedScenarioId)) ctx.addIssue({ code: "custom", path: ["selectedScenarioId"], message: "Choose an existing scenario." });
});
export type RenovationScenario = z.infer<typeof scenarioSchema>;
export type FeasibilityData = z.infer<typeof feasibilityDataSchema>;
export type FeasibilityRecord = { revision: number; buildingRevision: number; reviewedRevision: number | null; updatedAt: string; completed: StepId[]; data: FeasibilityData };
export function emptyFeasibility(): FeasibilityData {
  return { reviewed: false, reviewNotes: "", scenarios: [], baselineScope: "", baselineKwh: null, selectedScenarioId: "", decisionReason: "", decisionQuestions: "" };
}
export function newScenario(id: string): RenovationScenario {
  return { id, title: "", measures: "", componentIds: [], technicalStatus: "Not checked", technicalFinding: "", specialistCheck: "", benefitType: "Energy savings", costBasis: "Additional investment", costLow: null, costHigh: null, savingsLow: null, savingsHigh: null, estimateNote: "", source: "" };
}
export function feasibilityMissing(data: FeasibilityData, step: StepId, assessment?: Assessment): string[] {
  const rows = data.scenarios;
  if (step === "2.1.1") return data.reviewed ? [] : ["Review the saved building information and confirm the review."];
  if (step === "2.1.2") {
    const missing = rows.length < 1 ? ["Define at least one scenario. Add alternatives or a maintenance-only baseline if useful."] : [];
    rows.forEach((row, index) => {
      if (!row.title || !row.measures) missing.push(`Add a name and scope for scenario ${index + 1}.`);
      if (assessment && row.componentIds.some(id => !assessment.components.some(component => component.id === id))) missing.push(`Review removed component links in ${row.title || "scenario " + (index + 1)}.`);
    });
    return missing;
  }
  if (!rows.length) return ["Define the scenarios in 2.1.2 first."];
  if (step === "2.1.3") return rows.flatMap(row => row.technicalStatus === "Not checked" || !row.technicalFinding ? [`Record the technical status and finding for ${row.title || "this scenario"}.`] : row.technicalStatus === "Needs specialist" && !row.specialistCheck ? [`Describe the specialist check for ${row.title}.`] : []);
  const viable = rows.filter(row => row.technicalStatus !== "Not feasible");
  if (step === "2.1.4") return [
    ...(!viable.length ? ["Keep at least one feasible scenario to compare, or revise the scenarios in 2.1.2."] : []),
    ...(!data.baselineScope ? ["State which energy use the comparison covers."] : []),
    ...viable.flatMap(row => (row.costLow === null || row.costHigh === null || row.savingsLow === null || row.savingsHigh === null) && !row.estimateNote ? [`Add estimate ranges or explain what is still unknown for ${row.title}.`] : []),
  ];
  const selected = viable.find(row => row.id === data.selectedScenarioId);
  return [...(!selected ? ["Choose a scenario to work out further."] : []), ...(!data.decisionReason ? ["Explain the proposed choice for the owners meeting."] : [])];
}
export function feasibleCompleted(record: FeasibilityRecord | null, buildingRevision: number | undefined, assessmentComplete: boolean): StepId[] {
  return record && assessmentComplete && record.reviewedRevision === buildingRevision ? record.completed : [];
}

/** One actionable next task, including the save and explicit completion actions. */
export function feasibilityTaskStatus(data: FeasibilityData, step: StepId, assessment: Assessment | undefined, state: { completed: StepId[]; dirty: boolean; buildingDirty?: boolean; assessmentComplete: boolean }) {
  if (state.completed.includes(step) && !state.dirty && !state.buildingDirty) return "No to-dos open for this step.";
  if (state.buildingDirty) return "Save or discard the changes in 1.3 before finishing this step.";
  const missing = feasibilityMissing(data, step, assessment);
  if (missing.length) return missing[0];
  if (state.dirty) return `Save feasibility data above, then choose Complete ${step}.`;
  if (!state.assessmentComplete) return `Save and complete 1.3 before completing ${step}.`;
  const index = feasibilitySteps.findIndex(item => item.id === step);
  const previous = feasibilitySteps.slice(0, index).find(item => !state.completed.includes(item.id));
  if (previous) return `Complete ${previous.id} first, then choose Complete ${step} above.`;
  return `Everything needed is saved. Choose Complete ${step} above to finish this step.`;
}
/** Editing an earlier input reopens dependent later steps, preserving their data. */
export function firstChangedStep(before: FeasibilityData, after: FeasibilityData): number {
  const segments = (data: FeasibilityData) => [
    [data.reviewed, data.reviewNotes],
    data.scenarios.map(({ id, title, measures, componentIds }) => ({ id, title, measures, componentIds })),
    data.scenarios.map(({ id, technicalStatus, technicalFinding, specialistCheck }) => ({ id, technicalStatus, technicalFinding, specialistCheck })),
    [data.baselineScope, data.baselineKwh, data.scenarios.map(({ id, benefitType, costBasis, costLow, costHigh, savingsLow, savingsHigh, estimateNote, source }) => ({ id, benefitType, costBasis, costLow, costHigh, savingsLow, savingsHigh, estimateNote, source }))],
    [data.selectedScenarioId, data.decisionReason, data.decisionQuestions],
  ];
  const old = segments(before), next = segments(after);
  const index = old.findIndex((value, i) => JSON.stringify(value) !== JSON.stringify(next[i]));
  return index < 0 ? feasibilitySteps.length : index;
}
export function comparisonRows(data: FeasibilityData) {
  return data.scenarios.map(row => ({ ...row,
    lowPercent: row.benefitType === "Energy savings" && data.baselineKwh && row.savingsLow !== null ? row.savingsLow / data.baselineKwh * 100 : null,
    highPercent: row.benefitType === "Energy savings" && data.baselineKwh && row.savingsHigh !== null ? row.savingsHigh / data.baselineKwh * 100 : null,
  }));
}

/** Valid, bounded context for chat; no invented estimates or sliced JSON. */
export function feasibilityContext(data: FeasibilityData) {
  const preferred = data.scenarios.find(row => row.id === data.selectedScenarioId);
  const ordered = preferred ? [preferred, ...data.scenarios.filter(row => row.id !== preferred.id)] : data.scenarios;
  const result = { reviewed: data.reviewed, reviewNotes: data.reviewNotes.slice(0, 250), baselineScope: data.baselineScope, baselineKwh: data.baselineKwh,
    scenarioCount: data.scenarios.length, preferredScenario: preferred?.title.slice(0, 100) ?? null, scenarios: ordered.slice(0, 8).map(row => ({ ...row, title: row.title.slice(0, 100), componentIds: row.componentIds.slice(0, 4), measures: row.measures.slice(0, 120), technicalFinding: row.technicalFinding.slice(0, 100), specialistCheck: row.specialistCheck.slice(0, 100), estimateNote: row.estimateNote.slice(0, 100), source: row.source.slice(0, 80) })),
    selectedScenarioId: data.selectedScenarioId, decisionReason: data.decisionReason.slice(0, 400), decisionQuestions: data.decisionQuestions.slice(0, 200) };
  while (JSON.stringify(result).length > 3000 && result.scenarios.length) result.scenarios.pop();
  return result;
}
