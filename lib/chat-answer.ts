export function responseInstruction(detail: "compact" | "detailed") {
  return detail === "compact"
    ? "Reply naturally and directly in clear, complete sentences. Match the user's conversational intent. Do not remove essential information. For a simple greeting, reaction or follow-up, respond conversationally rather than creating a task list. Use short paragraphs, bullets or a table only when useful. Avoid repetition."
    : "Reply naturally to the user's latest message. Explain relevant details, assumptions and next steps when useful, using Markdown for clarity. Do not turn casual conversation into a report. Be thorough without repeating known information.";
}
