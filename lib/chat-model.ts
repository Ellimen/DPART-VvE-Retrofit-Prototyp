export const chatStorageKey = "vve-local-chat-v1";
export const maxChatUserChars = 4000;
export const maxChatAnswerChars = 12000;
export const maxChatContextChars = 24000;
export const maxChatMessages = 24;

export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; status?: "complete" | "generating" | "stopped" | "error" };
export type ChatThread = { id: string; title: string; messages: ChatMessage[] };
export type ChatState = { active: string; threads: ChatThread[] };
export type ChatInput = { role: "user" | "assistant"; content: string };
export type ChatEvent = { type: "delta"; text: string } | { type: "done"; model: string; truncated: boolean } | { type: "error"; error: string };
export const emptyChat: ChatState = { active: "chat-1", threads: [{ id: "chat-1", title: "New chat", messages: [] }] };

export function readChatState(raw: string | null): ChatState {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || !Array.isArray(value.threads)) return structuredClone(emptyChat);
    const ids = new Set<string>();
    const threads: ChatThread[] = value.threads.filter((thread: unknown) => {
      if (!thread || typeof thread !== "object" || !("id" in thread) || typeof thread.id !== "string" || ids.has(thread.id)) return false;
      ids.add(thread.id); return true;
    }).flatMap((thread: Record<string, unknown>) => {
      if (typeof thread.title !== "string" || !Array.isArray(thread.messages)) return [];
      const messageIds = new Set<string>();
      const messages = thread.messages.filter((m): m is ChatMessage => m && typeof m.id === "string" && !messageIds.has(m.id) && (messageIds.add(m.id), true) && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && [undefined, "complete", "generating", "stopped", "error"].includes(m.status)).map(m => ({ ...m, status: m.status === "generating" ? "stopped" as const : m.status }));
      return [{ id: thread.id as string, title: thread.title, messages }];
    });
    if (!threads.length) return structuredClone(emptyChat);
    return { active: threads.some(t => t.id === value.active) ? value.active : threads[0].id, threads };
  } catch { return structuredClone(emptyChat); }
}

// Keep stored history intact; only complete recent messages are sent to Ollama.
export function chatContext(history: ChatMessage[]) {
  const complete = history.filter(m => m.content.trim() && (m.role === "user" || !m.status || m.status === "complete"));
  const messages: ChatInput[] = [];
  let length = 0;
  for (let i = complete.length - 1; i >= 0; i--) {
    const m = complete[i];
    if (messages.length >= maxChatMessages || length + m.content.length > maxChatContextChars) break;
    messages.unshift({ role: m.role, content: m.content }); length += m.content.length;
  }
  return { messages, shortened: messages.length < complete.length };
}

// Shared by the browser and server, including split UTF-8/JSON chunks and a
// final record without a newline. Neither side accepts unbounded stream lines.
export async function* jsonLines(stream: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<unknown> {
  const reader = stream.getReader(), decoder = new TextDecoder();
  let pending = "";
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    while (true) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      let newline;
      while ((newline = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, newline).trim(); pending = pending.slice(newline + 1);
        if (line.length > 131072) throw new Error("Stream record too large.");
        if (line) yield JSON.parse(line);
      }
      if (pending.length > 131072) throw new Error("Stream record too large.");
      if (done) { if (pending.trim()) yield JSON.parse(pending); return; }
    }
  } finally { signal?.removeEventListener("abort", abort); await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
