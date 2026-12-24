import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment, parseAssessment } from "../lib/assessment-model.ts";
import { splitAssessmentNotes } from "../lib/assessment-notes.ts";
import { workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { createTaskGuidance } from "../lib/task-guidance.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { GET, PUT } from "../app/api/assessment/mjop/route.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-intake-"));
const modules = uiModules(); let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); });
after(() => { modules.close(); assert.equal(dirname(resolve(directory)), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
const request = answer => new Request("http://localhost/api/assessment/mjop", { method: "PUT", body: JSON.stringify({ answer }) });

test("MJOP answers persist independently of edits and require no explanation or source", async () => {
  assert.equal((await GET().json()).answer, null);
  const db = openAssessmentDatabase(); const original = db.read(); db.close();
  assert.equal((await PUT(request("no"))).status, 200);
  let reopened = openAssessmentDatabase();
  assert.equal(reopened.mjopAvailability(), "no");
  assert.deepEqual(reopened.read(), original, "the answer does not overwrite or revise building edits");
  assert.equal(JSON.parse(workspaceKnowledge("MJOP", "compact").find(item => item.id === "building").text).mjopAvailability, "no");
  const own = reopened.read(); own.building.name = "My building"; reopened.save(own); reopened.close();
  reopened = openAssessmentDatabase(); assert.equal(reopened.mjopAvailability(), "no"); reopened.close();
  assert.equal((await PUT(request("later"))).status, 200);
  assert.equal((await GET().json()).answer, "later");
  assert.equal((await PUT(request("yes"))).status, 200);
  assert.equal((await GET().json()).answer, "yes");
  assert.equal((await PUT(request("invalid"))).status, 400);
  const hostile = new Request("http://localhost/api/assessment/mjop", { method: "PUT", headers: { "sec-fetch-site": "cross-site" }, body: '{"answer":"no"}' });
  assert.equal((await PUT(hostile)).status, 403);
});

test("saved essential details can be completed without an MJOP or any sources", () => {
  const db = openAssessmentDatabase(); const record = newAssessment(); record.building.address = "Teststraat 1";
  record.building.maintenancePlan = "Unknown"; record.building.maintenanceSource = "";
  record.building.assessmentSource = ""; record.energy.forEach(row => row.source = ""); record.components.forEach(row => row.source = "");
  const saved = db.save(parseAssessment(record)); db.setMjopAvailability("no");
  assert.equal(db.setCompletion(saved.building.revision, true), true);
  assert.equal(db.completion(), true); db.close();
});

test("completed steps have no to-dos even with other steps unfinished and never call a model", async () => {
  const post = createTaskGuidance({ fetcher: async () => { throw Error("No model call allowed"); } });
  const db = openAssessmentDatabase(); const full = newAssessment(); full.building.address = "Teststraat 1";
  const saved = db.save(full); db.setCompletion(saved.building.revision, true); db.close();
  const finished = await post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "assessment", detail: "compact", completed: [], dirty: false }) }));
  assert.equal(finished.status, 200); assert.equal((await finished.json()).todo, "No to-dos open for this step.");
  const feasibility = openFeasibilityDatabase();
  try {
    const current = feasibility.read();
    const data = { ...emptyFeasibility(), reviewed: true, baselineScope: "Whole building", selectedScenarioId: "a", decisionReason: "Preferred scope for further study.", scenarios: ["a", "b"].map(id => ({ ...newScenario(id), title: id, measures: "Work in scope", technicalStatus: "Feasible", technicalFinding: "Screened", estimateNote: "Estimates remain unknown." })) };
    let result = feasibility.save(current.revision, current.buildingRevision, data);
    for (const id of ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"]) result = feasibility.complete(result.revision, id, true);
  } finally { feasibility.close(); }
  for (const id of ["1", "2", "3", "4", "5"]) {
    const response = await post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "feasibility-" + id, detail: "compact", completed: ["2.1." + id], dirty: false }) }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).todo, "No to-dos open for this step.");
  }
});

test("guidance is scoped to the current step and knows the remembered MJOP answer", async () => {
  const db = openAssessmentDatabase(); db.setMjopAvailability("no"); db.close();
  const calls = [];
  const feasibility = openFeasibilityDatabase();
  try { const current = feasibility.read(); feasibility.save(current.revision, current.buildingRevision, { ...emptyFeasibility(), scenarios: ["a", "b"].map(id => ({ ...newScenario(id), title: "Scenario " + id, measures: "Defined scope" })) }); } finally { feasibility.close(); }
  const post = createTaskGuidance({ fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body); calls.push(body);
    return Response.json({ done: true, done_reason: "stop", message: { content: '{"todo":"Review the open question in the current step."}' } });
  } });
  const todos = [];
  for (const view of ["assessment", "feasibility-1", "feasibility-2", "feasibility-3", "feasibility-4", "feasibility-5"]) {
    const response = await post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view, detail: "compact", completed: [], dirty: false }) }));
    assert.equal(response.status, 200);
    todos.push((await response.json()).todo);
  }
  const contexts = calls.map(call => JSON.parse(call.messages[1].content));
  assert.ok(contexts.every(item => item.mjopAvailability === "no"));
  assert.equal(contexts.length, 1, "feasibility guidance uses its actual saved fields instead of fictional model tasks");
  assert.match(todos[1], /Review the saved building information/);
  assert.match(todos[2], /Save and complete 1.3/);
  assert.match(todos[3], /technical status and finding/);
  assert.match(todos[4], /estimate ranges.*Scenario a/);
  assert.match(todos[5], /Choose one or more scenarios/);
  assert.match(calls[0].messages[0].content, /If mjopAvailability is no or later, do not remind/);
  assert.match(calls[0].messages[0].content, /All sources are optional/);
});

test("MJOP question offers upload only after yes and stays silent after no or not now", async () => {
  const { MjopIntakeCard } = await modules.load("app/mjop-intake.tsx");
  const props = { loading: false, saving: false, error: "", onAnswer() {}, onUpload() {}, onDismiss() {}, showUpload: false };
  const question = renderToStaticMarkup(h(MjopIntakeCard, { ...props, answer: null }));
  assert.match(question, /multi-year maintenance plan \(MJOP\)/i);
  assert.match(question, /Yes, I have one/); assert.match(question, /Not now/);
  for (const answer of ["no", "later", "yes"]) assert.equal(renderToStaticMarkup(h(MjopIntakeCard, { ...props, answer })), "");
  const upload = renderToStaticMarkup(h(MjopIntakeCard, { ...props, answer: "yes", showUpload: true }));
  assert.match(upload, /Upload MJOP/); assert.match(upload, /Uploading is optional/);
  assert.doesNotMatch(upload, /availability note/);
});

test("Notes omit imported building facts while preserving their evidence and actual findings", () => {
  const record = newAssessment();
  record.notes = [
    { id: "mjop-aaaaaaaaaaaaaaaa-fact-1", componentId: "", text: "Construction year: 1985", source: "Report p.1" },
    { id: "copy", componentId: "", text: "Bouwjaar: 1985", source: "" },
    { id: "different", componentId: "", text: "Construction year: 1986", source: "" },
    { id: "finding", componentId: "", text: "Roof leakage has occurred since 1985.", source: "" },
  ];
  const original = structuredClone(record.notes), parts = splitAssessmentNotes(record);
  assert.deepEqual(parts.notes.map(row => row.id), ["different", "finding"]);
  assert.deepEqual(parts.buildingEvidence.map(row => row.id), ["mjop-aaaaaaaaaaaaaaaa-fact-1", "copy"]);
  assert.deepEqual(record.notes, original, "no evidence is deleted");
});
