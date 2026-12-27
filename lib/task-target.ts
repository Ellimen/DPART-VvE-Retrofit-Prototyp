import type { Assessment } from "./assessment-model";
import { assessmentReadiness } from "./assessment-readiness.ts";
import { scenarioSelectionIds, type FeasibilityData } from "./feasibility-model.ts";
import { feasibilityTextIssues } from "./text-quality.ts";
import { earlierTechnicalSources } from "./technical-provenance.ts";
import type { StepId } from "../app/prototype.ts";

export type TaskTarget = { label: string; assessment?: ReturnType<typeof assessmentReadiness>[number]["target"]; scenarioId?: string; field?: string; id?: string; decision?: "choice" | "remarks" | "brief" };
export function taskTarget(view: string, building: Assessment | null, data?: FeasibilityData | null): TaskTarget | null {
  if (view === "assessment" && building) {
    const check = assessmentReadiness(building).find(row => !row.done);
    return check ? { label: "Open " + check.target.section + (check.target.field ? " → " + check.target.field : ""), assessment: check.target } : null;
  }
  if (!data) return null;
  const step = /^feasibility-[1-5]$/.test(view) ? ("2.1." + view.at(-1)) as StepId : undefined;
  const issue = step ? feasibilityTextIssues(data, step)[0] : undefined;
  const quality: TaskTarget | null = issue ? { label: "Review " + issue.label, field: issue.field, scenarioId: issue.scenarioId, decision: issue.decision, id: issue.id } : null;
  if (view === "feasibility-1") return !data.reviewed ? { label: "Open review confirmation", id: "review-confirmation-checkbox" } : quality;
  if (view === "feasibility-2") {
    const row = data.scenarios.find(row => !row.title.trim() || !row.measures.trim());
    return row ? { label: "Open " + (row.title || "scenario") + " → Name and scope", scenarioId: row.id, field: !row.title.trim() ? "Scenario name" : "Measures and scope" } : !data.scenarios.length ? { label: "Add a renovation scenario", id: "scenario-add" } : quality;
  }
  if (view === "feasibility-3") {
    const row = data.scenarios.find(row => row.technicalStatus === "Not checked" || !row.technicalFinding.trim() || row.technicalStatus === "Needs specialist" && !row.specialistCheck.trim());
    if (!row) {
      if (quality) return quality;
      const review = data.scenarios.find(row => earlierTechnicalSources(row).length > 0) ?? data.scenarios[0];
      return review ? { label: "Review " + (review.title || "scenario") + " → Technical checks", scenarioId: review.id, field: "Technical finding" } : null;
    }
    const field = row.technicalStatus === "Not checked" ? "Technical status" : !row.technicalFinding.trim() ? "Technical finding" : "Specialist check or open technical question";
    return { label: "Open " + (row.title || "scenario") + " → " + field, scenarioId: row.id, field };
  }
  if (view === "feasibility-4") {
    const row = data.scenarios.find(row => row.technicalStatus !== "Not feasible" && [row.costLow, row.costHigh, row.savingsLow, row.savingsHigh].some(value => value === null) && !row.estimateNote.trim());
    if (row) return { label: "Open " + (row.title || "scenario") + " → Estimates and unknowns", scenarioId: row.id, field: "Assumptions or why an estimate is unknown" };
    if (quality) return quality;
    const review = data.scenarios.find(row => row.technicalStatus !== "Not feasible");
    return review ? { label: "Review " + (review.title || "scenario") + " → Cost and energy estimates", scenarioId: review.id, field: "Investment basis" } : null;
  }
  if (view === "feasibility-5") {
    const ids = scenarioSelectionIds(data), valid = ids.length > 0 && ids.every(id => data.scenarios.some(row => row.id === id && row.technicalStatus !== "Not feasible"));
    if (!valid || !data.decisionReason.trim()) return { label: "Open the scenario choice and reason", decision: "choice", field: !valid ? "Scenarios to develop further" : "Reason for the proposed choice" };
    if (quality) return quality;
    if (data.scenarios.some(row => !row.additionalBenefits?.trim() || !row.decisionRemarks?.trim())) return { label: "Review optional benefits and remarks", decision: "remarks" };
    if (!data.decisionQuestions.trim()) return { label: "Review optional meeting questions", decision: "choice", field: "Questions for the owners meeting (optional)" };
    return { label: "Review the decision brief", decision: "brief" };
  }
  return null;
}
