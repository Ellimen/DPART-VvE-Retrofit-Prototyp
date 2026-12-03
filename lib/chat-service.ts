import * as z from "zod";
import { checkLocalModel, defaultLocalModel, type LocalImportOptions } from "./mjop-local.ts";
import { ImportError } from "./mjop-common.ts";
import { jsonLines, maxChatUserChars, maxChatAnswerChars, maxChatContextChars, maxChatMessages, type ChatEvent } from "./chat-model.ts";

const input = z.strictObject({ messages: z.array(z.strictObject({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(maxChatAnswerChars) })).min(1).max(maxChatMessages) }).superRefine(({ messages }, ctx) => {
  if (messages.at(-1)?.role !== "user") ctx.addIssue({ code: "custom", message: "End with a user message." });
  if (messages.some(m => !m.content.trim() || m.role === "user" && m.content.length > maxChatUserChars)) ctx.addIssue({ code: "custom", message: "Message too long or empty." });
  if (messages.reduce((n, m) => n + m.content.length, 0) > maxChatContextChars) ctx.addIssue({ code: "custom", message: "Conversation too long." });
});
const system = "You are a helpful assistant in a VvE workspace. Have a normal conversation and answer in the user's language. You can discuss general topics. You only receive the conversation below: you have no automatic access to building records, uploaded PDFs, project scenarios, web search or tools. Do not claim to have read those records or searched the web. Ask for the relevant information when needed. Never invent source citations. Keep answers clear and proportionate to the question.";

export function createChatHandlers(options: LocalImportOptions = {}) {
  let active = false;
  const headers = { "Cache-Control": "no-store" };
  const settings = () => ({ ...options, model: options.model ?? process.env.OLLAMA_CHAT_MODEL ?? process.env.OLLAMA_MJOP_MODEL ?? defaultLocalModel });
  async function GET() {
    try {
      const model = await checkLocalModel(new AbortController().signal, settings());
      return Response.json({ configured: true, model: model.model, provider: "Ollama" }, { headers });
    } catch { return Response.json({ configured: false, model: settings().model, provider: "Ollama", message: "The local chat model is unavailable. Check Ollama and try again." }, { headers }); }
  }
  async function POST(request: Request) {
    if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Start the chat from this workspace." }, { status: 403, headers });
    if (active) return Response.json({ error: "A chat response is already running. Stop it or wait for it to finish." }, { status: 429, headers });
    if (Number(request.headers.get("content-length")) > 131072) return Response.json({ error: "The conversation is too large. Start a new chat." }, { status: 413, headers });
    active = true;
    const controller = new AbortController();
    const signal = AbortSignal.any([request.signal, controller.signal, AbortSignal.timeout(options.timeoutMs ?? 300000)]);
    const abortUpstream = () => controller.abort();
    let upstream: Response | undefined;
    try {
      let data: z.infer<typeof input>;
      try { const body = await request.text(); if (new TextEncoder().encode(body).length > 131072) throw new Error("Too large"); data = input.parse(JSON.parse(body)); }
      catch { active = false; abortUpstream(); return Response.json({ error: "Use a non-empty question of at most 4000 characters and a shorter conversation." }, { status: 400, headers }); }
      signal.throwIfAborted();
      const model = await checkLocalModel(signal, settings());
      upstream = await (options.fetcher ?? fetch)(model.baseUrl + "/api/chat", { method: "POST", redirect: "error", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify({ model: model.model, stream: true, ...(model.thinking ? { think: false } : {}), keep_alive: "5m", options: { num_ctx: 16384, num_predict: 2048 }, messages: [{ role: "system", content: system }, ...data.messages] }),
      });
      if (!upstream.ok || !upstream.body) throw new Error("Provider unavailable");
      const source = upstream.body;
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(output) {
          let chars = 0, finished = false, cancelled = false;
          const closeForAbort = () => { cancelled = request.signal.aborted || controller.signal.aborted; };
          signal.addEventListener("abort", closeForAbort, { once: true });
          const emit = (event: ChatEvent) => output.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          try {
            for await (const raw of jsonLines(source, signal)) {
              signal.throwIfAborted();
              const chunk = raw as { error?: unknown; remote_host?: unknown; remote_model?: unknown; message?: { content?: unknown; tool_calls?: unknown }; done?: boolean; done_reason?: string };
              if (!chunk || typeof chunk !== "object" || typeof chunk.done !== "boolean" || chunk.error || chunk.remote_host || chunk.remote_model || (chunk.message?.tool_calls !== undefined && (!Array.isArray(chunk.message.tool_calls) || chunk.message.tool_calls.length > 0))) throw new Error("Unsupported provider response");
              const text = chunk.message?.content;
              if (text !== undefined && typeof text !== "string") throw new Error("Invalid response text");
              if (text) {
                const delta = text.slice(0, maxChatAnswerChars - chars);
                if (delta) { chars += delta.length; emit({ type: "delta", text: delta }); }
              }
              if (chars >= maxChatAnswerChars) { emit({ type: "done", model: model.model, truncated: true }); finished = true; break; }
              if (chunk.done === true) {
                if (!chars || chunk.done_reason && !["stop", "length"].includes(chunk.done_reason)) throw new Error("Empty or incomplete response");
                emit({ type: "done", model: model.model, truncated: chunk.done_reason === "length" }); finished = true; break;
              }
              if (chunk.done !== false) throw new Error("Missing stream status");
            }
            if (!finished) throw new Error("The response ended early");
          } catch {
            if (!cancelled) {
              try { emit({ type: "error", error: signal.aborted ? "The response timed out. Try again or send a shorter question." : "The local model could not finish this response. Retry the answer." }); } catch { /* browser disconnected */ }
            }
          } finally {
            signal.removeEventListener("abort", closeForAbort); abortUpstream(); active = false;
            try { output.close(); } catch { /* browser disconnected */ }
          }
        },
        cancel() { abortUpstream(); },
      });
      return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
    } catch (error) {
      const status = request.signal.aborted ? 499 : signal.aborted ? 504 : error instanceof ImportError ? 503 : 502;
      abortUpstream(); active = false; await upstream?.body?.cancel().catch(() => {});
      return Response.json({ error: status === 499 ? "Response stopped." : status === 504 ? "The local model timed out. Try again with a shorter question." : "The local chat model could not be reached. Check Ollama and try again." }, { status, headers });
    }
  }
  return { GET, POST };
}
