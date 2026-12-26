import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { newScenario, scenarioSelectionPatch } from "../lib/feasibility-model.ts";
import { proposeFeasibilityChanges, saveFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { proposeBuildingChanges, GET, POST } from "../lib/chat-changes.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines } from "../lib/chat-model.ts";
import { decisionDraftFields } from "../lib/decision-draft.ts";
import { decisionDraftInstructions } from "../lib/decision-text.ts";
import { stepPrompts } from "../lib/step-prompts.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { estimateNoticePrefix, estimateNoticeSignature, estimateAcceptanceText } from "../lib/estimate-notice.ts";
import { projectKey } from "../lib/project.ts";
import { clearProjectBrowserData } from "../lib/demo-browser.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const folder = mkdtempSync(join(tmpdir(), "vve-draft-fixes-")); let index = 0;
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(folder, ++index + ".sqlite");
  const building = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.address = "Teststraat 1"; const saved = building.save(data); building.setCompletion(saved.building.revision, true); } finally { building.close(); }
  const db = openFeasibilityDatabase();
  try { const record = db.read(); record.data.reviewed = true;
    record.data.scenarios = ["solar", "pump"].map(id => ({ ...newScenario(id), title: id, measures: "Study this renovation option.", technicalStatus: "Needs specialist", technicalFinding: "Verify the installation.", specialistCheck: "A specialist assessment is required.", estimateNote: "Quote pending." }));
    Object.assign(record.data, scenarioSelectionPatch(["solar", "pump"]), { decisionReason: "Existing reason", decisionQuestions: "Existing questions" });
    db.save(record.revision, record.buildingRevision, record.data);
  } finally { db.close(); }
});
after(() => rmSync(folder, { recursive: true, force: true }));
const model = { model: "qwen3:30b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const signal = () => new AbortController().signal;
const messages = content => [{ role: "user", content }];
const response = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });
const study = () => { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } };
const editStudy = change => { const db = openFeasibilityDatabase(); try { const record = db.read(); change(record.data); return db.save(record.revision, record.buildingRevision, record.data); } finally { db.close(); } };
const post = body => POST(new Request("http://localhost/api/chat/changes", { method: "POST", body: JSON.stringify(body) }));
const prompts = () => stepPrompts("feasibility-5", { assessmentComplete: true, completed: [], hasPreferredScenario: true });

test("reason and question buttons have independent intent, including legacy shared instructions and recent reason replies", () => {
  assert.deepEqual(decisionDraftFields(prompts()[0].prompt), ["decisionReason"]);
  assert.deepEqual(decisionDraftFields(prompts()[1].prompt), ["decisionQuestions"]);
  assert.deepEqual(decisionDraftFields(prompts()[1].prompt + " " + decisionDraftInstructions), ["decisionQuestions"]);
  assert.deepEqual(decisionDraftFields("Bitte formuliere die Fragen für die Eigentümerversammlung."), ["decisionQuestions"]);
  assert.deepEqual(decisionDraftFields("Draft my reason and meeting questions."), ["decisionReason", "decisionQuestions"]);
  assert.deepEqual(decisionDraftFields("Why did you draft the reason?"), []);
});

test("each decision button produces only its requested field, correcting a model that returns both", async () => {
  for (const [i, field] of ["decisionReason", "decisionQuestions"].entries()) {
    const before = study(), value = field === "decisionQuestions" ? "1. Can the roof support solar panels?\n2. Who will check the electrical supply?" : "Develop both options after the specialist checks.";
    let calls = 0;
    const history = [{ role: "user", content: "Draft the reason." }, { role: "assistant", content: "Previous reason." }, { role: "user", content: prompts()[i].prompt }];
    const preview = await proposeFeasibilityChanges(model, history, "feasibility-5", signal(), { fetcher: async (_url, init) => {
      const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
      assert.deepEqual(body.format.properties.changes.items.properties.field.enum ?? [body.format.properties.changes.items.properties.field.const], [field]);
      assert.match(task.planningInstruction, /ONLY for/);
      if (++calls === 1) return response([{ action: "setStudy", field: "decisionReason", value: "Wrong mixed reason" }, { action: "setStudy", field: "decisionQuestions", value: "Wrong mixed questions" }]);
      assert.match(task.correction, /ONLY for/);
      return response([{ action: "setStudy", field, value }]);
    } });
    assert.equal(calls, 2); assert.equal(preview.changes.length, 1); assert.equal(preview.changes[0].after, value);
    assert.deepEqual(study(), before);
    const saved = saveFeasibilityChanges(preview.id, [0]);
    assert.equal(saved.data[field], value);
    assert.equal(saved.data[field === "decisionQuestions" ? "decisionReason" : "decisionQuestions"], before.data[field === "decisionQuestions" ? "decisionReason" : "decisionQuestions"]);
    assert.deepEqual(saved.data.scenarios, before.data.scenarios);
    assert.deepEqual(saved.data.selectedScenarioIds, ["solar", "pump"]);
  }
});

