import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checkLocalModel } from "../lib/mjop-local.ts";
import { finalAnswer, parseOllamaJson, thinkingOptions } from "../lib/ollama-response.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines, readChatState } from "../lib/chat-model.ts";
import { openAssessmentDatabase } from "./helpers/assessment-fixture.mjs";
import { POST as saveChanges } from "../lib/chat-changes.ts";
import { energyLabelState } from "../lib/energy-label.ts";
import { planWebQuery } from "../lib/chat-agent.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-thinking-"));
const modules = uiModules();
let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); const db = openAssessmentDatabase(); db.close(); });
after(() => { modules.close(); rmSync(directory, { recursive: true, force: true }); });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], thinking: { values: [true], default: true }, model_info: { "qwen3.context_length": 40960 } };
const signal = () => new AbortController().signal;
const request = (content, extra = {}) => new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content }], ...extra }) });
const record = () => { const db = openAssessmentDatabase(); try { return db.read(); } finally { db.close(); } };
async function events(response) { assert.equal(response.status, 200); const items = []; for await (const item of jsonLines(response.body)) items.push(item); return items; }
const stream = chunks => new Response(chunks.map(chunk => JSON.stringify(chunk)).join("\n"));

test("thinking controls use the separate channel when thinking cannot be disabled", async () => {
  for (const [metadata, expected] of [[{ values: [true] }, true], [{ values: [true, false] }, false], [{ values: ["low", "medium", "high"] }, "low"], [undefined, false]]) {
    const model = await checkLocalModel(signal(), { model: "qwen3:30b", fetcher: async () => Response.json({ ...info, thinking: metadata }) });
    assert.deepEqual(thinkingOptions(model), { think: expected });
  }
});

test("legacy reasoning markers are removed without changing JSON strings or user messages", () => {
  assert.equal(finalAnswer("<think>Private reasoning</think>\nAnswer."), "Answer.");
  assert.equal(finalAnswer("Private reasoning</think>\nAnswer."), "Answer.");
  assert.equal(finalAnswer("<think>Incomplete reasoning"), "");
  assert.equal(finalAnswer("Ordinary answer."), "Ordinary answer.");
  assert.deepEqual(parseOllamaJson("Private reasoning</think>\n{\"requested\":false,\"changes\":[]}"), { requested: false, changes: [] });
  const literal = { text: "<think>literal source text</think>" };
  assert.deepEqual(parseOllamaJson(JSON.stringify(literal)), literal);
  assert.throws(() => parseOllamaJson("<think>Incomplete reasoning"));
  const content = "Private reasoning</think>\nFinal answer.";
  const restored = readChatState(JSON.stringify({ active: "a", threads: [{ id: "a", title: "Chat", messages: [{ id: "u", role: "user", content }, { id: "a", role: "assistant", content }] }] }));
  assert.equal(restored.threads[0].messages[0].content, content);
  assert.equal(restored.threads[0].messages[1].content, "Final answer.");
});

test("forced-thinking replies hide both native reasoning and legacy inline traces split across chunks", async () => {
  for (const chunks of [
    [{ message: { thinking: "Private reasoning" }, done: false }, { message: { content: "Final answer." }, done: true, done_reason: "stop" }],
    [{ message: { content: "<thi" }, done: false }, { message: { content: "nk>Private reasoning</thi" }, done: false }, { message: { content: "nk>Final answer." }, done: true, done_reason: "stop" }],
    [{ message: { content: "Private reasoning</thi" }, done: false }, { message: { content: "nk>Final answer." }, done: true, done_reason: "stop" }],
  ]) {
    const handlers = createChatHandlers({ model: "qwen3:30b", retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json(info);
      const body = JSON.parse(init.body);
      assert.equal(body.think, true);
      assert.doesNotMatch(JSON.stringify(body.messages), /Legacy internal reasoning/);
      assert.equal(body.options.num_predict, 8192, "reasoning must not consume the old short answer budget");
      return stream(chunks);
    } });
    const result = await events(await handlers.POST(request("Summarise the building.", { messages: [{ role: "user", content: "An earlier question." }, { role: "assistant", content: "Legacy internal reasoning</think>Useful earlier answer." }, { role: "user", content: "Summarise the building." }] })));
    assert.equal(result.at(-1).type, "done");
    assert.equal(result.filter(item => item.type === "delta").map(item => item.text).join(""), "Final answer.");
    assert.doesNotMatch(JSON.stringify(result), /Private reasoning|<\/?think>/);
  }
});

test("reasoning without a final answer produces a retryable failure, never a successful reply", async () => {
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async url => url.endsWith("/api/show") ? Response.json(info) : stream([{ message: { thinking: "Private reasoning" }, done: true, done_reason: "length" }]) });
  const result = await events(await handlers.POST(request("Summarise the building.")));
  assert.equal(result.at(-1).type, "error");
  assert.equal(result.some(item => item.type === "delta"), false);
});

test("a reasoning-prefixed building plan becomes a review and saves only after selection", async () => {
  const content = "Please set the number of homes to 30.";
  const before = record();
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json(info);
    const body = JSON.parse(init.body);
    assert.equal(body.think, true);
    assert.equal(body.stream, false);
    return Response.json({ done: true, done_reason: "stop", message: { content: "Private reasoning</think>\n" + JSON.stringify({ requested: true, changes: [{ action: "set", section: "building", id: before.building.id, field: "homes", value: 30, source: "user-0", quote: content }] }) } });
  } });
  const result = await events(await handlers.POST(request(content, { prepareChanges: true })));
  const id = result.at(-1).changeId;
  assert.match(id, /^change-/);
  assert.equal(record().building.homes, before.building.homes);
  const saved = await saveChanges(new Request("http://localhost/api/chat/changes", { method: "POST", body: JSON.stringify({ id, selected: [0] }) }));
  assert.equal(saved.status, 200);
  assert.equal(record().building.homes, 30);
});

test("the reported lowercase energy-label edit with its typo prepares a real review without model guessing", async () => {
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async url => {
    if (url.endsWith("/api/show")) return Response.json(info);
    throw new Error("An explicit, unambiguous label edit does not need generation");
  } });
  const result = await events(await handlers.POST(request("can you cage the energy label to c?", { prepareChanges: true })));
  const id = result.at(-1).changeId;
  assert.match(id, /^change-/);
  const saved = await saveChanges(new Request("http://localhost/api/chat/changes", { method: "POST", body: JSON.stringify({ id, selected: [0] }) }));
  assert.equal(saved.status, 200);
  assert.equal(energyLabelState(record()).value, "C");
});

test("web-query planning also accepts legacy reasoning around its structured result", async () => {
  const query = await planWebQuery({ model: "qwen3:30b", baseUrl: "http://127.0.0.1:11434", thinking: true, thinkingControl: true }, "Which grants are available?", "", signal(), { fetcher: async (_, init) => {
    assert.equal(JSON.parse(init.body).think, true);
    return Response.json({ done: true, message: { content: '<think>Private reasoning</think>{"query":"site:rvo.nl SVVE"}' } });
  } });
  assert.equal(query, "site:rvo.nl SVVE");
});

test("the renderer hides legacy reasoning in existing answers", async () => {
  const { ChatMarkdown } = await modules.load("app/chat-markdown.tsx");
  const html = renderToStaticMarkup(h(ChatMarkdown, { text: "Private reasoning</think>\n**Final answer.**" }));
  assert.match(html, /<strong>Final answer\.<\/strong>/);
  assert.doesNotMatch(html, /Private reasoning|think/);
});
