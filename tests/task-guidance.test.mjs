import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTaskGuidance } from "../lib/task-guidance.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { draftTaskSummary } from "../lib/task-context.ts";
import { uiModules } from "./helpers/render-ui.mjs";
const directory = mkdtempSync(join(tmpdir(), "vve-task-")); let index = 0;
const modules = uiModules();
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); const db = openAssessmentDatabase(); try { db.setMjopAvailability("no"); } finally { db.close(); } });
after(() => { modules.close(); rmSync(directory, { recursive: true, force: true }); });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen.context_length": 40960 } };
const request = data => new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "assessment", detail: "compact", completed: [], dirty: false, ...data }) });

test("guidance is generated from current saved data, task progress and explicitly unsaved drafts", async () => {
  const calls = [];
  const post = createTaskGuidance({ fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json(info);
    const body = JSON.parse(init.body); calls.push(body);
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ todo: "Check the building details and save your changes before continuing." }) } });
  } });
  const first = await post(request()); assert.equal(first.status, 200);
  const generated = await first.json(); assert.ok(generated.todo);
  await post(request()); assert.equal(calls.length, 1, "same-state cache avoids generating repeatedly");
  const db = openAssessmentDatabase(); const saved = db.read(); saved.building.name = "My VvE"; db.save(saved); db.close();
  const feasibility = await post(request({ view: "feasibility-1", completed: [] }));
  assert.match((await feasibility.json()).todo, /Review the saved building information/);
  await post(request({ dirty: true, draftSummary: "Unsaved roof insulation changed to 120 mm." }));
  const contexts = calls.map(body => JSON.parse(body.messages[1].content));
  assert.equal(contexts[0].saved.building.name, "");
  assert.equal(contexts[1].saved.building.name, "My VvE");
  assert.equal(contexts[1].currentStepMarkedComplete, false);
  assert.match(contexts[1].unsavedDraft, /120 mm/);
  assert.equal(contexts[1].unsavedChanges, true);
  assert.match(calls[0].messages[0].content, /Netherlands/);
  assert.match(calls[0].messages[0].content, /clear English/);
  assert.equal(calls[0].think, false);
  assert.equal(contexts[0].step.id, "1.3");
  assert.equal(contexts[1].step.id, "1.3");
  assert.ok(!contexts[0].saved.completionChecks.some(check => check.id === "maintenance"));
  assert.deepEqual(contexts[0].saved.completionChecks.find(check => check.id === "energy").missing, ["An energy consumption record"]);
  assert.match(calls[0].messages[0].content, /All sources are optional/);
});

test("unavailable, incomplete and remote guidance produces an error instead of a static AI task", async () => {
  for (const result of [{ done: true, done_reason: "length", message: { content: '{"todo":"Partial"}' } }, { done: true, remote_host: "host", message: { content: '{"todo":"Remote answer"}' } }]) {
    const post = createTaskGuidance({ fetcher: async url => url.endsWith("/api/show") ? Response.json(info) : Response.json(result) });
    const response = await post(request()); assert.equal(response.status, 503); assert.ok(!(await response.json()).todo);
  }
  const post = createTaskGuidance({ fetcher: async () => { throw Error("No call expected"); } });
  assert.equal((await post(request({ view: "unknown" }))).status, 400);
  assert.equal((await post(new Request("http://localhost/api/guidance", { method: "POST", headers: { "sec-fetch-site": "cross-site" }, body: "{}" }))).status, 403);
});

test("step guidance supplies one shared slot for the actual chat", async () => {
  const { TaskAssistantCard } = await modules.load("app/task-assistant.tsx");
  const html = renderToStaticMarkup(h(TaskAssistantCard, { todo: "Check and save the roof insulation entry.", busy: false, error: "", disabled: false, onRefresh() {}, expanded: false, onToggleConversation() {} }));
  assert.match(html, /<div class="task-assistant-todo" data-complete="false" role="status" aria-live="polite" aria-atomic="true">/);
  assert.match(html, /<strong>Current to-do<\/strong>/);
  assert.match(html, /class="task-assistant-todo-text"><span>Check and save the roof insulation entry\.<\/span>/);
  assert.match(html, />Show conversation<svg/);
  assert.ok(html.indexOf("Current to-do") < html.indexOf('class="step-chat-slot"'));
  assert.match(html, /class="step-chat-slot"/);
  assert.match(html, /class="assistant-disclosure"[^>]*aria-expanded="false"[^>]*aria-controls="step-chat-log"/);
  assert.doesNotMatch(html, /step-question|task-assistant-question/); assert.doesNotMatch(html, /Simulated AI/);
  const db = openAssessmentDatabase(); try { assert.ok(draftTaskSummary(db.read()).length < 12001); } finally { db.close(); }
});

test("overview guidance accepts both screens and uses saved progress without inventing model tasks", async () => {
  const post = createTaskGuidance({ fetcher: async () => { throw Error("No model call expected for overview progress"); } });
  for (const view of ["workflow", "feasibility"]) {
    const response = await post(request({ view }));
    assert.equal(response.status, 200);
    assert.match((await response.json()).todo, /1.3/);
  }
});