test("meeting-question drafts cannot silently fall back to a prose answer without an insertable review", async () => {
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body);
    assert.equal(body.stream, false);
    return response([{ action: "setStudy", field: "decisionQuestions", value: "1. Which checks must be completed before detailed design?" }]);
  } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: messages(prompts()[1].prompt), prepareChanges: true, context: { mode: "step", view: "feasibility-5", detail: "compact" } }) }));
  const events = []; for await (const event of jsonLines(result.body)) events.push(event);
  const id = events.find(event => event.type === "done").changeId;
  assert.match(id, /^study-change-/);
  const preview = await (await GET(new Request("http://localhost/api/chat/changes?id=" + id))).json();
  assert.equal(preview.changes[0].label, "Questions for the owners meeting");
  assert.equal((await post({ id, selected: [0] })).status, 200);
  assert.match(study().data.decisionQuestions, /^1\. Which checks/);
  assert.equal(study().data.decisionReason, "Existing reason");
});

test("saving manual edits no longer strands a proposal: refresh creates a new review, then saves only selected fields", async () => {
  const preview = await proposeFeasibilityChanges(model, messages("Draft the reason."), "feasibility-5", signal(), { fetcher: async () => response([{ action: "setStudy", field: "decisionReason", value: "Proposed reason" }]) });
  const manual = editStudy(data => { data.decisionReason = "Manually adjusted reason"; data.decisionQuestions = "Keep my questions"; data.scenarios[0].decisionRemarks = "Keep my remarks"; });
  assert.equal((await post({ id: preview.id, selected: [0] })).status, 409);
  const refreshed = await post({ id: preview.id, action: "refresh" }); assert.equal(refreshed.status, 200);
  const review = await refreshed.json();
  assert.notEqual(review.id, preview.id); assert.equal(review.revision, manual.revision);
  assert.equal(review.changes[0].before, "Manually adjusted reason"); assert.equal(review.changes[0].after, "Proposed reason");
  assert.match(review.refreshNotice, /earlier information/);
  assert.deepEqual(study(), manual, "refreshing only prepares a new comparison");
  assert.equal((await post({ id: preview.id, selected: [0] })).status, 409, "old preview never becomes valid behind another tab's back");
  assert.equal((await post({ id: review.id, selected: [0] })).status, 200);
  assert.equal(study().data.decisionReason, "Proposed reason"); assert.equal(study().data.decisionQuestions, "Keep my questions");
  assert.equal(study().data.scenarios[0].decisionRemarks, "Keep my remarks");
  assert.equal((await post({ id: review.id, action: "refresh" })).status, 409);
});

