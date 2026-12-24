import { decisionDraftInstructions } from "./decision-text.ts";

export type DecisionDraftField = "decisionReason" | "decisionQuestions";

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

export function decisionDraftInstruction(fields: DecisionDraftField[]) {
  return "This is an explicit decision-text draft request. Return requested=true and concrete setStudy changes ONLY for "
    + fields.join(" and ") + ". Include every requested field and no other fields. Preserve the selected scenarios, their measures and estimates. "
    + (fields.includes("decisionReason") ? "Write a concise reason for the already selected scenarios using their recorded measures, comparisons and uncertainties. " : "")
    + (fields.includes("decisionQuestions") ? "Write a numbered list of stand-alone questions that the owners can use at their meeting. Base them on the proposed scenarios and actual open checks; do not write a rationale instead. " : "")
    + "The field values must be ready to insert directly into the form; no field names or JSON inside the text. Keep supporting references in separate evidence metadata.";
}
