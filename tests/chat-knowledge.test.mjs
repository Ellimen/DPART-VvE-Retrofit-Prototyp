import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openKnowledge, workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { openAssessmentDatabase } from "./helpers/assessment-fixture.mjs";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines, maxChatUserChars } from "../lib/chat-model.ts";
import { searchWeb } from "../lib/chat-web.ts";
import { planWebQuery, rememberUserDetails } from "../lib/chat-agent.ts";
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
    remember: async () => {},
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
  assert.match(sent.messages[0].content, /Mr VvE/);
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
    assert.deepEqual(sent, { query: "RVO SVVE insulation Netherlands -site:.de", max_results: 5 });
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

test("the assistant prepares a web query from a follow-up without requiring a separate input", async () => {
  const model = { baseUrl: "http://127.0.0.1:11434", model: "qwen3:14b", thinking: true };
  let prompt;
  const result = await planWebQuery(model, "What are the current grants?", "user: We are discussing roof insulation.", new AbortController().signal, {
    fetcher: async (_url, init) => {
      prompt = JSON.parse(init.body);
      return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ query: "RVO SVVE roof insulation grants" }) } });
    },
  });
  assert.equal(result, "RVO SVVE roof insulation grants");
  assert.match(prompt.messages[1].content, /roof insulation/);
  assert.match(prompt.messages[0].content, /Exclude private/);
});

test("automatic memories require user evidence, survive another chat and deduplicate retries", async () => {
  const model = { baseUrl: "http://127.0.0.1:11434", model: "qwen3:14b", thinking: false };
  const question = "Our owners prefer to renovate the building in stages.";
  const options = { fetcher: async () => Response.json({
    done: true, done_reason: "stop", message: { content: JSON.stringify({ memories: [
      { title: "Work in stages", fact: "The user reports a preference for phased renovation.", quote: "owners prefer to renovate the building in stages" },
      { title: "Invented", fact: "A project has been approved.", quote: "owners approved the project" },
    ] }) },
  }) };
  await rememberUserDetails(model, question, new AbortController().signal, options);
  await rememberUserDetails(model, question, new AbortController().signal, options);
  const db = openKnowledge();
  try {
    assert.equal(db.list().filter(item => item.title === "Work in stages").length, 1);
    assert.ok(!db.list().some(item => item.title === "Invented"));
    assert.ok(db.search("phased renovation").some(item => item.title === "Work in stages"));
  } finally { db.close(); }
});

test("default English, clear Quick view and exact upload workflow are supplied on every turn", async () => {
  const prompts = [];
  const handlers = createChatHandlers({
    retrieve: () => [], remember: async () => {},
    fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
      prompts.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ message: { content: "Use Analyze PDF in step 1.3." }, done: true, done_reason: "stop" }) + "\n");
    },
  });
  for (const detail of ["compact", "detailed"]) {
    const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
      messages: [{ role: "user", content: "Kann ich hier ein Dokument für 1.3 hochladen?" }], context: { view: "assessment", detail },
    }) }));
    for await (const event of jsonLines(response.body)) assert.notEqual(event.type, "error");
  }
  for (const prompt of prompts) {
    assert.match(prompt.messages[0].content, /Always answer in English by default/);
    assert.match(prompt.messages[0].content, /Every building and renovation case in this application is in the Netherlands/);
    assert.match(prompt.messages[0].content, /Import building information from PDF > Analyze PDF/);
    assert.match(prompt.messages[0].content, /does not fill step 1.3/);
    assert.match(prompt.messages[0].content, /implementation details out of ordinary answers/);
    assert.match(prompt.messages[0].content, /4.3 Use and evaluate/);
  }
  assert.match(prompts[0].messages[0].content, /one to three complete sentences/);
  assert.match(prompts[0].messages[0].content, /Keep necessary uncertainty/);
  assert.ok(prompts[0].options.num_predict < 1024, "Quick view cannot fall back to the previous long-answer budget");
  assert.ok(prompts[0].options.num_predict < prompts[1].options.num_predict);
  assert.match(prompts[0].messages[0].content, /maximum of 80 words/);
  assert.match(prompts[0].messages[0].content, /overriding the verbosity of earlier assistant messages/);
});

