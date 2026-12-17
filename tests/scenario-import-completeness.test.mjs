import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { newScenario } from "../lib/feasibility-model.ts";
import { proposeFeasibilityChanges, saveFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { scenarioImportOptions, optionKeys, checkScenarioImport } from "../lib/scenario-import.ts";
const directory = mkdtempSync(join(tmpdir(), "vve-complete-import-")), previous = process.env.VVE_DATABASE_PATH, originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error("Unexpected network access in offline completeness tests."); };
let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); const db = openAssessmentDatabase(); try { db.save(newAssessment()); } finally { db.close(); } });
after(() => { globalThis.fetch = originalFetch; if (previous === undefined) delete process.env.VVE_DATABASE_PATH; else process.env.VVE_DATABASE_PATH = previous; rmSync(directory, { recursive: true, force: true }); });
const plan = "S0 Maintenance baseline: renew existing boilers.\nS1 Hybrid heating: add a heat pump.\nS2 Roof and hybrid: add roof insulation.\nS3 Envelope and electric: include windows.";
const source = { id: "attachment-0", title: "options.docx", text: plan, image: false, complete: true };
const messages = content => [{ role: "user", content, attachments: [{ name: source.title, text: plan, truncated: false }] }];
const model = { model: "qwen3:14b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const study = () => { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } };
const additions = options => options.map(option => ({ action: "addScenario", title: option.key + " " + (option.key === "S0" ? "Maintenance baseline" : "Renovation"), sourceOption: option.id, measures: option.heading, componentIds: [] }));
const reply = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });
test("the four-option document import requests direct JSON and gives the model the actual output schema", async () => {
  const preview = await proposeFeasibilityChanges({ ...model, thinking: true, thinkingControl: true }, messages("Use that scenarios"), "feasibility-2", new AbortController().signal, { fetcher: async (_, init) => {
    const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
    assert.equal(body.think, false);
    assert.deepEqual(task.outputSchema, body.format);
    assert.match(task.responseMode, /only the JSON.*no_think/);
    return reply(additions(task.expectedSourceOptions));
  } });
  assert.equal(preview.changes.length, 4);
  assert.deepEqual(preview.importCoverage.options, ["S0", "S1", "S2", "S3"]);
  assert.equal(study().data.scenarios.length, 0);
});

test("missing baseline S0 triggers correction and all four options remain separate in the preview and save", async () => {
  let calls = 0;
  const before = study();
  const preview = await proposeFeasibilityChanges(model, messages("Import all scenarios from this plan."), "feasibility-2", new AbortController().signal, { fetcher: async (_, init) => {
    const task = JSON.parse(JSON.parse(init.body).messages[1].content);
    assert.equal(task.expectedSourceOptions.length, 4);
    if (++calls === 1) return reply(additions(task.expectedSourceOptions.filter(option => option.key !== "S0")));
    assert.match(task.correction, /Source options are missing: S0/);
    assert.deepEqual(study(), before);
    return reply(additions(task.expectedSourceOptions));
  } });
  assert.equal(calls, 2); assert.equal(preview.changes.length, 4);
  assert.deepEqual(preview.importCoverage, { total: 4, added: 4, existing: 0, options: ["S0", "S1", "S2", "S3"] });
  const saved = saveFeasibilityChanges(preview.id, [0, 1, 2, 3]);
  assert.equal(saved.data.scenarios.length, 4);
  assert.ok(saved.data.scenarios[0].source.includes("Document option: S0 in options.docx."));
  const repeated = await proposeFeasibilityChanges(model, messages("Import all scenarios again."), "feasibility-2", new AbortController().signal, { fetcher: async (_, init) => reply(additions(JSON.parse(JSON.parse(init.body).messages[1].content).expectedSourceOptions)) });
  assert.equal(repeated, null); assert.equal(study().data.scenarios.length, 4);
});
test("a persistently incomplete plan cannot silently save only the remaining scenarios", async () => {
  const before = study();
  await assert.rejects(() => proposeFeasibilityChanges(model, messages("Use these scenarios."), "feasibility-2", new AbortController().signal, { fetcher: async (_, init) => reply(additions(JSON.parse(JSON.parse(init.body).messages[1].content).expectedSourceOptions.slice(1))) }), /Source options are missing: S0/);
  assert.deepEqual(study(), before);
});
test("explicit selection imports only that option, while unrelated earlier documents do not expand the import", async () => {
  const selected = scenarioImportOptions([source, { ...source, id: "old", title: "older.pdf", text: "S4 Older option\nS5 Another old option" }], messages("Import only S1."));
  assert.deepEqual(selected.map(option => option.key), ["S1"]);
  const preview = await proposeFeasibilityChanges(model, messages("Import only S1."), "feasibility-2", new AbortController().signal, { fetcher: async (_, init) => reply(additions(JSON.parse(JSON.parse(init.body).messages[1].content).expectedSourceOptions)) });
  assert.equal(preview.changes.length, 1); assert.equal(preview.importCoverage.total, 1);
});
test("option identities are discovered beyond retrieved excerpts in the full stored document", () => {
  const id = "doc-" + "a".repeat(64), db = openKnowledge();
  try { db.put(id, "long.pdf", "S0 Baseline\nS1 Heat pump\n" + "Background text. ".repeat(4000) + "\nS2 Roof\nS3 Windows", "document"); } finally { db.close(); }
  const found = scenarioImportOptions([{ ...source, id, title: "long.pdf", text: "S0 Baseline\nS1 Heat pump", complete: false }], [{ role: "user", content: "Import all scenarios.", attachments: [{ name: "long.pdf", documentId: id, text: "excerpt", truncated: true }] }]);
  assert.deepEqual(found.map(option => option.key), ["S0", "S1", "S2", "S3"]);
  assert.deepEqual(optionKeys("Step 2.1.2 and scenario 2.1.2"), []);
});
test("capacity limits and duplicated source options produce explicit errors rather than missing entries", () => {
  const options = scenarioImportOptions([source], messages("Import all."));
  const data = { ...study().data, scenarios: Array.from({ length: 19 }, (_, i) => ({ ...newScenario("old-" + i), title: "Old " + i })) };
  assert.throws(() => checkScenarioImport(additions(options), options, data), /limit of 20/);
  assert.throws(() => checkScenarioImport([...additions(options), additions(options)[0]], options, study().data), /exactly once/);
});

