export type ThinkingModel = { thinking: boolean; thinkingControl?: boolean | string };

export function thinkingOptions(model: ThinkingModel) {
  return model.thinking ? { think: model.thinkingControl ?? false } : {};
}

/** Compatibility with older templates that put reasoning in message.content. */
export function finalAnswer(content: string): string {
  let text = content.replace(/<think\b[^>]*>[\s\S]*?<\/think\s*>/gi, "");
  // Some templates supply the opening tag themselves, leaving only the close.
  const closes = [...text.matchAll(/<\/think\s*>/gi)];
  const last = closes.at(-1);
  if (last) text = text.slice(last.index! + last[0].length);
  const open = /<think\b[^>]*>/i.exec(text);
  if (open) text = text.slice(0, open.index);
  return text === content ? text : text.trim();
}

export function parseOllamaJson(content: unknown): unknown {
  if (typeof content !== "string") throw new Error("Missing local model response.");
  // Parse first so literal marker text inside valid JSON values stays intact.
  try { return JSON.parse(content); }
  catch { return JSON.parse(finalAnswer(content)); }
}
