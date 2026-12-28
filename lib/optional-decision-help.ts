import { feasibilityMissing, type FeasibilityData } from "./feasibility-model.ts";
import { decisionDraftFields, scenarioDecisionDraftFields } from "./decision-draft.ts";

export function asksAboutOptionalDecisionFields(text: string) {
  if (scenarioDecisionDraftFields(text).length || decisionDraftFields(text).length) return false;
  // Only a question about requirements or completion gets this fixed UI help.
  // Mentioning a field or asking a follow-up is not a request for the help text.
  return /\b(?:benefits?|remarks?|optional|placeholder\w*|platzhalter\w*|complete|finish|fertig|abschlie\w*)\b/i.test(text)
    && /\b(?:required|mandatory|necessary|optional|should i|must i|do i (?:need|have) to|can i (?:complete|finish|leave|skip)|may i (?:complete|finish|leave|skip)|sollte ich|soll ich|muss ich|müssen wir|pflicht|notwendig|kann ich (?:abschließen|weglassen))\b/i.test(text.replace(/\(optional\)/gi, ""));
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
