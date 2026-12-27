import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { newScenario } from "../lib/feasibility-model.ts";
import { proposeFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { POST as saveChanges } from "../lib/chat-changes.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { technicalStatusQuestion } from "../lib/scenario-technical-records.ts";
import { isTechnicalDraftRequest, technicalDraftTargets } from "../lib/technical-drafts.ts";
import { technicalScopePatch, matchingTechnicalSources } from "../lib/technical-provenance.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const folder = mkdtempSync(join(tmpdir(), "vve-technical-targets-")); let index = 0;
const model = { model: "qwen3:14b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const scope = "Install 16 solar panels (7.2 kWp total) on the shared roof. Before implementation, a structural engineer must check roof load capacity, and an installer must verify shading, connection, and fire-safe layout.";
const rows = ["Scenario S0: Maintenance baseline", "Scenario S1: Insulate facade and replace windows", "Scenario S2: Replace gas heating with heat pump", "Scenario S3: Insulate roof and replace windows", "Idea 1: Solar panels on shared roof", "Idea 2: Shared hybrid heat pump"];
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(folder, ++index + ".sqlite");
  const db = openAssessmentDatabase(); try { const data = newAssessment(); data.building.address = "Teststraat 1"; const saved = db.save(data); db.setCompletion(saved.building.revision, true); } finally { db.close(); }
});
after(() => rmSync(folder, { recursive: true, force: true }));
function study() { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } }
function seed() { const db = openFeasibilityDatabase(); try { const current = db.read(); current.data.reviewed = true; current.data.scenarios = rows.map((title, i) => ({ ...newScenario("saved-" + i), title, measures: i === 4 ? scope : "Work on the saved building components.", componentIds: ["roof"] })); return db.save(current.revision, current.buildingRevision, current.data); } finally { db.close(); } }
const reply = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });
const request = text => [{ role: "user", content: text }];
const save = (id, selected) => saveChanges(new Request("http://localhost/api/chat/changes", { method: "POST", body: JSON.stringify({ id, selected }) }));
const plan = id => [
  { action: "setScenario", id, field: "technicalStatus", value: "Needs specialist" },
  { action: "setScenario", id, field: "technicalFinding", value: "The recorded measures need an initial technical review; relevant specifications remain uncertain." },
  { action: "setScenario", id, field: "specialistCheck", value: "Ask an appropriate expert to verify the open technical questions for this scenario." },
];

test("S1, S2 and S3 remain distinct from Idea 1/2 and German draft/correction requests are editing requests", () => {
  const data = seed().data;
  for (const text of ["draft technical checks for sceanrio s1 s2 and s3", "kannst du mir die technical check für s1 s1 und s3 schreiben bitte", "nicht IDEA! S1 S2 and S3"]) assert.equal(isTechnicalDraftRequest(text, "feasibility-3"), true, text);
  assert.deepEqual(technicalDraftTargets("nicht IDEA! S1 S2 and S3", data.scenarios).map(row => row.title), rows.slice(1, 4));
  assert.deepEqual(technicalDraftTargets("technical checks for s1 s1 and s3", data.scenarios).map(row => row.title), [rows[1], rows[3]]);
  assert.throws(() => technicalDraftTargets("Draft technical checks for S9", data.scenarios), /No saved scenario matches S9/);
  assert.equal(isTechnicalDraftRequest(technicalStatusQuestion(data.scenarios[0]), "feasibility-3"), false);
});

