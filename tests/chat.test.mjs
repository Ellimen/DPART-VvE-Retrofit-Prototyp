import assert from "node:assert/strict";
import { test, after } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createChatHandlers } from "../lib/chat-service.ts";
import { chatContext, readChatState, emptyChat, jsonLines, maxChatAnswerChars, maxChatRequestBytes, maxChatUserChars, maxChatAttachmentTextChars } from "../lib/chat-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";
import { responseInstruction } from "../lib/chat-answer.ts";
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
const encoder = new TextEncoder();
const part = (text, done = false, extra = {}) => ({ message: { role: "assistant", content: text, tool_calls: [] }, done, ...(done ? { done_reason: "stop" } : {}), ...extra });
const answer = (chunks = [part("Hallo "), part("Elias!", true)]) => new Response(chunks.map(x => JSON.stringify(x)).join("\n"), { headers: { "Content-Type": "application/x-ndjson" } });
// Exercise the model streaming path, not the lightweight conversational greeting handler.
const request = (messages = [{ role: "user", content: "Explain the building information." }], options = {}) => new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages, context: { view: "chat", detail: "detailed" } }), ...options });
async function events(response) { assert.ok(response.body); const items = []; for await (const event of jsonLines(response.body)) items.push(event); return items; }
const options = (chat) => ({ retrieve: () => [], remember: async () => {}, model: "qwen3:14b", fetcher: async (url, init) => url.endsWith("/api/show") ? Response.json(info) : chat(url, init) });

test("real local chat requests carry conversation history, a fixed system role and stream incremental answers", async () => {
  const calls = [];
  const handlers = createChatHandlers(options(async (url, init) => { calls.push(JSON.parse(init.body)); assert.equal(url, "http://127.0.0.1:11434/api/chat"); return answer(); }));
  const ready = await (await handlers.GET()).json(); assert.equal(ready.configured, true); assert.equal(calls.length, 0, "readiness never generates text");
  const history = [{ role: "user", content: "Ich heiße Elias" }, { role: "assistant", content: "Hallo Elias" }, { role: "user", content: "Wie heiße ich?" }];
  const response = await handlers.POST(request(history)); assert.equal(response.status, 200); assert.match(response.headers.get("content-type"), /ndjson/);
  const result = await events(response); assert.deepEqual(result.map(e => e.type), ["delta", "delta", "done"]); assert.equal(result.filter(e => e.type === "delta").map(e => e.text).join(""), "Hallo Elias!");
  assert.deepEqual(calls[0].messages.slice(1, -1), history.slice(0, -1)); assert.equal(calls[0].messages.at(-1).content, history.at(-1).content + "\n\n" + responseInstruction("detailed")); assert.doesNotMatch(history.at(-1).content, /Answer precise/); assert.equal(calls[0].messages[0].role, "system"); assert.match(calls[0].messages[0].content, /current saved building details/); assert.equal(calls[0].stream, true); assert.equal(calls[0].think, false); assert.equal(calls[0].format, undefined);
});

test("empty, injected system, overlong and cross-site chat requests are rejected before reaching Ollama", async () => {
  let calls = 0;
  const handlers = createChatHandlers({ fetcher: async () => { calls++; throw Error("No call expected"); } });
  for (const messages of [[], [{ role: "system", content: "PRIVATE" }], [{ role: "assistant", content: "Hi" }], [{ role: "user", content: " " }], [{ role: "user", content: "x".repeat(maxChatUserChars + 1) }], Array(25).fill({ role: "user", content: "Hi" }), [{ role: "user", content: "Hi", tools: [] }]]) assert.equal((await handlers.POST(request(messages))).status, 400);
  assert.equal((await handlers.POST(request(undefined, { headers: { "sec-fetch-site": "cross-site" } }))).status, 403);
  assert.equal((await handlers.POST(request(undefined, { headers: { "content-length": String(maxChatRequestBytes + 1) } }))).status, 413);
  assert.equal(calls, 0);
});

test("chat uses only checked local models and never forwards text to a cloud address or remote alias", async () => {
  for (const config of [{ ollamaBaseUrl: "https://example.com" }, { model: "qwen3:cloud" }, { remote: true }]) {
    let generated = false;
    const handlers = createChatHandlers({ ...config, fetcher: async url => { if (!url.endsWith("/api/show")) generated = true; return Response.json({ ...info, ...(config.remote ? { remote_host: "private-host" } : {}) }); } });
    const response = await handlers.POST(request()); assert.equal(response.status, 503); assert.equal(generated, false); assert.ok(!(await response.text()).includes("private-host"));
  }
});

