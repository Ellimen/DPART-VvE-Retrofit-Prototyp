export function responseInstruction(detail: "compact" | "detailed") {
  return detail === "compact"
    ? "Answer precise. Give a concise, direct answer in clear, complete sentences. Include the steps, reasons and qualifications needed to understand and use it. Do not remove essential information just to be brief. Avoid repetition, unsolicited background and offers to help."
    : "Answer precise. Give a clear, complete answer with the relevant explanation, assumptions and next steps. Be thorough where useful without repetition or unrelated background.";
}