test("wrong Idea changes are rejected and a corrected preview covers all requested S scenarios without saving anything early", async () => {
  const before = seed(); let calls = 0;
  const preview = await proposeFeasibilityChanges(model, request("draft technical checks for sceanrio s1 s2 and s3"), "feasibility-3", new AbortController().signal, {
    fetcher: async (_url, init) => {
      const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
      assert.deepEqual(task.study.scenarios.map(row => row.title), rows.slice(1, 4));
      assert.ok(task.study.scenarios.every(row => !row.title.startsWith("Idea")));
      assert.deepEqual(task.expectedSourceOptions, []);
      if (++calls === 1) return reply(plan("saved-4"));
      assert.match(task.correction, /requested saved scenarios/);
      return reply(task.study.scenarios.flatMap(row => plan(row.id)));
    },
  });
  assert.equal(calls, 2); assert.equal(preview.changes.length, 9); assert.deepEqual(study(), before);
  assert.ok(preview.changes.every(change => !change.label.startsWith("Idea")));
  assert.ok(preview.changes.some(change => change.label.startsWith(rows[3])));
  assert.equal((await save(preview.id, preview.changes.map((_, i) => i))).status, 200);
  const after = study();
  for (const i of [1, 2, 3]) { assert.equal(after.data.scenarios[i].technicalStatus, "Needs specialist"); assert.ok(after.data.scenarios[i].technicalFinding); }
  for (const i of [0, 4, 5]) assert.deepEqual(after.data.scenarios[i], before.data.scenarios[i]);
  assert.deepEqual(after.completed, before.completed);
});

test("an incomplete draft cannot quietly omit S3, or fall back to prose claiming the fields were changed", async () => {
  const before = seed(); let calls = 0;
  await assert.rejects(() => proposeFeasibilityChanges(model, request("Draft technical checks for S1 S2 and S3"), "feasibility-3", new AbortController().signal, { fetcher: async () => { calls++; return reply(plan("saved-1")); } }), /Missing: Scenario S2/);
  assert.equal(calls, 2); assert.deepEqual(study(), before);
});

test("document imports carry explicit checks into technical fields, retain source evidence and remain a reviewed proposal", async () => {
  const before = study();
  const messages = [{ role: "user", content: "Use this document to draft a scenario for solar panels.", attachments: [{ name: "Renovation ideas.pdf", text: scope, truncated: false }] }];
  const preview = await proposeFeasibilityChanges(model, messages, "feasibility-2", new AbortController().signal, { fetcher: async () => reply([{ action: "addScenario", title: "Solar panels", measures: scope, componentIds: ["roof"], evidence: [{ field: "scenario", source: "attachment-0", quote: scope }] }]) });
  assert.deepEqual(study(), before); assert.match(preview.changes[0].after, /Specialist check/); assert.match(preview.changes[0].after, /fire-safe layout/);
  assert.equal((await save(preview.id, [0])).status, 200);
  const row = study().data.scenarios[0];
  assert.equal(row.technicalStatus, "Needs specialist"); assert.match(row.specialistCheck, /structural engineer must check roof load capacity/);
  assert.equal(row.technicalProvenance.length, 3);
  assert.ok(row.technicalProvenance.every(entry => entry.source === "Renovation ideas.pdf" && entry.acceptedInStep === "2.1.2" && entry.quote === scope));
  assert.deepEqual(matchingTechnicalSources(row), row.technicalProvenance);
  const reopened = openFeasibilityDatabase(); try { assert.deepEqual(reopened.read().data.scenarios[0].technicalProvenance, row.technicalProvenance); } finally { reopened.close(); }
  const modules = uiModules();
  try {
    const { ScenarioTechnicalOrigin } = await modules.load("app/scenario-technical-origin.tsx");
    const html = renderToStaticMarkup(h(ScenarioTechnicalOrigin, { scenario: row, complete: false, onChange() {} }));
    assert.match(html, /Technical information carried forward/); assert.match(html, /Renovation ideas.pdf/); assert.match(html, /in step 2.1.2/); assert.match(html, />Understood/);
  } finally { modules.close(); }
});