test("an empty action plan cannot silently ignore an explicit all-scenarios import", async () => {
  let calls = 0;
  await assert.rejects(() => proposeFeasibilityChanges(model, messages("Import all scenarios."), "feasibility-2", new AbortController().signal, { fetcher: async () => { calls++; return reply([]); } }), /Source options are missing/);
  assert.equal(calls, 2); assert.equal(study().data.scenarios.length, 0);
});

test("questions about importing do not turn an explanation into an import action", async () => {
  for (const question of ["Why did the import omit a scenario?", "How can I import all scenarios?", "This is important: what are the scenarios?"]) {
    let calls = 0;
    const preview = await proposeFeasibilityChanges(model, messages(question), "feasibility-2", new AbortController().signal, { fetcher: async () => { calls++; return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: false, changes: [] }) } }); } });
    assert.equal(preview, null); assert.equal(calls, 1);
  }
});

test("unlabelled options show an honest completeness notice instead of claiming all were imported", async () => {
  const preview = await proposeFeasibilityChanges(model, [{ role: "user", content: "Import the scenarios.", attachments: [{ name: "unlabelled.docx", text: "Roof insulation and window renewal are possible packages.", truncated: false }] }], "feasibility-2", new AbortController().signal, { fetcher: async () => reply([{ action: "addScenario", title: "Roof insulation", measures: "Assess roof insulation with planned repairs.", componentIds: ["roof"] }]) });
  assert.match(preview.importNotice, /could not be counted automatically/);
  assert.equal(preview.importCoverage, undefined);
});

test("an unlabelled maintenance baseline can accompany explicitly labelled renovation options", async () => {
  const mixed = messages("Import all scenarios.");
  mixed[0].attachments[0].text += "\nAdditional maintenance alternative: keep the separately documented maintenance scope.";
  const preview = await proposeFeasibilityChanges(model, mixed, "feasibility-2", new AbortController().signal, { fetcher: async (_, init) => {
    const task = JSON.parse(JSON.parse(init.body).messages[1].content);
    return reply([...additions(task.expectedSourceOptions), { action: "addScenario", title: "Additional maintenance alternative", sourceOption: "unlabelled", measures: "Keep the separately documented maintenance scope.", componentIds: [] }]);
  } });
  assert.equal(preview.changes.length, 5);
  assert.match(preview.importNotice, /could not be counted automatically/);
});
