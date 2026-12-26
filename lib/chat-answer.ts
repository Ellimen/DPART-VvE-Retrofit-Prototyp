export function responseInstruction(detail: "compact" | "detailed") {
  return detail === "compact"
    ? "Answer precise. Give a concise, direct answer in clear, complete sentences. Include the steps, reasons and qualifications needed to understand and use it. Do not remove essential information just to be brief. Use Markdown to make the answer easy to scan: short paragraphs, bold field or scenario labels, and bullets or numbered lists for multiple findings, checks or actions. Use a table only when comparing several scenarios or values. Do not combine a list of checks into one paragraph. Avoid repetition, unsolicited background and offers to help."
    : "Answer precise. Give a clear, complete answer with the relevant explanation, assumptions and next steps. Use Markdown headings, bold labels and lists to separate findings, open checks and next actions; use tables for useful scenario comparisons. Be thorough where useful without repetition or unrelated background.";
}