test("existing scope text can prepare empty fields while preserving manual findings and verified statuses", () => {
  const row = { ...newScenario("old"), title: "Solar panels", measures: scope, technicalFinding: "My reviewed finding.", technicalStatus: "Feasible" };
  const patch = technicalScopePatch(row);
  assert.equal(patch.technicalFinding, undefined); assert.equal(patch.technicalStatus, undefined);
  assert.match(patch.specialistCheck, /fire-safe layout/);
  assert.ok(patch.technicalProvenance.every(entry => entry.origin === "scenario"));
  assert.deepEqual(technicalScopePatch({ ...row, specialistCheck: "A manually recorded check." }), {});
  assert.deepEqual(technicalScopePatch({ ...newScenario("empty"), measures: "Install solar panels." }), {});
  const changed = { ...row, ...patch, specialistCheck: "An edited value." };
  assert.equal(matchingTechnicalSources(changed).length, 0);
});

test("status help consistently explains pending expert work without asking the model or changing a scenario", async () => {
  const before = seed(), handlers = createChatHandlers({ fetcher: async () => { throw Error("Status choices are a UI fact."); } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: request(technicalStatusQuestion(before.data.scenarios[0])), context: { view: "feasibility-3", detail: "compact" }, prepareChanges: true }) }));
  assert.equal(result.status, 200);
  const events = (await result.text()).trim().split("\n").map(line => JSON.parse(line));
  assert.match(events[0].text, /do not need an expert's answer before selecting this status/);
  assert.match(events[0].text, /Record the question/);
  assert.deepEqual(study(), before);
});

test("the chat receives a complete current scenario catalogue despite stale chat and empty retrieval", async () => {
  seed(); let calls = 0;
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    calls++;
    const body = JSON.parse(init.body), system = body.messages[0].content;
    assert.match(system, /AUTHORITATIVE SAVED SCENARIO CATALOG/);
    for (const title of rows) assert.ok(system.includes(title));
    return new Response(JSON.stringify({ message: { content: "Scenario S3 is recorded." }, done: true }) + "\n");
  } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "assistant", content: "Only S0, S1 and S2 exist." }, { role: "user", content: "Which scenarios actually exist now?" }], context: { view: "feasibility-3", detail: "compact", mode: "step" }, prepareChanges: false }) }));
  assert.equal(result.status, 200); await result.text(); assert.equal(calls, 1);
});

test("phase two uses a yellow palette while completed to-dos retain semantic green styles", () => {
  const workspace = readFileSync("app/project-workspace.css", "utf8"), feedback = readFileSync("app/workflow-improvements.css", "utf8");
  const light = readFileSync("app/globals.css", "utf8"), dark = readFileSync("app/theme.css", "utf8");
  assert.match(workspace, /\[data-phase="2"\] \{ --phase-solid:#ead447/);
  assert.match(feedback, /data-complete="true".*positive-line/);
  function luminance(hex) { const rgb = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722; }
  const solid = workspace.match(/\[data-phase="2"\] \{ --phase-solid:#([\da-f]{6}); --phase-on-solid:#([\da-f]{6})/);
  assert.ok(solid);
  const header = luminance(solid[1]), text = luminance(solid[2]);
  assert.ok((Math.max(header, text) + .05) / (Math.min(header, text) + .05) >= 4.5, "dark phase labels on yellow keep readable contrast");
  for (const [css, label] of [[light, "light"], [dark, "dark"]]) {
    const colours = css.match(/\[data-phase="2"\] \{ --phase:#([\da-f]{6}); --phase-soft:#([\da-f]{6})/);
    assert.ok(colours);
    const a = luminance(colours[1]), b = luminance(colours[2]);
    assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5, label + " phase labels and selections");
  }
});

test("existing projects acquire technical provenance without changing saved scenario fields or completion", () => {
  const before = seed();
  const raw = new DatabaseSync(process.env.VVE_DATABASE_PATH);
  try { raw.exec("ALTER TABLE feasibility_scenarios DROP COLUMN technical_provenance"); } finally { raw.close(); }
  assert.deepEqual(study(), before);
});
