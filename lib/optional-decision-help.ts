import { feasibilityMissing, type FeasibilityData } from "./feasibility-model.ts";

export function asksAboutOptionalDecisionFields(text: string) {
  if (/\b(?:draft|write|prepare|fill|add|erstell\w*|entwirf|formulier\w*|schreib\w*)\b/i.test(text) && /^(?:please|draft|write|prepare|fill|add|can you|could you|bitte|kannst du)\b/i.test(text.trim())) return false;
  return /\b(?:benefits?|remarks?|optional|placeholder\w*|platzhalter\w*|complete|finish|fertig|abschlie\w*)\b/i.test(text) && /\?|\b(?:should|why|what|how|can i|may i|do i|soll\w*|muss|müssen|warum|wieso|kann ich)\b/i.test(text);
}
export function optionalDecisionHelp(data: FeasibilityData, unsaved = false) {
  const missing = feasibilityMissing(data, "2.1.5");
  const lines = missing.length ? ["The saved information still needs attention before completion:", ...missing.map(message => "- " + message), ""] : [];
  lines.push("Review **Benefits and remarks** in the left navigation. Add relevant **Additional benefits**, such as comfort, and **Additional remarks** that help the owners compare the scenarios. Include only points supported by the available information; do not invent benefits.",
    "", "Review **Questions for the owners meeting** under **Choice and reason**. These questions can help the owners discuss unresolved checks or decisions.",
    "", "These fields are optional. Review them and add useful information, or leave them blank when they are not relevant.",
    "", unsaved ? "Your form also has unsaved edits. Save them before completing the task." : "Save any changes. Choose **Complete 2.1.5** once the required information and earlier tasks are ready.");
  return lines.join("\n");
}
