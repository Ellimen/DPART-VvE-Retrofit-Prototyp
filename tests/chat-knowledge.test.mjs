import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openKnowledge, workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines, maxChatUserChars } from "../lib/chat-model.ts";
import { searchWeb } from "../lib/chat-web.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vivi-rag-test-"));
process.env.VVE_DATABASE_PATH = join(directory, "workspace.sqlite");
const modules = uiModules();
after(() => { modules.close(); rmSync(directory, { recursive: true, force: true }); });

test("retrieval includes recent saved building values, handles edits and preserves source notes", () => {
  const db = openAssessmentDatabase();
  try {
    let record = db.read();
    record.building.homes = 37;
    record.components[0].insulation = "Roof insulation 120 mm";
    record = db.save(record);
    const found = workspaceKnowledge("Dach roof insulation", "detailed");
    assert.ok(found.some(item => item.text.includes("120 mm")));
    assert.ok(found.some(item => item.text.includes('"homes":37')));
    record.components = record.components.filter(item => item.id !== "roof");
    record.maintenance = [];
    db.save(record);
    assert.ok(!workspaceKnowledge("roof insulation", "detailed").some(item => item.text.includes("120 mm")));
  } finally { db.close(); }
});

test("persisted knowledge retrieves a passage near the end of a large document and supports removal", () => {
  let db = openKnowledge();
  db.put("doc-test", "Inspection report", "General maintenance. ".repeat(12000) + "UniqueTailEvidence: cavity width 93 mm.", "document");
  db.put("memory-test", "Board preference", "The owners prefer phased work.", "memory");
  db.close();
  db = openKnowledge();
  try {
    assert.ok(db.search("UniqueTailEvidence").some(item => item.text.includes("93 mm")));
    assert.equal(db.list().filter(item => item.id === "memory-test").length, 1);
    db.remove("doc-test");
    assert.equal(db.search("UniqueTailEvidence").length, 0);
    assert.equal(db.get("memory-test").text, "The owners prefer phased work.");
  } finally { db.close(); }
});

test("chat sends current screen, detail preference and retrieved evidence to the checked local model", async () => {
  let sent;
  const handlers = createChatHandlers({
    retrieve: () => [{ id: "roof", title: "Roof inspection", kind: "building", text: "Source: inspection page 2; 120 mm insulation" }],
    fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ message: { content: "**120 mm**" }, done: true, done_reason: "stop" }) + "\n");
    },
  });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
    messages: [{ role: "user", content: "What is this insulation field?" }],
    context: { view: "assessment", detail: "detailed", focus: "insulation", unsaved: true },
  }) }));
  const events = [];
  for await (const event of jsonLines(response.body)) events.push(event);
  assert.match(sent.messages[0].content, /Detailed view/);
  assert.match(sent.messages[0].content, /"view":"assessment"/);
  assert.match(sent.messages[0].content, /120 mm insulation/);
  assert.match(sent.messages[0].content, /Vivi/);
  assert.equal(events.at(-1).sources[0].title, "Roof inspection");
  assert.ok(maxChatUserChars >= 100000);
});

test("web research sends only the explicit public query and returns usable source URLs", async () => {
  const previous = process.env.OLLAMA_API_KEY;
  process.env.OLLAMA_API_KEY = "test-key";
  try {
    let sent;
    const found = await searchWeb("RVO SVVE insulation", new AbortController().signal, async (url, init) => {
      assert.equal(url, "https://ollama.com/api/web_search");
      sent = JSON.parse(init.body);
      return Response.json({ results: [
        { title: "RVO", url: "https://www.rvo.nl/", content: "Programme overview" },
        { title: "unsafe", url: "javascript:alert(1)", content: "skip" },
      ] });
    });
    assert.deepEqual(sent, { query: "RVO SVVE insulation", max_results: 5 });
    assert.equal(found.length, 1);
    assert.equal(found[0].url, "https://www.rvo.nl/");
  } finally { if (previous === undefined) delete process.env.OLLAMA_API_KEY; else process.env.OLLAMA_API_KEY = previous; }
});

test("assistant Markdown renders structure without executing HTML; long user text is expandable", async () => {
  const { ChatMarkdown, UserMessage } = await modules.load("app/chat-markdown.tsx");
  const html = renderToStaticMarkup(h(ChatMarkdown, { text: "# Roof\n\n**Check** the roof.\n\n- One\n- Two\n\n| Part | Value |\n|---|---|\n| Roof | 120 mm |\n\n[Bad](javascript:alert(1))\n\n<script>alert(1)</script>" }));
  assert.match(html, /<strong>Check<\/strong>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<table>/);
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes('href="javascript:'));
  const long = renderToStaticMarkup(h(UserMessage, { text: "Message ".repeat(300) }));
  assert.match(long, /<details/);
  assert.match(long, /Alles anzeigen/);
  assert.ok(!long.includes("<details open"));
});

test("web errors identify rejected credentials, permissions and quota without exposing provider bodies", async () => {
  const previous = process.env.OLLAMA_API_KEY;
  process.env.OLLAMA_API_KEY = "test-key";
  try {
    for (const [status, body, expected] of [
      [401, "PRIVATE invalid credentials", /rejected the API key.*HTTP 401/],
      [403, "PRIVATE forbidden", /refused web-search access.*HTTP 403/],
      [403, "email must be verified PRIVATE", /verified email.*HTTP 403/],
      [429, "PRIVATE quota", /limit was reached.*HTTP 429/],
      [503, "PRIVATE server details", /server error.*HTTP 503/],
    ]) {
      await assert.rejects(() => searchWeb("VvE", new AbortController().signal, async () => new Response(body, { status })), error => {
        assert.match(error.message, expected);
        assert.ok(!error.message.includes("PRIVATE"));
        return true;
      });
    }
  } finally { if (previous === undefined) delete process.env.OLLAMA_API_KEY; else process.env.OLLAMA_API_KEY = previous; }
});
