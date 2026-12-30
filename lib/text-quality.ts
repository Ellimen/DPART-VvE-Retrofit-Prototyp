import type { StepId } from "../app/prototype.ts";
import type { FeasibilityData } from "./feasibility-model.ts";

export function isObviousPlaceholder(text: string) {
  const value = text.normalize("NFKC").trim().toLowerCase().replace(/[.!]+$/, "");
  return /^(?:(?:a?sdf(?:gh)?|qwer(?:ty)?|zxcv(?:bn)?|foo|bar|placeholder|test|testing|todo)\d*|x{3,}|y{3,}|z{3,}|\?{2,})$/.test(value) || /^lorem\s+ipsum\b/.test(value);
}
export type TextQualityIssue = { step: StepId; label: string; field: string; message: string; scenarioId?: string; decision?: "choice" | "remarks"; id?: string };
export function feasibilityTextIssues(data: FeasibilityData, step?: StepId) {
  const issues: TextQualityIssue[] = [];
  function check(task: StepId, field: string, label: string, value: string, purpose: string, optional = false, scenarioId?: string, decision?: "choice" | "remarks", id?: string) {
    if (step && step !== task || !isObviousPlaceholder(value)) return;
    issues.push({ step: task, field, label, scenarioId, decision, id, message: "Replace the placeholder in " + label + (scenarioId ? " for " + (data.scenarios.find(row => row.id === scenarioId)?.title || "this scenario") : "") + ". " + purpose + (optional ? " You can leave this optional field blank if it is not relevant." : "") });
  }
  check("2.1.1", "Review notes and information to check", "Review notes", data.reviewNotes, "Record an actual point to check.", true, undefined, undefined, "review-confirmation");
  for (const row of data.scenarios) {
    check("2.1.2", "Scenario name", "Scenario name", row.title, "Give the renovation option a recognisable name.", false, row.id);
    check("2.1.2", "Measures and scope", "Measures and scope", row.measures, "Describe the work included in this option.", false, row.id);
    check("2.1.3", "Technical finding", "Technical finding", row.technicalFinding, "Describe what is known and what still needs checking.", false, row.id);
    check("2.1.3", "Specialist check or open technical question", "Specialist check", row.specialistCheck, "Describe the actual check or question for a specialist.", row.technicalStatus !== "Needs specialist", row.id);
    check("2.1.4", "Assumptions or why an estimate is unknown", "Estimate assumptions", row.estimateNote, "Explain the assumptions or what information is missing.", [row.costLow, row.costHigh, row.savingsLow, row.savingsHigh].every(value => value !== null), row.id);
    check("2.1.5", "Additional benefits (optional)", "Additional benefits", row.additionalBenefits ?? "", "Describe a relevant benefit supported by the available information.", true, row.id, "remarks", "decision-notes-" + row.id);
    check("2.1.5", "Additional remarks (optional)", "Additional remarks", row.decisionRemarks ?? "", "Record an actual point the owners should consider.", true, row.id, "remarks", "decision-notes-" + row.id);
  }
  check("2.1.5", "Reason for the proposed choice", "Reason for the proposed choice", data.decisionReason, "Explain why the selected options should be developed further.", false, undefined, "choice");
  check("2.1.5", "Questions for the owners meeting (optional)", "Questions for the owners meeting", data.decisionQuestions, "Write an actual question for the owners to discuss.", true, undefined, "choice");
  return issues;
}
