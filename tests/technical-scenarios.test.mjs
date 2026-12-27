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

test("phase two restores the original green palette while completed to-dos retain semantic green styles", () => {
  const workspace = readFileSync("app/project-workspace.css", "utf8"), feedback = readFileSync("app/workflow-improvements.css", "utf8");
  const light = readFileSync("app/globals.css", "utf8"), dark = readFileSync("app/theme.css", "utf8");
  assert.match(workspace, /\[data-phase="2"\] \{ --phase-solid:#146451/);
  assert.match(feedback, /data-complete="true".*positive-line/);
  function luminance(hex) { const rgb = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722; }
  const solid = workspace.match(/\[data-phase="2"\] \{ --phase-solid:#([\da-f]{6})/);
  assert.ok(solid);
  const header = luminance(solid[1]), text = luminance("ffffff");
  assert.ok((Math.max(header, text) + .05) / (Math.min(header, text) + .05) >= 4.5, "white phase labels on green keep readable contrast");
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

function technicalReviewScenario(id, imported = false) {
  const technicalFinding = "The roof build-up and loading need further investigation.";
  return {
    ...newScenario(id), title: id === "imported" ? "Imported solar scenario" : "Recorded roof scenario",
    measures: "Check roof suitability for insulation and solar panels.", componentIds: ["roof"],
    technicalStatus: "Needs specialist", technicalFinding,
    specialistCheck: "A structural engineer should verify roof capacity before design.",
    technicalProvenance: imported ? [{ field: "technicalFinding", value: technicalFinding, source: "Scenario options.pdf", quote: "Verify roof capacity before design.", origin: "document", acceptedInStep: "2.1.2" }] : [],
  };
}

test("ready technical guidance explains carried-forward values and opens that scenario without bypassing missing or unsaved work", async () => {
  const { emptyFeasibility, feasibilityTaskStatus } = await import("../lib/feasibility-model.ts");
  const { taskTarget } = await import("../lib/task-target.ts");
  const { earlierTechnicalSources } = await import("../lib/technical-provenance.ts");
  const data = { ...emptyFeasibility(), reviewed: true, scenarios: [technicalReviewScenario("manual"), technicalReviewScenario("imported", true)] };
  const state = { completed: ["2.1.1", "2.1.2"], dirty: false, assessmentComplete: true };
  const before = JSON.stringify(data);
  const todo = feasibilityTaskStatus(data, "2.1.3", undefined, state);
  assert.match(todo, /technical information was carried forward from an earlier step/);
  assert.match(todo, /Review the technical status, findings, sources and open checks for each scenario/);
  assert.match(todo, /Correct and save.*Complete 2.1.3/);
  const target = taskTarget("feasibility-3", null, data);
  assert.equal(target.scenarioId, "imported");
  assert.equal(target.field, "Technical finding");
  assert.match(target.label, /^Review Imported solar scenario → Technical checks$/);
  assert.match(feasibilityTaskStatus(data, "2.1.3", undefined, { ...state, dirty: true }), /^Save feasibility data/);
  assert.match(feasibilityTaskStatus(data, "2.1.3", undefined, { ...state, buildingDirty: true }), /^Save or discard.*1.3/);
  assert.match(feasibilityTaskStatus(data, "2.1.3", undefined, { ...state, completed: [...state.completed, "2.1.3"] }), /No to-dos open/);
  const incomplete = { ...data, scenarios: [...data.scenarios, { ...newScenario("unfinished"), title: "Scenario still to check", measures: "Replace glazing." }] };
  const missing = feasibilityTaskStatus(incomplete, "2.1.3", undefined, state);
  assert.match(missing, /Record the technical status and finding for Scenario still to check/);
  assert.doesNotMatch(missing, /choose Complete 2.1.3/);
  assert.equal(taskTarget("feasibility-3", null, incomplete).scenarioId, "unfinished");
  const stale = technicalReviewScenario("imported", true); stale.technicalFinding = "The finding was changed manually after the import.";
  assert.equal(earlierTechnicalSources(stale).length, 0);
  assert.doesNotMatch(feasibilityTaskStatus({ ...data, scenarios: [stale] }, "2.1.3", undefined, state), /carried forward/);
  const currentStep = technicalReviewScenario("imported", true); currentStep.technicalProvenance[0].acceptedInStep = "2.1.3";
  assert.equal(earlierTechnicalSources(currentStep).length, 0);
  const fromScope = technicalReviewScenario("scope"); fromScope.technicalProvenance = [{ field: "technicalFinding", value: fromScope.technicalFinding, source: "Measures and scope", quote: "Check roof capacity.", origin: "scenario" }];
  assert.equal(earlierTechnicalSources(fromScope).length, 1);
  assert.equal(JSON.stringify(data), before, "guidance must not change any field or completion state");
});

test("saved technical imports show review guidance and a direct action in the real page and guidance API", async () => {
  const { createTaskGuidance } = await import("../lib/task-guidance.ts");
  const { resolve } = await import("node:path");
  const db = openFeasibilityDatabase(); let before;
  try {
    const current = db.read(); current.data.reviewed = true;
    current.data.scenarios = [technicalReviewScenario("manual"), technicalReviewScenario("imported", true)];
    before = db.save(current.revision, current.buildingRevision, current.data);
    before = db.complete(before.revision, "2.1.1", true);
    before = db.complete(before.revision, "2.1.2", true);
  } finally { db.close(); }
  const handler = createTaskGuidance({ fetcher: async () => { throw Error("The saved review instruction must not require a model"); } });
  const result = await handler(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "feasibility-3", detail: "compact", completed: before.completed, dirty: false }) }));
  assert.equal(result.status, 200);
  assert.match((await result.json()).todo, /carried forward from an earlier step.*Review.*Complete 2.1.3/);
  const building = openAssessmentDatabase(); let record; try { record = building.read(); } finally { building.close(); }
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "const record=" + JSON.stringify(record) + ";export const useAssessment=()=>({record,draft:record,dirty:false,loading:false,assessmentComplete:true});",
    [resolve("app/feasibility-state.tsx")]: "const record=" + JSON.stringify(before) + ";export const useFeasibility=()=>({record,draft:record.data,completed:record.completed,dirty:false,loading:false,saving:false,setDraft(){},save(){},discard(){},complete(){}});",
  });
  try {
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx"), { Feasibility } = await modules.load("app/feasibility.tsx");
    const state = { completed: before.completed, detail: "compact", delivery: "manual" };
    const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-3", state, assistant: h(TaskAssistant, { view: "feasibility-3", state, paused: false, onTodo() {} }) }));
    const todo = html.match(/<div class="task-assistant-todo"[\s\S]*?<div class="step-chat-slot">/)[0];
    assert.match(todo, /Some technical information was carried forward from an earlier step/);
    assert.match(todo, /Review Imported solar scenario → Technical checks/);
    assert.match(todo, /Upload technical document/);
    assert.match(todo, /How document import works/);
    assert.doesNotMatch(todo, /Everything needed is saved|Do you already have a technical report/);
    assert.deepEqual(study(), before);
  } finally { modules.close(); }
});