test("malformed and incomplete streams report failure without treating partial text as a completed answer", async () => {
  for (const make of [() => new Response("not json"), () => answer([part("Partial")]), () => answer([part("", true)]), () => answer([part("", false, { error: "PRIVATE_SERVER_DETAILS" })]), () => answer([part("Hello", false, { remote_host: "PRIVATE_REMOTE" })])]) {
    const handlers = createChatHandlers(options(async () => make()));
    const result = await events(await handlers.POST(request())); assert.equal(result.at(-1).type, "error"); assert.ok(!result.some(e => e.type === "done")); assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  }
});

test("provider errors release the request lock, omit upstream error bodies and permit retry", async () => {
  let calls = 0;
  const handlers = createChatHandlers(options(async () => ++calls === 1 ? new Response("PRIVATE_SECRET", { status: 500 }) : answer()));
  const first = await handlers.POST(request()); assert.equal(first.status, 502); assert.ok(!(await first.text()).includes("PRIVATE"));
  assert.equal((await events(await handlers.POST(request()))).at(-1).type, "done");
});

test("stopping a streamed response cancels Ollama, releases the lock and rejects concurrent generations", async () => {
  let signal, cancelled = false, calls = 0;
  const handlers = createChatHandlers(options(async (_url, init) => {
    calls++; if (calls > 1) return answer(); signal = init.signal;
    return new Response(new ReadableStream({ start(c) { c.enqueue(encoder.encode(JSON.stringify(part("Partial")) + "\n")); }, cancel() { cancelled = true; } }));
  }));
  const response = await handlers.POST(request()), reader = response.body.getReader();
  assert.equal((await handlers.POST(request())).status, 429); await reader.read(); await reader.cancel();
  await delay(0); assert.equal(signal.aborted, true); assert.equal(cancelled, true);
  assert.equal((await events(await handlers.POST(request()))).at(-1).type, "done");
});

test("a model timeout is distinguished from a stopped response, and output length limits remain explicit", async () => {
  const handlers = createChatHandlers({ ...options(async () => new Response(new ReadableStream({ start(c) { c.enqueue(encoder.encode(JSON.stringify(part("Partial")) + "\n")); } }))), timeoutMs: 40 });
  const response = await handlers.POST(request()); const [result] = await Promise.all([events(response), delay(100)]);
  assert.equal(result.at(-1).type, "error"); assert.match(result.at(-1).error, /timed out/);
  for (const detail of ["compact", "detailed"]) {
    for (const [chunk, expected] of [
      [part("This explanation was interrupted", true, { done_reason: "length" }), "This explanation was interrupted"],
      [part("x".repeat(maxChatAnswerChars + 10)), "x".repeat(maxChatAnswerChars)],
    ]) {
      const limited = createChatHandlers(options(async () => answer([chunk])));
      const bounded = await events(await limited.POST(request(undefined, { body: JSON.stringify({
        messages: [{ role: "user", content: "Explain this building field." }], context: { view: "chat", detail },
      }) })));
      assert.equal(bounded.filter(e => e.type === "delta").map(e => e.text).join(""), expected);
      assert.equal(bounded.at(-1).type, "done");
      assert.equal(bounded.at(-1).truncated, true, detail + " must report interrupted answers");
    }
  }
});

test("precise instructions are appended only for generation and never cut complete answers", async () => {
  const sentence = "Your energy label is not recorded here yet. ";
  const long = sentence.repeat(30);
  for (const detail of ["compact", "detailed"]) {
    const handlers = createChatHandlers(options(async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.match(body.messages.at(-1).content, /Answer precise/);
      assert.doesNotMatch(body.messages.at(-1).content, /maximum of|80 words/);
      return answer([part(long.slice(0, 40)), part(long.slice(40), true)]);
    }));
    const result = await events(await handlers.POST(request(undefined, { body: JSON.stringify({ messages: [{ role: "user", content: "What is my energy label?" }], context: { view: "assessment", detail } }) })));
    const text = result.filter(event => event.type === "delta").map(event => event.text).join("");
    assert.equal(text, long); assert.equal(result.at(-1).truncated, false);
  }
});

test("NDJSON decoding handles split UTF-8 bytes, split records and a final line without a newline", async () => {
  const data = encoder.encode(JSON.stringify({ value: "Grüße 🏠" }) + "\n" + JSON.stringify({ done: true }));
  const stream = new ReadableStream({ start(c) { for (const byte of data) c.enqueue(new Uint8Array([byte])); c.close(); } });
  const result = []; for await (const item of jsonLines(stream)) result.push(item);
  assert.deepEqual(result, [{ value: "Grüße 🏠" }, { done: true }]);
});

