import { decisionDraftInstructions } from "./decision-text.ts";
import { ValidationError } from "./assessment-model.ts";
import type { RenovationScenario } from "./feasibility-model.ts";
import { technicalDraftTargets } from "./technical-drafts.ts";

export type DecisionDraftField = "decisionReason" | "decisionQuestions";
export type ScenarioDecisionDraftField = "additionalBenefits" | "decisionRemarks";

/** Scope only the current request, excluding the legacy shared instruction suffix. */
export function decisionDraftFields(text: string): DecisionDraftField[] {
  const request = text.split(decisionDraftInstructions)[0].trim();
  if (/^(?:why|how|what|where|when|warum|wieso|wie|was|wo)\b/i.test(request)) return [];
  if (!/\b(?:draft|write|prepare|formulate|compose|fill|erstell\w*|entwirf|formulier\w*|schreib\w*|opstell\w*)\b/i.test(request)) return [];
  const fields: DecisionDraftField[] = [];
  if (/\b(?:reasons?|rationale|begründ\w*|begruend\w*|motivatie)\b|decisionReason/i.test(request)) fields.push("decisionReason");
  if (/\b(?:questions?|fragen\w*|vraag\w*|vragen)\b|decisionQuestions/i.test(request)) fields.push("decisionQuestions");
  return fields;
}

/** Benefits belong to individual scenarios, not to the global reason/questions. */
export function scenarioDecisionDraftFields(text: string): ScenarioDecisionDraftField[] {
  const request = text.split(decisionDraftInstructions)[0].trim();
  if (/^(?:please\s+)?(?:explain|why|how|what|where|when|warum|wieso|wie|was|wo)\b/i.test(request)) return [];
  if (!/\b(?:draft|write|prepare|formulate|compose|fill|give|list|suggest|erstell\w*|entwirf|formulier\w*|schreib\w*|gib|nenne|zeig\w*|opstell\w*|geef|vul)\b/i.test(request)) return [];
  const fields: ScenarioDecisionDraftField[] = [];
  if (/\b(?:benefits?|advantages?|arguments?|vorteile\w*|argumente\w*|voordelen\w*)\b|additionalBenefits/i.test(request)) fields.push("additionalBenefits");
  if (/\b(?:remarks?|anmerk\w*|bemerk\w*|opmerking\w*)\b|decisionRemarks/i.test(request)) fields.push("decisionRemarks");
  return fields;
}

export function scenarioDecisionDraftTargets(text: string, scenarios: RenovationScenario[], selectedIds: string[]) {
  const request = text.split(decisionDraftInstructions)[0].trim();
  const named = /\b(?:S\s*\d{1,2}|Idea\s+\d{1,2}|Scenario\s+\d{1,2})(?!\d|\.\d)\b/i.test(request)
    || scenarios.some(row => row.title && request.toLowerCase().includes(row.title.toLowerCase()));
  if (named) return technicalDraftTargets(request, scenarios);
  const selected = scenarios.filter(row => selectedIds.includes(row.id));
  const both = /\b(?:both|beide\w*|beiden|allebei)\b/i.test(request);
  let targets = /\b(?:all|alle|allen)\b/i.test(request) ? scenarios : selected.length ? selected : scenarios;
  if (both && /\b(?:ideas?|ideen?)\b/i.test(request)) {
    const ideas = scenarios.filter(row => /\b(?:Idea|Idee)\s*\d+\b/i.test(row.title));
    if (ideas.length) targets = ideas;
  }
  if (!targets.length || both && targets.length !== 2) throw new ValidationError("Please name the scenarios for the benefits or remarks. Available scenarios: " + (scenarios.map(row => row.title).join("; ") || "none saved yet"));
  return targets;
}

export function decisionDraftInstruction(fields: DecisionDraftField[], scenarioFields: ScenarioDecisionDraftField[] = [], targets: RenovationScenario[] = []) {
  return "This is an explicit decision-text draft request. Return requested=true and concrete changes ONLY for "
    + [fields.length ? "setStudy " + fields.join(" and ") : "", scenarioFields.length ? "setScenario " + scenarioFields.join(" and ") : ""].filter(Boolean).join("; ")
    + ". Include every requested field and no other fields. Preserve the selected scenarios, their measures and estimates. "
    + (scenarioFields.length ? "For every requested scenario (" + targets.map(row => row.title).join("; ") + "), return exactly ONE setScenario operation per requested field. Combine the benefits for each scenario into one coherent field value, using short bullets if useful. Never output a separate operation for each individual benefit. Use only its supplied scenario ID. Base the text on the saved measures and findings for that scenario; distinguish possible benefits from confirmed outcomes. Do not invent savings, guarantees, specifications or verified suitability. " : "")
    + (fields.includes("decisionReason") ? "Write a concise reason for the already selected scenarios using their recorded measures, comparisons and uncertainties. " : "")
    + (fields.includes("decisionQuestions") ? "Write a numbered list of stand-alone questions that the owners can use at their meeting. Base them on the proposed scenarios and actual open checks; do not write a rationale instead. " : "")
    + "The field values must be ready to insert directly into the form; no field names or JSON inside the text. Keep supporting references in separate evidence metadata.";
}
