export const decisionDraftInstructions = "When drafting text for the owners' decision brief, including decisionReason, decisionQuestions, additionalBenefits and decisionRemarks, write stand-alone text for VvE members who do not know the application. Do not put passage IDs such as p3, source codes, inline citations or directions to application steps, fields or components into the drafted text. Supporting references belong in the separate source/evidence metadata. Explain the building issue directly; include relevant maintenance years naturally when useful. Preserve the recorded figures, units, investment basis, qualifications and uncertainty. Never treat a passage ID as a physical page number.";

const appStep = /\b(?:1\.3|2\.1(?:\.[1-5])?)\b/;
const referenceLead = /^(?:refer\s+to|see|consult|siehe|vgl\.?|verweis\s+auf)\b/i;

/** Remove recognisable citation/navigation notes, never technical parentheticals.
 * Used for owner-facing drafts and output, not original quotes or source records.
 */
export function ownerDecisionText(text: string): string {
  return text
    .replace(/\(\s*p(?:p)?\.?\s*\d+(?:\s*[-–—,;]\s*(?:p(?:p)?\.?\s*)?\d+)*\s*\)/g, "")
    .replace(/\[\s*p(?:p)?\.?\s*\d+(?:\s*[-–—,;]\s*(?:p(?:p)?\.?\s*)?\d+)*\s*\]/g, "")
    .replace(/\(([^()\r\n]*)\)/g, (original, content: string) => {
      const note = content.trim();
      if (referenceLead.test(note) && appStep.test(note)) return "";
      // Keep a useful qualifier before a trailing navigation-only note.
      const tail = note.match(/^(.*?)[;,]\s*((?:refer\s+to|see|consult|siehe|vgl\.?)[\s\S]*)$/i);
      return tail && appStep.test(tail[2]) ? "(" + tail[1].trim() + ")" : original;
    })
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

/** Remaining prose navigation should be rewritten, rather than deleting facts. */
export function hasDecisionNavigation(text: string) {
  return /\b(?:step|task|section|schritt|abschnitt|see|refer\s+to)\s+(?:1\.3|2\.1(?:\.[1-5])?)\b/i.test(text)
    || /\b(?:recorded|saved|shown|entered|listed)\s+in\s+(?:1\.3|2\.1(?:\.[1-5])?)\b/i.test(text);
}

export const ownerDecisionFields: readonly string[] = ["decisionReason", "decisionQuestions", "additionalBenefits", "decisionRemarks"];