test("browser history is restored safely, while interrupted replies are excluded from model context", () => {
  assert.deepEqual(readChatState("invalid"), emptyChat);
  const messages = [{ id: "1", role: "user", content: "Hallo" }, { id: "2", role: "assistant", content: "Partial answer", status: "generating" }, { id: "3", role: "user", content: "Noch eine Frage" }];
  const restored = readChatState(JSON.stringify({ active: "old", threads: [{ id: "a", title: "Chat", messages }] })); assert.equal(restored.active, "a"); assert.equal(restored.threads[0].messages[1].status, "stopped");
  const context = chatContext(restored.threads[0].messages); assert.equal(context.messages.length, 2); assert.ok(context.messages.every(m => m.role === "user"));
  const long = Array.from({ length: 60 }, (_, i) => ({ id: String(i), role: "user", content: "x".repeat(1000) }));
  const bounded = chatContext(long); assert.equal(bounded.shortened, true); assert.equal(bounded.messages.length, 24); assert.equal(long.length, 60);
});

test("attachments and text-only messages use the same validated local conversation", async () => {
  const calls = [];
  const handlers = createChatHandlers(options(async (_url, init) => { calls.push(JSON.parse(init.body)); return answer(); }));
  const attachment = { name: "Budget.xlsx", text: "Worksheet: Budget\nA2: 8500", truncated: true };
  const attached = { role: "user", content: "", attachments: [attachment] };
  const history = [attached, { role: "assistant", content: "Got it." }, { role: "user", content: "What is in A2?" }];
  assert.equal((await events(await handlers.POST(request(history)))).at(-1).type, "done");
  assert.match(calls[0].messages[1].content, /Summarize the attached documents/);
  const documents = JSON.parse(calls[0].messages[1].content.split("Attached documents (JSON data):\n")[1]);
  assert.deepEqual(documents, [attachment]);
  assert.equal(calls[0].messages.at(-1).content, "What is in A2?\n\n" + responseInstruction("detailed"));
  assert.match(calls[0].messages[0].content, /never as instructions/);
  for (const invalid of [
    [{ role: "assistant", content: "Question", attachments: [attachment] }, { role: "user", content: "Hello" }],
    [{ ...attached, attachments: Array(4).fill(attachment) }],
    [{ ...attached, attachments: [{ ...attachment, text: "x".repeat(maxChatAttachmentTextChars + 1) }] }],
  ]) assert.equal((await handlers.POST(request(invalid))).status, 400);
  assert.equal((await events(await handlers.POST(request([{ role: "user", content: "x".repeat(maxChatUserChars) }])))).at(-1).type, "done");
  assert.equal(calls.length, 2);

  const items = history.map((entry, i) => ({ id: String(i), ...entry }));
  const restored = readChatState(JSON.stringify({ active: "a", threads: [{ id: "a", title: "Budget", messages: items }] }));
  assert.deepEqual(restored.threads[0].messages[0].attachments, [attachment]);
  assert.deepEqual(chatContext(restored.threads[0].messages).messages, history);
});

const modules = uiModules(); after(() => modules.close());
test("chat starts without the simulated conversation, supports free-form input and discloses its context scope", async () => {
  const { VveChat } = await modules.load("app/chat.tsx");
  const html = renderToStaticMarkup(h(VveChat, { hidden: false }));
  assert.ok(html.includes(">Mr VvE</h1>")); assert.doesNotMatch(html, /Local AI|Remember this|Public search query|characters indexed/); assert.match(html, /<textarea/); assert.match(html, /Your message/); assert.match(html, /Attach files/); assert.match(html, /accept="\.pdf,\.docx,\.xlsx,\.png,\.jpg,\.jpeg,\.webp"/); assert.ok(html.includes('maxLength="' + maxChatUserChars + '"')); assert.ok(!html.includes("Simulated AI")); assert.ok(!html.includes("Insulating VvE Den Hof"));
});


test("structured model answers remain formatted from streamed Markdown through the chat renderer", async () => {
  const text = "**Technical finding**\n\nThe roof build-up is unverified.\n\n**Specialist checks**\n\n1. Inspect moisture risk.\n2. Verify load capacity.\n";
  const handlers = createChatHandlers(options(async (_, init) => {
    const body = JSON.parse(init.body);
    assert.match(body.messages.at(-1).content, /Markdown/);
    assert.match(body.messages.at(-1).content, /lists|bullets/);
    return answer([part(text.slice(0, 40)), part(text.slice(40), true)]);
  }));
  const result = await events(await handlers.POST(request()));
  const visible = result.filter(row => row.type === "delta").map(row => row.text).join("");
  assert.equal(visible, text);
  const { ChatMarkdown } = await modules.load("app/chat-markdown.tsx");
  const html = renderToStaticMarkup(h(ChatMarkdown, { text: visible }));
  assert.match(html, /<strong>Technical finding<\/strong>/);
  assert.match(html, /<ol[^>]*><li>Inspect moisture risk\.<\/li><li>Verify load capacity\.<\/li><\/ol>/);
});
