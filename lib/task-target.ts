import type { Assessment } from "./assessment-model";
import { assessmentReadiness } from "./assessment-readiness.ts";
import { scenarioSelectionIds, type FeasibilityData } from "./feasibility-model.ts";
export type TaskTarget = { label: string; assessment?: ReturnType<typeof assessmentReadiness>[number]["target"]; scenarioId?: string; field?: string; id?: string; decision?: "choice" };
export function taskTarget(view: string, building: Assessment | null, data?: FeasibilityData | null): TaskTarget | null {
  if (view === "assessment" && building) {
    const check = assessmentReadiness(building).find(row => !row.done);
    return check ? { label: "Open " + check.target.section + (check.target.field ? " → " + check.target.field : ""), assessment: check.target } : null;
  }
  if (!data) return null;
  if (view === "feasibility-1" && !data.reviewed) return { label: "Open review confirmation", id:"review-confirmation-checkbox" };
  if (view === "feasibility-2") {
    const row = data.scenarios.find(row => !row.title.trim() || !row.measures.trim());
    return row ? { label: "Open " + (row.title || "scenario") + " → Name and scope", scenarioId:row.id, field:!row.title.trim() ? "Scenario name" : "Measures and scope" } : !data.scenarios.length ? { label:"Add a renovation scenario", id:"scenario-add" } : null;
  }
  if (view === "feasibility-3") {
    const row = data.scenarios.find(row => row.technicalStatus === "Not checked" || !row.technicalFinding.trim() || row.technicalStatus === "Needs specialist" && !row.specialistCheck.trim());
    if (!row) return null;
    const field = row.technicalStatus === "Not checked" ? "Technical status" : !row.technicalFinding.trim() ? "Technical finding" : "Specialist check or open technical question";
    return { label:"Open " + (row.title || "scenario") + " → " + field, scenarioId:row.id, field };
  }
  if (view === "feasibility-4") {
    const row = data.scenarios.find(row => row.technicalStatus !== "Not feasible" && [row.costLow,row.costHigh,row.savingsLow,row.savingsHigh].some(value => value === null) && !row.estimateNote.trim());
    return row ? { label:"Open " + (row.title || "scenario") + " → Estimates and unknowns", scenarioId:row.id, field:"Assumptions or why an estimate is unknown" } : null;
  }
  if (view === "feasibility-5") { const ids = scenarioSelectionIds(data); const valid = ids.length > 0 && ids.every(id => data.scenarios.some(row => row.id === id && row.technicalStatus !== "Not feasible")); if (!valid || !data.decisionReason.trim()) return { label:"Open the scenario choice and reason", decision:"choice", field:!valid ? "Scenarios to develop further" : "Reason for the proposed choice" }; }
  return null;
}
