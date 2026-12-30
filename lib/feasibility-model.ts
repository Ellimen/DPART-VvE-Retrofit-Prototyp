import * as z from "zod";
import { scenarioDocumentStartTodo } from "./scenario-documents.ts";
import { matchingEstimateSources } from "./estimate-notice.ts";
import { earlierTechnicalSources } from "./technical-provenance.ts";
import { feasibilityTextIssues } from "./text-quality.ts";
import type { Assessment } from "./assessment-model.ts";
import { feasibilitySteps, type StepId } from "../app/prototype.ts";

const text = z.string().trim().max(4000);
const id = z.string().min(1).max(100).regex(/^[\w-]+$/);
const amount = z.number().finite().min(0).max(1e12).nullable();
export const costBases = ["Additional investment", "Total investment", "Not specified"] as const;
export const technicalStatuses = ["Not checked", "Feasible", "Needs specialist", "Not feasible"] as const;
export const estimateFields = ["costLow", "costHigh", "savingsLow", "savingsHigh", "costBasis"] as const;
const estimateProvenanceSchema = z.strictObject({
  field: z.enum(estimateFields), value: z.union([z.number().finite(), z.string().max(100)]),
  source: z.string().max(500), quote: z.string().max(900), origin: z.enum(["document", "message"]),
  costBasis: z.enum(costBases).optional(), benefitType: z.enum(["Energy savings", "Energy generation"]).optional(),
  acceptedInStep: z.enum(["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"]).optional(),
});
const technicalProvenanceSchema = z.strictObject({
  field: z.enum(["technicalStatus", "technicalFinding", "specialistCheck"]), value: z.string().max(4000),
  source: z.string().max(500), quote: z.string().max(900), origin: z.enum(["document", "message", "scenario"]),
  acceptedInStep: z.enum(["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"]).optional(),
});
export const scenarioSchema = z.strictObject({
  id, title: z.string().trim().max(200), measures: text, componentIds: z.array(id).max(100),
  technicalStatus: z.enum(technicalStatuses), technicalFinding: text, specialistCheck: text,
  benefitType: z.enum(["Energy savings", "Energy generation"]),
  costBasis: z.enum(costBases).default("Additional investment"), costLow: amount, costHigh: amount, savingsLow: amount, savingsHigh: amount, estimateNote: text, source: text,
  additionalBenefits: text.default(""), decisionRemarks: text.default(""),
  estimateProvenance: z.array(estimateProvenanceSchema).max(10).default([]),
  technicalProvenance: z.array(technicalProvenanceSchema).max(3).default([]),
}).superRefine((row, ctx) => {
  for (const [low, high] of [["costLow", "costHigh"], ["savingsLow", "savingsHigh"]] as const) {
    if (row[low] !== null && row[high] !== null && row[low]! > row[high]!) ctx.addIssue({ code: "custom", path: [high], message: "The high estimate must be at least the low estimate." });
  }
  if (new Set(row.componentIds).size !== row.componentIds.length) ctx.addIssue({ code: "custom", path: ["componentIds"], message: "Choose each component once." });
});
export const feasibilityDataSchema = z.strictObject({
  reviewed: z.boolean(), reviewNotes: text, scenarios: z.array(scenarioSchema).max(20),
  // Retained for stored-record compatibility; no longer edited or required for completion.
  baselineScope: z.string().trim().max(500), baselineKwh: amount,
  // The singular field keeps older saved records and pending chat proposals readable.
  selectedScenarioId: z.string().max(100), selectedScenarioIds: z.array(id).max(20).optional(), decisionReason: text, decisionQuestions: text,
}).superRefine((data, ctx) => {
  if (new Set(data.scenarios.map(row => row.id)).size !== data.scenarios.length) ctx.addIssue({ code: "custom", path: ["scenarios"], message: "Each scenario needs a unique ID." });
  const selected = scenarioSelectionIds(data);
  if (new Set(selected).size !== selected.length) ctx.addIssue({ code: "custom", path: ["selectedScenarioIds"], message: "Choose each scenario once." });
  if (selected.some(id => !data.scenarios.some(row => row.id === id))) ctx.addIssue({ code: "custom", path: [data.selectedScenarioIds ? "selectedScenarioIds" : "selectedScenarioId"], message: "Choose existing scenarios." });
}).transform(data => ({ ...data, selectedScenarioId: scenarioSelectionIds(data)[0] ?? "" }));
export type RenovationScenario = z.infer<typeof scenarioSchema>;
export type FeasibilityData = z.infer<typeof feasibilityDataSchema>;
export type FeasibilityRecord = { revision: number; buildingRevision: number; reviewedRevision: number | null; updatedAt: string; completed: StepId[]; data: FeasibilityData };
export function scenarioSelectionIds(data: { selectedScenarioId: string; selectedScenarioIds?: string[] }): string[] {
  return data.selectedScenarioIds ?? (data.selectedScenarioId ? [data.selectedScenarioId] : []);
}
export function scenarioSelectionPatch(ids: string[]) {
  return { selectedScenarioIds: ids, selectedScenarioId: ids[0] ?? "" };
}
export function selectedScenarios(data: Pick<FeasibilityData, "scenarios" | "selectedScenarioId" | "selectedScenarioIds">) {
  return scenarioSelectionIds(data).flatMap(id => data.scenarios.find(row => row.id === id) ?? []);
}
export function emptyFeasibility(): FeasibilityData {
  return { reviewed: false, reviewNotes: "", scenarios: [], baselineScope: "", baselineKwh: null, selectedScenarioId: "", decisionReason: "", decisionQuestions: "" };
}
export function newScenario(id: string): RenovationScenario {
  return { id, title: "", measures: "", componentIds: [], technicalStatus: "Not checked", technicalFinding: "", specialistCheck: "", benefitType: "Energy savings", costBasis: "Additional investment", costLow: null, costHigh: null, savingsLow: null, savingsHigh: null, estimateNote: "", source: "", additionalBenefits: "", decisionRemarks: "", estimateProvenance: [], technicalProvenance: [] };
}
export function feasibilityMissing(data: FeasibilityData, step: StepId, assessment?: Assessment): string[] {
  return [...requiredFeasibilityMissing(data, step, assessment), ...feasibilityTextIssues(data, step).map(issue => issue.message)];
}
function requiredFeasibilityMissing(data: FeasibilityData, step: StepId, assessment?: Assessment): string[] {
  const rows = data.scenarios;
  if (step === "2.1.1") return data.reviewed ? [] : ["Review the saved building information. Then use Open review confirmation above, select the checkbox below the summary labelled I have reviewed the building information, then save your review."];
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
    ...viable.flatMap(row => (row.costLow === null || row.costHigh === null || row.savingsLow === null || row.savingsHigh === null) && !row.estimateNote ? [`Add estimate ranges or explain what is still unknown for ${row.title}.`] : []),
  ];
  const ids = scenarioSelectionIds(data);
  return [...(!ids.length ? ["Choose one or more scenarios under Scenarios to develop further."] : []),
    ...(ids.some(id => !viable.some(row => row.id === id)) ? ["Remove scenarios marked Not feasible from the proposed choice, or review their technical status."] : []),
    ...(!data.decisionReason ? ["In Reason for the proposed choice, explain why the selected options should be investigated further. You can ask Mr VvE to draft the reason."] : [])];
}
export function feasibleCompleted(record: FeasibilityRecord | null, buildingRevision: number | undefined, assessmentComplete: boolean): StepId[] {
  return record && assessmentComplete && record.reviewedRevision === buildingRevision ? record.completed : [];
}