test("refreshed reviews still reject a newer save, missing scenario targets, expiry and cross-site requests", async () => {
  const preview = await proposeFeasibilityChanges(model, messages("Draft meeting questions."), "feasibility-5", signal(), { fetcher: async () => response([{ action: "setStudy", field: "decisionQuestions", value: "1. Who will check the roof?" }]) });
  const updated = await (await post({ id: preview.id, action: "refresh" })).json();
  editStudy(data => { data.decisionReason = "Newer manual reason"; });
  assert.equal((await post({ id: updated.id, selected: [0] })).status, 409);
  const cross = new Request("http://localhost/api/chat/changes", { method: "POST", headers: { "sec-fetch-site": "cross-site" }, body: JSON.stringify({ id: preview.id, action: "refresh" }) });
  assert.equal((await POST(cross)).status, 403);
  const knowledge = openKnowledge();
  try { const item = knowledge.get(preview.id), stored = JSON.parse(item.text); stored.expires = Date.now() - 1; knowledge.put(item.id, item.title, JSON.stringify(stored), "change"); } finally { knowledge.close(); }
  assert.equal((await post({ id: preview.id, action: "refresh" })).status, 400);
  const technical = await proposeFeasibilityChanges(model, messages("Draft technical checks."), "feasibility-3", signal(), { fetcher: async () => response([{ action: "setScenario", id: "solar", field: "technicalFinding", value: "Verify the roof before design." }]) });
  editStudy(data => { data.scenarios = data.scenarios.filter(row => row.id !== "solar"); Object.assign(data, scenarioSelectionPatch(["pump"])); });
  const missing = await post({ id: technical.id, action: "refresh" });
  assert.equal(missing.status, 400); assert.match((await missing.json()).error, /removed/);
});

test("building previews also refresh current values without losing unrelated saved edits", async () => {
  const quote = "Please set the number of homes to 30.";
  const db = openAssessmentDatabase(); const original = db.read(); db.setCompletion(original.building.revision, false); db.close();
  const preview = await proposeBuildingChanges(model, messages(quote), [], signal(), { fetcher: async () => response([{ action: "set", section: "building", id: original.building.id, field: "homes", value: 30, source: "user-0", quote }]) });
  const manualDb = openAssessmentDatabase(); const manual = manualDb.read(); manual.building.homes = 26; manual.building.city = "Venlo"; manualDb.save(manual); manualDb.close();
  const refreshed = await post({ id: preview.id, action: "refresh" }); assert.equal(refreshed.status, 200);
  const review = await refreshed.json(); assert.equal(review.changes[0].before, "26"); assert.equal(review.changes[0].after, "30");
  assert.equal((await post({ id: review.id, selected: [0] })).status, 200);
  const resultDb = openAssessmentDatabase(); try { assert.equal(resultDb.read().building.homes, 30); assert.equal(resultDb.read().building.city, "Venlo"); } finally { resultDb.close(); }
});

test("source notices identify prior acceptance and acknowledge each project/scenario/version separately", async () => {
  const row = { ...newScenario("solar"), costLow: 14000, estimateProvenance: [{ field: "costLow", value: 14000, source: "Ideas.pdf", quote: "Solar costs EUR 14,000.", origin: "document", acceptedInStep: "2.1.2" }] };
  const signature = estimateNoticeSignature(row);
  const first = projectKey("a", estimateNoticePrefix + row.id), second = projectKey("a", estimateNoticePrefix + "pump"), otherProject = projectKey("b", estimateNoticePrefix + row.id);
  const seen = new Map([[first, signature]]);
  assert.notEqual(seen.get(second), signature); assert.notEqual(seen.get(otherProject), signature);
  assert.equal(estimateNoticeSignature(structuredClone(row)), signature);
  assert.notEqual(estimateNoticeSignature({ ...row, estimateProvenance: [{ ...row.estimateProvenance[0], source: "New quote.pdf" }] }), signature);
  assert.match(estimateAcceptanceText(row), /earlier step \(2\.1\.2\)/);
  assert.match(estimateAcceptanceText({ ...row, estimateProvenance: [{ ...row.estimateProvenance[0], acceptedInStep: "2.1.4" }] }), /this cost-comparison step/);
  const modules = uiModules();
  try {
    const { ScenarioEstimateOrigin } = await modules.load("app/scenario-estimate-origin.tsx");
    const html = renderToStaticMarkup(h(ScenarioEstimateOrigin, { scenario: row }));
    assert.match(html, /Understood<\/button>/); assert.match(html, /earlier step/); assert.match(html, /already filled in/);
    const values = new Set([first, second, otherProject]);
    const storage = { get length() { return values.size; }, key: i => [...values][i], removeItem: key => values.delete(key) };
    clearProjectBrowserData(storage, "a"); assert.deepEqual([...values], [otherProject]);
  } finally { modules.close(); }
});
