import { missingAssessmentInfo, type Assessment } from "./assessment-model.ts";
import { splitAssessmentNotes } from "./assessment-notes.ts";
import { energyLabelState } from "./energy-label.ts";
import { assessmentReadiness, type AssessmentCheck } from "./assessment-readiness.ts";
import { feasibilitySteps, nextWorkflowStep, type StepId } from "../app/prototype.ts";
import { feasibilityTaskStatus, type FeasibilityData } from "./feasibility-model.ts";

export const noOpenTasks = "No to-dos open for this step.";

/** Use generated guidance only while it belongs to the current saved task state. */
export function currentTaskGuidance(fallback: string, key: string, generated: { key: string; todo: string } | null, contextual: boolean): string {
  return contextual && generated?.key === key && generated.todo.trim() ? generated.todo.trim() : fallback;
}

/** Overview guidance follows saved progress and distinguishes drafts from completed work. */
export function overviewTaskStatus(view: "workflow" | "feasibility", state: { completed: StepId[]; assessmentComplete: boolean; buildingDirty?: boolean; studyDirty?: boolean }, data?: FeasibilityData | null, building?: Assessment | null): string {
  if (state.buildingDirty) return "Save or discard your unsaved building edits in 1.3 before continuing.";
  if (state.studyDirty) return "Save feasibility data in the step you edited, then review its completion before continuing.";
  const next = nextWorkflowStep(state.assessmentComplete, state.completed);
  if (!state.assessmentComplete) {
    if (view === "feasibility") return "Complete 1.3 Assess the building before completing the feasibility study. You can already prepare scenario drafts here.";
    const check = building ? assessmentReadiness(building).find(item => !item.done) : null;
    return "Next: 1.3 Assess the building. " + (check ? "Record " + check.missing.join(", ") + ", then save your building data." : "Review and save the building information, then choose Complete 1.3.");
  }
  if (next?.id === "2.1") {
    const step = feasibilitySteps.find(item => !state.completed.includes(item.id))!;
    return step.id + " " + (data ? feasibilityTaskStatus(data, step.id, building ?? undefined, { ...state, dirty: false }) : "Open " + step.title + " to continue your feasibility study.");
  }
  if (view === "feasibility") return noOpenTasks;
  return next ? "Next: " + next.id + " " + next.title + ". Use the scenario decision brief to prepare the owners' vote; no vote has been recorded here." : noOpenTasks;
}

/** Completion facts override generated prose, including while a draft is being edited. */
export function assessmentTaskStatus(checks: AssessmentCheck[], dirty: boolean, complete: boolean): string | null {
  if (complete && !dirty) return noOpenTasks;
  if (checks.length === 5 && checks.every(check => check.done)) return dirty ? "Save building data in the bottom bar to keep your changes." : "All required information is saved. Choose Complete 1.3 to finish this task.";
  return null;
}
export function draftCompletionChecks(summary: string | undefined): AssessmentCheck[] | null {
  try {
    const checks = JSON.parse(summary ?? "{}").completionChecks;
    const ids = ["identity", "basics", "condition", "components", "energy"];
    return Array.isArray(checks) && checks.length === ids.length && ids.every(id => checks.filter(check => check.id === id).length === 1)
      && checks.every(check => typeof check.done === "boolean" && Array.isArray(check.missing) && check.missing.every((field: unknown) => typeof field === "string")) ? checks : null;
  } catch { return null; }
}

/** A bounded snapshot for guidance; never marks a step complete or saves data. */
export function taskSnapshot(record: Assessment) {
  const building = Object.fromEntries(Object.entries(record.building).filter(([field]) => field !== "id").map(([field, value]) => [field, typeof value === "string" ? value.slice(0, 500) : value]));
  const gaps = [...missingAssessmentInfo(record)];
  if (!record.building.address) gaps.unshift("Building address is missing.");
  if (record.building.constructionYear === null) gaps.unshift("Construction year is unknown.");
  if (record.building.homes === null) gaps.unshift("Number of homes is unknown.");
  if (record.building.floorAreaM2 === null) gaps.push("Usable floor area is unknown.");
  return {
    building: { ...building, recordedEnergyLabel: energyLabelState(record).display || null }, gaps: gaps.slice(0, 20), gapCount: gaps.length, completionChecks: assessmentReadiness(record),
    counts: { components: record.components.length, maintenance: record.maintenance.length, energy: record.energy.length, notes: splitAssessmentNotes(record).notes.length, properties: record.properties.length },
    components: record.components.slice(0, 12).map(row => ({ name: row.name, kind: row.kind, group: row.group, location: row.location, condition: row.condition, insulation: row.insulation.slice(0, 300), status: row.status, source: row.source.slice(0, 200) })),
    energy: record.energy.slice(0, 6),
    maintenance: record.maintenance.slice(0, 6).map(row => ({ action: row.action, componentId: row.componentId, group: row.group, year: row.year, source: row.source.slice(0, 200) })),
    properties: record.properties.slice(0, 12).map(row => ({ name: row.name, valueText: row.valueText?.slice(0, 200) ?? null, valueNumber: row.valueNumber, unit: row.unit })),
  };
}
export function draftTaskSummary(record: Assessment | null) {
  if (!record) return "";
  const snapshot = taskSnapshot(record);
  snapshot.energy = snapshot.energy.map(row => ({ ...row, source: row.source.slice(0, 200) }));
  let summary = JSON.stringify(snapshot);
  // Keep the completion checks intact and JSON valid for large imported records.
  for (const key of ["components", "maintenance", "properties", "gaps", "energy"] as const) {
    while (summary.length > 12000 && snapshot[key].length) { snapshot[key].pop(); summary = JSON.stringify(snapshot); }
  }
  return summary;
}
