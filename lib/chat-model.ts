import { finalAnswer } from "./ollama-response.ts";

export const chatStorageKey = "vve-local-chat-v1";
export const stepChatStorageKey = (view: string) => chatStorageKey + "-step-" + view;
export const maxChatUserChars = 100000;
export const maxChatAnswerChars = 32000;
export const maxChatContextChars = 50000;
export const maxChatMessages = 24;
export const maxChatRequestBytes = 2 * 1024 * 1024;
export const maxChatAttachments = 3;
export const maxChatDocumentReferences = 100;
export const maxChatFileBytes = 25 * 1024 * 1024;
export const maxChatAttachmentNameChars = 180;
export const maxChatAttachmentTextChars = 1000000;

export type ChatAttachment = { name: string; text: string; truncated: boolean; documentId?: string; characters?: number; pageCount?: number; assetId?: string; mimeType?: string; bytes?: number };
export const chatFileExtensions = [".pdf", ".docx", ".xlsx", ".png", ".jpg", ".jpeg", ".webp"] as const;

// Keep the full message in storage and select relevant passages when its size
// exceeds a single generation budget.
export function userTextForModel(content: string) {
  if (content.length <= 40000) return content;
  const query = content.slice(0, 600) + " " + content.slice(-800);
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])];
  const sections = [];
  for (let start = 0; start < content.length; start += 2500) {
    const text = content.slice(start, start + 2500);
    const normalized = text.toLowerCase();
    const score = terms.reduce((sum, term) => sum + Number(normalized.includes(term)), 0);
    sections.push({ start, text, score });
  }
  const selected = sections.sort((a, b) => b.score - a.score).slice(0, 14).sort((a, b) => a.start - b.start);
  return "[Selected passages from a longer user message; the complete message is stored.]\n"
    + selected.map(section => "[Characters " + section.start + "–" + (section.start + section.text.length) + "]\n" + section.text).join("\n")
    + "\n[End of message]\n" + content.slice(-2000);
}

export function isChatAttachment(value: unknown): value is ChatAttachment {
  if (!value || typeof value !== "object") return false;
  const { name, text, truncated } = value as Partial<ChatAttachment>;
  return typeof name === "string" && name.length <= maxChatAttachmentNameChars && Boolean(name.trim())
    && typeof text === "string" && text.length <= maxChatAttachmentTextChars && Boolean(text.trim())
    && typeof truncated === "boolean";
}

export function attachmentImageUrl(file: ChatAttachment) {
  return typeof file.assetId === "string" && /^image-[a-f0-9]{64}$/.test(file.assetId) ? "/api/chat/attachments/" + file.assetId : undefined;
}

/** Keep display/history intact while repairing legacy metadata for a request. */
export function attachmentForRequest(file: ChatAttachment): ChatAttachment {
  const documentId = /^doc-[a-f0-9]{64}$/.test(file.documentId ?? "") ? file.documentId : undefined;
  const limit = documentId ? 2000 : 12000;
  return {
    name: file.name.trim().slice(0, maxChatAttachmentNameChars),
    text: file.text.slice(0, limit), truncated: file.truncated || file.text.length > limit,
    ...(documentId ? { documentId } : {}),
    ...(Number.isInteger(file.characters) && file.characters! >= 0 && file.characters! <= maxChatAttachmentTextChars ? { characters: file.characters } : {}),
    ...(Number.isInteger(file.pageCount) && file.pageCount! >= 1 && file.pageCount! <= 300 ? { pageCount: file.pageCount } : {}),
    ...(Number.isInteger(file.bytes) && file.bytes! > 0 && file.bytes! <= maxChatFileBytes ? { bytes: file.bytes } : {}),
    ...(attachmentImageUrl(file) ? { assetId: file.assetId } : {}),
    ...(["image/png", "image/jpeg", "image/webp"].includes(file.mimeType ?? "") ? { mimeType: file.mimeType } : {}),
  };
}

export type ChatSource = { title: string; url?: string; kind: string };
export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; status?: "complete" | "generating" | "stopped" | "error"; attachments?: ChatAttachment[]; sources?: ChatSource[]; changeId?: string; model?: string };
export type ChatThread = { id: string; title: string; messages: ChatMessage[] };
export type ChatState = { active: string; threads: ChatThread[] };
export type ChatInput = Pick<ChatMessage, "role" | "content" | "attachments">;
export type ChatEvent = { type: "delta"; text: string } | { type: "done"; model: string; truncated: boolean; sources?: ChatSource[]; notice?: string; changeId?: string } | { type: "error"; error: string };
export const emptyChat: ChatState = { active: "chat-1", threads: [{ id: "chat-1", title: "New chat", messages: [] }] };