test("enabling web search automatically plans and executes the public query", async () => {
  const previous = process.env.OLLAMA_API_KEY;
  process.env.OLLAMA_API_KEY = "test-key";
  const searches = [];
  try {
    const handlers = createChatHandlers({
      retrieve: () => [], remember: async () => {},
      fetcher: async (url, init) => {
        const body = JSON.parse(init.body);
        if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
        if (url === "https://ollama.com/api/web_search") {
          searches.push(body.query);
          return Response.json({ results: [{ title: "RVO", url: "https://www.rvo.nl/", content: "Grants for VvEs" }] });
        }
        if (body.format === "json") return Response.json({ done: true, done_reason: "stop", message: { content: '{"query":"RVO SVVE grants"}' } });
        return new Response(JSON.stringify({ message: { content: "See the RVO programme." }, done: true, done_reason: "stop" }) + "\n");
      },
    });
    const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
      messages: [{ role: "user", content: "Which grants are available for VvEs?" }], webSearch: true,
    }) }));
    const events = [];
    for await (const event of jsonLines(response.body)) events.push(event);
    assert.deepEqual(searches, ["RVO SVVE grants Netherlands -site:.de"]);
    assert.equal(events.at(-1).type, "done");
    assert.ok(events.at(-1).sources.some(source => source.url === "https://www.rvo.nl/"));
  } finally { if (previous === undefined) delete process.env.OLLAMA_API_KEY; else process.env.OLLAMA_API_KEY = previous; }
});

test("Quick view condenses instructions without losing the save step; Detailed view preserves the full explanation", async () => {
  const sections = [
    "A chat attachment lets us discuss a document; to update the building form, use the separate PDF import in step 1.3. You review the suggested changes before saving anything.\n\n",
    "1. Open **Project workflow > 1.3 Assess the building** and choose **Import building information from PDF**.\n2. Select your report and use **Analyze PDF** to prepare suggested values.\n",
    "3. Compare each suggestion with the current value and apply the proposals you want to keep. This review helps you catch differences before they become saved building details.\n4. Use **Save building data** to store the changes. A chat upload alone does not complete these steps.",
  ];
  const handlers = createChatHandlers({
    retrieve: () => [], remember: async () => {},
    fetcher: async (url) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
      return new Response(sections.map((content, index) => JSON.stringify({ message: { content }, done: index === sections.length - 1, ...(index === sections.length - 1 ? { done_reason: "stop" } : {}) })).join("\n"));
    },
  });
  for (const detail of ["compact", "detailed"]) {
    const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
      messages: [{ role: "user", content: "How do I use my document to fill step 1.3?" }], context: { view: "chat", detail },
    }) }));
    const events = [];
    for await (const event of jsonLines(response.body)) events.push(event);
    const output = events.filter(event => event.type === "delta").map(event => event.text);
    if (detail === "detailed") assert.deepEqual(output, sections);
    else {
      const text = output.join("");
      assert.ok(text.split(/\s+/).length <= 80);
      for (const step of ["1. Open", "2. Select", "3. Compare", "4. Use **Save building data**"]) assert.ok(text.includes(step), step);
    }
    assert.equal(events.at(-1).type, "done");
    assert.equal(events.at(-1).truncated, false);
  }
});

test("the public search is scoped to the Netherlands and drops German-domain results", async () => {
  const previous = process.env.OLLAMA_API_KEY;
  process.env.OLLAMA_API_KEY = "test-key";
  try {
    const results = await searchWeb("Energieklasse", new AbortController().signal, async (_url, init) => {
      const request = JSON.parse(init.body);
      assert.match(request.query, /Netherlands -site:\.de/);
      return Response.json({ results: [
        { title: "German scheme", url: "https://www.example.de/energy", content: "Germany" },
        { title: "Dutch label", url: "https://www.energielabel.nl/", content: "Netherlands" },
      ] });
    });
    assert.deepEqual(results.map(item => item.title), ["Dutch label"]);
  } finally { if (previous === undefined) delete process.env.OLLAMA_API_KEY; else process.env.OLLAMA_API_KEY = previous; }
});