/** Review and decision tasks have exact UI actions; prose generation must not replace them. */
export function usesFixedFeasibilityGuidance(step: string) {
  return step === "2.1.1" || step === "2.1.5";
}

/** One actionable next task, including the save and explicit completion actions. */
export function feasibilityTaskStatus(data: FeasibilityData, step: StepId, assessment: Assessment | undefined, state: { completed: StepId[]; dirty: boolean; buildingDirty?: boolean; assessmentComplete: boolean }) {
  if (state.completed.includes(step) && !state.dirty && !state.buildingDirty) return "No to-dos open for this step.";
  if (state.buildingDirty) return "Save or discard the changes in 1.3 before finishing this step.";
  const documentStart = state.assessmentComplete && !state.dirty ? scenarioDocumentStartTodo(step, data) : null;
  if (documentStart) return documentStart;
  const missing = feasibilityMissing(data, step, assessment);
  if (missing.length) return missing[0];
  if (state.dirty) return `Save feasibility data in the bottom bar, then choose Complete ${step}.`;
  if (!state.assessmentComplete) return `Save and complete 1.3 before completing ${step}.`;
  const index = feasibilitySteps.findIndex(item => item.id === step);
  const previous = feasibilitySteps.slice(0, index).find(item => !state.completed.includes(item.id));
  if (previous) return `Complete ${previous.id} first, then choose Complete ${step} in the bottom bar.`;
  if (step === "2.1.3") {
    const carriedForward = data.scenarios.some(row => earlierTechnicalSources(row).length > 0);
    return (carriedForward
      ? "Some technical information was carried forward from an earlier step into these checks. "
      : "The technical information is already saved. ")
      + "Review the technical status, findings, sources and open checks for each scenario. Correct and save anything that needs changing, then choose Complete 2.1.3 in the bottom bar.";
  }
  if (step === "2.1.4") {
    const carriedForward = data.scenarios.some(row => row.technicalStatus !== "Not feasible" && matchingEstimateSources(row).some(entry => typeof entry.value === "number" && entry.acceptedInStep && ["2.1.1", "2.1.2", "2.1.3"].includes(entry.acceptedInStep)));
    return (carriedForward
      ? "Some figures were accepted in Mr VvE in an earlier step and carried forward into this comparison. "
      : "The cost and energy information is already saved. ")
      + "Review the investment basis, cost and energy estimates, sources and assumptions for each scenario you are comparing. Correct and save anything that needs changing, then choose Complete 2.1.4 in the bottom bar.";
  }
  if (step === "2.1.5") {
    const optionalSections: string[] = [];
    if (data.scenarios.some(row => !row.additionalBenefits?.trim() || !row.decisionRemarks?.trim())) optionalSections.push("Benefits and remarks");
    if (!data.decisionQuestions.trim()) optionalSections.push("the optional meeting questions");
    return optionalSections.length
      ? "The required information is saved. Before completing, review " + optionalSections.join(" and ") + ". Add useful information or leave these fields blank when they are not relevant, then choose Complete 2.1.5."
      : "The required information is saved. Review the decision brief, then choose Complete 2.1.5.";
  }
  return `Everything needed is saved. Choose Complete ${step} in the bottom bar to finish this task.`;
}
/** Locate the earliest edited step, including changes to scenario membership. */
export function firstChangedStep(before: FeasibilityData, after: FeasibilityData): number {
  const segments = (data: FeasibilityData) => [
    [data.reviewed, data.reviewNotes],
    data.scenarios.map(({ id, title, measures, componentIds }) => ({ id, title, measures, componentIds })),
    data.scenarios.map(({ id, technicalStatus, technicalFinding, specialistCheck, technicalProvenance }) => ({ id, technicalStatus, technicalFinding, specialistCheck, technicalProvenance })),
    [data.scenarios.map(({ id, benefitType, costBasis, costLow, costHigh, savingsLow, savingsHigh, estimateNote, source, estimateProvenance }) => ({ id, benefitType, costBasis, costLow, costHigh, savingsLow, savingsHigh, estimateNote, source, estimateProvenance }))],
    [scenarioSelectionIds(data), data.decisionReason, data.decisionQuestions, data.scenarios.map(({ id, additionalBenefits, decisionRemarks }) => ({ id, additionalBenefits, decisionRemarks }))],
  ];
  const old = segments(before), next = segments(after);
  const index = old.findIndex((value, i) => JSON.stringify(value) !== JSON.stringify(next[i]));
  return index < 0 ? feasibilitySteps.length : index;
}
/** Valid, bounded context for chat; no invented estimates or sliced JSON. */
export function feasibilityContext(data: FeasibilityData) {
  const selected = selectedScenarios(data), preferred = selected[0], ids = scenarioSelectionIds(data);
  const ordered = [...selected, ...data.scenarios.filter(row => !ids.includes(row.id))];
  const result = { reviewed: data.reviewed, reviewNotes: data.reviewNotes.slice(0, 250),
    scenarioCount: data.scenarios.length, preferredScenario: preferred?.title.slice(0, 100) ?? null, preferredScenarios: selected.map(row => row.title.slice(0, 100)), scenarios: ordered.slice(0, 8).map(({ estimateProvenance, technicalProvenance, ...row }) => ({ ...row, title: row.title.slice(0, 100), componentIds: row.componentIds.slice(0, 4), measures: row.measures.slice(0, 120), technicalFinding: row.technicalFinding.slice(0, 100), specialistCheck: row.specialistCheck.slice(0, 100), estimateNote: row.estimateNote.slice(0, 100), source: row.source.slice(0, 80), additionalBenefits: (row.additionalBenefits ?? "").slice(0, 120), decisionRemarks: (row.decisionRemarks ?? "").slice(0, 120) })),
    selectedScenarioId: ids[0] ?? "", selectedScenarioIds: ids, decisionReason: data.decisionReason.slice(0, 400), decisionQuestions: data.decisionQuestions.slice(0, 200) };
  // Keep the usual 3 KB budget; a large selection must retain all chosen names/IDs.
  const limit = Math.max(3000, JSON.stringify({ ...result, scenarios: [] }).length);
  while (JSON.stringify(result).length > limit && result.scenarios.length) result.scenarios.pop();
  return result;
}