export function deleteChatThread(state: ChatState, id: string): ChatState {
  const threads = state.threads.filter(thread => thread.id !== id);
  if (threads.length === state.threads.length) return state;
  if (!threads.length) return structuredClone(emptyChat);
  return { active: state.active === id ? threads[0].id : state.active, threads };
}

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
      const messages = thread.messages.filter((m): m is ChatMessage => m && typeof m.id === "string" && !messageIds.has(m.id) && (messageIds.add(m.id), true) && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && [undefined, "complete", "generating", "stopped", "error"].includes(m.status)).map(m => ({
        id: m.id,
        role: m.role,
        content: m.role === "assistant" ? finalAnswer(m.content) : m.content,
        status: m.status === "generating" ? "stopped" as const : m.status,
        ...(m.role === "assistant" && typeof m.model === "string" && m.model.length <= 180 ? { model: m.model } : {}),
        ...(m.role === "assistant" && typeof m.changeId === "string" && /^(?:study-)?change-[a-f0-9-]{36}$/.test(m.changeId) ? { changeId: m.changeId } : {}),
        ...(Array.isArray(m.sources) ? { sources: m.sources.filter(s => s && typeof s.title === "string" && typeof s.kind === "string") } : {}),
        ...(m.role === "user" && Array.isArray(m.attachments) ? {
          attachments: m.attachments.filter(isChatAttachment).slice(0, maxChatAttachments),
        } : {}),
      }));
      return [{ id: thread.id as string, title: thread.title, messages }];
    });
    if (!threads.length) return structuredClone(emptyChat);
    return { active: threads.some(t => t.id === value.active) ? value.active : threads[0].id, threads };
  } catch { return structuredClone(emptyChat); }
}

export function messageForModel({ role, content, attachments }: ChatInput) {
  const excerpt = userTextForModel(content);
  if (role !== "user" || !attachments?.length) return { role, content: excerpt };
  const question = excerpt.trim() || "Summarize the attached documents and flag any important uncertainties.";
  return {
    role,
    content: question + "\n\nAttached documents (JSON data):\n" + JSON.stringify(attachments.map(file => {
      const limit = file.documentId ? 2000 : 12000;
      return { ...file, text: file.text.slice(0, limit), truncated: file.truncated || file.text.length > limit };
    })),
  };
}

// Keep stored history intact; apply the same bound to attachments and message
// text in the browser and on the server.
export function chatContext(history: ChatMessage[]) {
  const complete = history.filter(m => m.role === "user"
    ? m.content.trim() || m.attachments?.length
    : m.content.trim() && (!m.status || m.status === "complete"));
  const messages: ChatInput[] = [];
  let length = 0, shortened = false;
  for (let i = complete.length - 1; i >= 0; i--) {
    const { role, content, attachments } = complete[i];
    const text = role === "assistant" ? content.slice(-maxChatAnswerChars) : content.length > maxChatUserChars ? userTextForModel(content) : content;
    shortened ||= text !== content;
    const message = { role, content: text, ...(role === "user" && attachments?.length ? { attachments: attachments.map(attachmentForRequest) } : {}) };
    const size = messageForModel(message).content.length;
    if (messages.length >= maxChatMessages || length + size > maxChatContextChars) break;
    messages.unshift(message);
    length += size;
  }
  const documentIds = [...new Set(complete.flatMap(message => message.role === "user" ? message.attachments?.flatMap(file => /^doc-[a-f0-9]{64}$/.test(file.documentId ?? "") ? [file.documentId!] : []) ?? [] : []))].slice(-maxChatDocumentReferences);
  return { messages, documentIds, shortened: shortened || messages.length < complete.length };
}

/** Reserve context for document content without changing the saved conversation. */
export function boundedModelHistory(messages: { role: string; content: string }[], budget: number) {
  const selected = messages.map(message => ({ ...message }));
  let length = selected.reduce((sum, message) => sum + message.content.length, 0);
  while (selected.length > 1 && length > budget) length -= selected.shift()!.content.length;
  if (selected[0] && length > budget) {
    const text = selected[0].content, marker = "\n[Middle of this long message omitted for this answer.]\n";
    const remaining = Math.max(0, budget - marker.length), head = Math.floor(remaining / 3);
    selected[0].content = text.slice(0, head) + marker + text.slice(-(remaining - head));
  }
  return selected;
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
