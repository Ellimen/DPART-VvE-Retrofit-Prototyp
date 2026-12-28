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
import { allowsChangePlanning } from "../lib/chat-intent.ts";
import { proposeBuildingChanges, GET, POST, PATCH } from "../lib/chat-changes.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines } from "../lib/chat-model.ts";
import { decisionDraftFields, scenarioDecisionDraftFields, scenarioDecisionDraftTargets, resolveScenarioDecisionDraft } from "../lib/decision-draft.ts";
import { decisionDraftInstructions } from "../lib/decision-text.ts";
import { asksAboutOptionalDecisionFields } from "../lib/optional-decision-help.ts";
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

test("natural benefit commands and shared-number references resolve the requested fields and both saved ideas", () => {
  for (const command of ["please also give me the benefits for both ideas", "provide benefits for both ideas", "add Benefits and remarks fpr idea 1 and 2"]) {
    assert.ok(scenarioDecisionDraftFields(command).includes("additionalBenefits"));
  }
  assert.deepEqual(scenarioDecisionDraftFields("add Benefits and remarks fpr idea 1 and 2"), ["additionalBenefits", "decisionRemarks"]);
  assert.deepEqual(scenarioDecisionDraftFields("Bitte nenne die Vorteile für beide Szenarien."), ["additionalBenefits"]);
  assert.deepEqual(scenarioDecisionDraftFields("Why are the additional benefits empty?"), []);
  assert.deepEqual(scenarioDecisionDraftFields(prompts()[0].prompt + " " + decisionDraftInstructions), []);
  const rows = ["S1: Insulation", "S2: Windows", "Idea 1: Solar panels", "Idea 2: Hybrid heat pump"].map((title, i) => ({ ...newScenario("saved-" + i), title }));
  for (const text of ["give me benefits for both ideas", "add Benefits and remarks fpr idea 1 and 2", "provide benefits for ideas 1 & 2", "draft benefits for Idee 1 und 2"]) {
    assert.deepEqual(scenarioDecisionDraftTargets(text, rows, ["saved-0", "saved-1"]).map(row => row.id), ["saved-2", "saved-3"], text);
  }
  assert.deepEqual(scenarioDecisionDraftTargets("draft benefits for S1 and 2", rows, []).map(row => row.id), ["saved-0", "saved-1"]);
  assert.deepEqual(scenarioDecisionDraftTargets("draft benefits for S1, use the 2028 plan", rows, []).map(row => row.id), ["saved-0"]);
  assert.deepEqual(scenarioDecisionDraftTargets("draft benefits for all scenarios", rows, ["saved-0"]).map(row => row.id), rows.map(row => row.id));
  assert.deepEqual(scenarioDecisionDraftTargets("add benefits for the first scenario", rows, ["saved-3"]).map(row => row.id), ["saved-0"]);
  assert.deepEqual(scenarioDecisionDraftTargets("add benefits for the first and second scenarios", rows, ["saved-3"]).map(row => row.id), ["saved-0", "saved-1"]);
  assert.throws(() => scenarioDecisionDraftTargets("add benefits for the fifth scenario", rows, []), /position does not exist/);
  assert.throws(() => scenarioDecisionDraftTargets("give benefits for both scenarios", rows, []), /Please name the scenarios/);
  assert.throws(() => scenarioDecisionDraftTargets("add benefits for ideas 1 and 9", rows, []), /No saved scenario/);
});

const draftResponse = (drafts, study) => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, drafts, ...(study ? { study } : {}) }) } });

test("fixed scenario slots yield distinct insertable benefits and retry an operations array with duplicate edits", async () => {
  editStudy(data => {
    data.scenarios[0].title = "Idea 1: Solar panels on shared roof";
    data.scenarios[1].title = "Idea 2: Shared hybrid heat pump";
    data.scenarios.push(...["S1: Insulation", "S2: Windows", "S3: Roof"].map((title, i) => ({ ...newScenario("s" + i), title, measures: "Other saved work" })));
    Object.assign(data, scenarioSelectionPatch(["s0", "s1"]));
  });
  const before = study();
  const values = ["- Generate electricity for shared equipment.\n- Coordinate installation with roof renewal, subject to the roof check.", "- Potentially reduce reliance on gas; compatibility and electrical capacity still need checking."];
  let calls = 0;
  const history = [...messages("Draft the reason."), { role: "assistant", content: "Previous reason and questions" }, ...messages("please also give me the benefits for both ideas")];
  const preview = await proposeFeasibilityChanges(model, history, "feasibility-5", signal(), { fetcher: async (_url, init) => {
    const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content), schema = body.format.properties;
    assert.equal(schema.changes, undefined, "the model cannot generate duplicate field operations");
    assert.deepEqual(schema.drafts.required, ["scenario-1", "scenario-2"]);
    assert.deepEqual(schema.drafts.properties["scenario-1"].required, ["additionalBenefits"]);
    assert.equal(schema.drafts.properties["scenario-1"].additionalProperties, false);
    assert.deepEqual(task.study.scenarios.map(row => row.title), before.data.scenarios.slice(0, 2).map(row => row.title));
    assert.match(task.planningInstruction, /fixed drafts object/);
    if (++calls === 1) return response([
      { action: "setScenario", id: "scenario-1", field: "additionalBenefits", value: "First benefit" },
      { action: "setScenario", id: "scenario-1", field: "additionalBenefits", value: "Conflicting second benefit" },
    ]);
    assert.match(task.correction, /fixed drafts object/);
    return draftResponse(Object.fromEntries(values.map((additionalBenefits, i) => ["scenario-" + (i + 1), { additionalBenefits }])));
  } });
  assert.equal(calls, 2); assert.equal(preview.changes.length, 2);
  assert.match(preview.changes[0].label, /Idea 1.*Additional benefits/);
  assert.match(preview.changes[1].label, /Idea 2.*Additional benefits/);
  assert.deepEqual(preview.changes.map(row => row.after), values);
  assert.deepEqual(study(), before);
  const saved = saveFeasibilityChanges(preview.id, [0, 1]), expected = structuredClone(before.data);
  expected.scenarios[0].additionalBenefits = values[0]; expected.scenarios[1].additionalBenefits = values[1];
  assert.deepEqual(saved.data, expected, "only the requested benefits change");
});

test("incomplete or out-of-scope keyed drafts are rejected without writes or prose fallback", async () => {
  for (const invalid of [
    {},
    { "scenario-1": { additionalBenefits: "Only one option covered" } },
    { "scenario-1": { additionalBenefits: "Benefit", costBasis: "Total investment" }, "scenario-2": { additionalBenefits: "Other benefit" } },
    { "scenario-1": { additionalBenefits: " " }, "scenario-2": { additionalBenefits: "Other benefit" } },
    { solar: { additionalBenefits: "Wrong identity" }, pump: { additionalBenefits: "Wrong identity" } },
    { "scenario-1": { additionalBenefits: "Benefit", decisionRemarks: "Unasked remark" }, "scenario-2": { additionalBenefits: "Other benefit" } },
  ]) {
    const before = study(); let calls = 0;
    await assert.rejects(() => proposeFeasibilityChanges(model, messages("give me the benefits for both ideas"), "feasibility-5", signal(), { fetcher: async () => { calls++; return draftResponse(invalid); } }), /valid preview/);
    assert.equal(calls, 2); assert.deepEqual(study(), before);
  }
});

test("benefit and remark proposals support selective acceptance and an explicitly combined reason request", async () => {
  const before = study();
  const preview = await proposeFeasibilityChanges(model, messages("Write the reason, benefits and remarks for both scenarios."), "feasibility-5", signal(), { fetcher: async () => draftResponse(
    Object.fromEntries(["solar", "pump"].map((id, i) => ["scenario-" + (i + 1), { additionalBenefits: "Possible benefit for " + id, decisionRemarks: "Check suitability for " + id }])),
    { decisionReason: "A new reason" },
  ) });
  const saved = saveFeasibilityChanges(preview.id, [2]), expected = structuredClone(before.data);
  expected.scenarios[0].decisionRemarks = "Check suitability for solar";
  assert.deepEqual(saved.data, expected);
});

test("ambiguous both-scenario benefit requests ask for names before contacting the model", async () => {
  editStudy(data => { data.scenarios.push({ ...newScenario("extra"), title: "Another option", measures: "Extra scope" }); Object.assign(data, scenarioSelectionPatch([])); });
  let calls = 0;
  await assert.rejects(() => proposeFeasibilityChanges(model, messages("give me benefits for both scenarios"), "feasibility-5", signal(), { fetcher: async () => { calls++; return response([]); } }), /Please name.*solar; pump; Another option/);
  assert.equal(calls, 0);
});

test("the exact add Benefits and remarks request produces four selectively savable proposals through the chat endpoint", async () => {
  editStudy(data => { data.scenarios[0].title = "Idea 1: Solar panels"; data.scenarios[1].title = "Idea 2: Hybrid heat pump"; });
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body), schema = body.format.properties.drafts;
    assert.equal(body.stream, false);
    assert.deepEqual(schema.required, ["scenario-1", "scenario-2"]);
    for (const row of Object.values(schema.properties)) assert.deepEqual(row.required, ["additionalBenefits", "decisionRemarks"]);
    return draftResponse({
      "scenario-1": { additionalBenefits: "Possible shared electricity benefit.", decisionRemarks: "Check the roof first." },
      "scenario-2": { additionalBenefits: "Possible reduced reliance on gas.", decisionRemarks: "Check compatibility first." },
    });
  } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
    messages: [...messages("Questions for the owners meeting (optional), fill that in for me"), { role: "assistant", content: "Earlier questions saved." }, ...messages("add Benefits and remarks fpr idea 1 and 2")],
    prepareChanges: true, context: { mode: "step", view: "feasibility-5", detail: "compact" },
  }) }));
  const events = []; for await (const event of jsonLines(result.body)) events.push(event);
  const id = events.find(event => event.type === "done").changeId;
  assert.match(id, /^study-change-/);
  const preview = await (await GET(new Request("http://localhost/api/chat/changes?id=" + id))).json();
  assert.equal(preview.changes.length, 4);
  assert.deepEqual(preview.changes.map(row => row.label), [
    "Idea 1: Solar panels · Additional benefits", "Idea 1: Solar panels · Additional remarks",
    "Idea 2: Hybrid heat pump · Additional benefits", "Idea 2: Hybrid heat pump · Additional remarks",
  ]);
  assert.equal((await post({ id, selected: [2] })).status, 200);
  assert.equal(study().data.scenarios[0].additionalBenefits, "");
  assert.equal(study().data.scenarios[1].additionalBenefits, "Possible reduced reliance on gas.");
  assert.equal(study().data.scenarios[1].decisionRemarks, "");
  assert.equal(study().data.decisionReason, "Existing reason");
  assert.equal(study().data.decisionQuestions, "Existing questions");
});

test("benefit drafts retry fabricated savings figures and retain recorded years and ordinary numbered bullets", async () => {
  editStudy(data => { data.scenarios[0].measures = "Install panels after the roof renewal in 2028."; });
  let calls = 0;
  const preview = await proposeFeasibilityChanges(model, messages("give me benefits for both ideas"), "feasibility-5", signal(), { fetcher: async (_url, init) => {
    const task = JSON.parse(JSON.parse(init.body).messages[1].content);
    if (++calls === 2) assert.match(task.correction, /invented percentages/);
    return draftResponse({
      "scenario-1": { additionalBenefits: "1. Generate electricity after the planned roof renewal in 2028.\n2. Potentially reduce CO2 emissions." },
      "scenario-2": { additionalBenefits: calls === 1 ? "Reduce gas consumption by up to 30%." : "Potentially reduce reliance on gas, subject to the compatibility check." },
    });
  } });
  assert.equal(calls, 2); assert.equal(preview.changes.length, 2);
  assert.doesNotMatch(preview.changes.map(row => row.after).join(" "), /30%/);
  assert.match(preview.changes[0].after, /2028/);
});

test("matching saved benefit text does not create an empty review or repeat another field request", async () => {
  editStudy(data => { for (const row of data.scenarios) row.additionalBenefits = "Existing benefit"; });
  await assert.rejects(() => proposeFeasibilityChanges(model, messages("add benefits for both scenarios"), "feasibility-5", signal(), { fetcher: async () => draftResponse({
    "scenario-1": { additionalBenefits: "Existing benefit" }, "scenario-2": { additionalBenefits: "Existing benefit" },
  }) }), /already matches the saved fields/);
});

function completeStudyThrough(last = 4) {
  const db = openFeasibilityDatabase();
  try {
    let record = db.read();
    for (let i = 1; i <= last; i++) record = db.complete(record.revision, "2.1." + i, true);
    return record;
  } finally { db.close(); }
}

async function sourcedDecisionDraft(filename = "Benefits.pdf") {
  const source = "Solar panels can generate electricity for shared equipment. A hybrid heat pump may reduce reliance on gas. Specialist checks are still required.";
  return proposeFeasibilityChanges(model, [{
    role: "user", content: "add benefits and remarks for both scenarios",
    attachments: [{ name: filename, text: source, truncated: false }],
  }], "feasibility-5", signal(), { fetcher: async (_url, init) => {
    const task = JSON.parse(JSON.parse(init.body).messages[1].content);
    const passage = task.sources.find(row => row.title === filename).text.match(/\[(p\d+)\]/)[1];
    return draftResponse({
      "scenario-1": { additionalBenefits: "Possible electricity for shared equipment.", decisionRemarks: "Confirm the roof checks first.", evidence: [{ field: "scenario", passage }] },
      "scenario-2": { additionalBenefits: "Possible reduced reliance on gas.", decisionRemarks: "Confirm system compatibility first.", evidence: [{ field: "scenario", passage }] },
    });
  } });
}

test("decision text citations save in open 2.1.5 while completed 2.1.4 stays closed", async () => {
  editStudy(data => { for (const row of data.scenarios) row.source = "Original scenario document accepted earlier"; });
  const before = completeStudyThrough();
  const preview = await sourcedDecisionDraft();
  assert.equal(preview.view, "feasibility-5"); assert.equal(preview.changes.length, 4);
  assert.ok(preview.changes.every(row => row.source === "Benefits.pdf" && row.quote.includes("Specialist checks")));
  assert.deepEqual(study(), before);
  const saved = saveFeasibilityChanges(preview.id, [0, 1, 2, 3]);
  assert.deepEqual(saved.completed, ["2.1.1", "2.1.2", "2.1.3", "2.1.4"]);
  const expected = structuredClone(before.data);
  expected.scenarios[0].additionalBenefits = "Possible electricity for shared equipment.";
  expected.scenarios[0].decisionRemarks = "Confirm the roof checks first.";
  expected.scenarios[1].additionalBenefits = "Possible reduced reliance on gas.";
  expected.scenarios[1].decisionRemarks = "Confirm system compatibility first.";
  assert.deepEqual(saved.data, expected, "source evidence for decision text must not overwrite scenario or cost sources");
  const persisted = await (await GET(new Request("http://localhost/api/chat/changes?id=" + preview.id))).json();
  assert.equal(persisted.status, "saved");
  assert.ok(persisted.changes.every(row => row.source === "Benefits.pdf" && row.quote.includes("Specialist checks")));
});

test("image-backed decision text does not alter estimate notes or require reopening cost comparison", async () => {
  const before = completeStudyThrough();
  const preview = await sourcedDecisionDraft("Benefits.png");
  assert.ok(preview.changes.every(row => row.source.includes("image reading")));
  assert.equal((await post({ id: preview.id, selected: [0] })).status, 200);
  const saved = study(), expected = structuredClone(before.data);
  expected.scenarios[0].additionalBenefits = "Possible electricity for shared equipment.";
  assert.deepEqual(saved.data, expected);
  assert.deepEqual(saved.completed, before.completed);
});

test("sourced decision text requires reopening 2.1.5 itself when complete and refreshes without reopening 2.1.4", async () => {
  completeStudyThrough(5);
  const preview = await sourcedDecisionDraft();
  const blocked = await post({ id: preview.id, selected: [0] });
  assert.equal(blocked.status, 400);
  const error = (await blocked.json()).error;
  assert.match(error, /Open 2\.1\.5/); assert.doesNotMatch(error, /Open 2\.1\.4/);
  const db = openFeasibilityDatabase();
  try { const record = db.read(); db.complete(record.revision, "2.1.5", false); } finally { db.close(); }
  const refreshed = await post({ id: preview.id, action: "refresh" });
  assert.equal(refreshed.status, 200);
  const updated = await refreshed.json();
  assert.equal((await post({ id: updated.id, selected: [0] })).status, 200);
  assert.deepEqual(study().completed, ["2.1.1", "2.1.2", "2.1.3", "2.1.4"]);
});

test("real investment edits still require reopening completed 2.1.4", async () => {
  const before = completeStudyThrough();
  const preview = await proposeFeasibilityChanges(model, messages("Fill the solar investment with 14000 EUR."), "feasibility-4", signal(), {
    fetcher: async () => response([{ action: "setScenario", id: "scenario-1", field: "costLow", value: 14000 }]),
  });
  const result = await post({ id: preview.id, selected: [0] });
  assert.equal(result.status, 400);
  assert.match((await result.json()).error, /Open 2\.1\.4/);
  assert.deepEqual(study(), before);
});

const patch = body => PATCH(new Request("http://localhost/api/chat/changes", { method: "PATCH", body: JSON.stringify(body) }));
const editRequest = (record, preview, draft, selected = [0], comparison) => ({
  id: preview.id, selected, revision: record.revision, buildingRevision: record.buildingRevision, draft, comparison,
});
async function questionsPreview() {
  return proposeFeasibilityChanges(model, messages("Draft meeting questions."), "feasibility-5", signal(), {
    fetcher: async () => response([{ action: "setStudy", field: "decisionQuestions", value: "1. Which option should we investigate further?" }]),
  });
}

test("a greeting or general capability question cannot replay an earlier meeting-question draft", async () => {
  const before = study();
  let calls = 0;
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    calls++; const body = JSON.parse(init.body); assert.equal(body.stream, true); assert.doesNotMatch(body.messages[0].content, /CURRENT STEP TASK/);
    return new Response(JSON.stringify({ message: { content: "Hi! I can help with your renovation." }, done: true, done_reason: "stop" }) + "\n");
  } });
  for (const text of ["hi", "Hi!", "hi :)", "hallo was kannst du mir erzählen?", "What can you do?", "Vielen Dank!"]) {
    const history = [{ role: "user", content: "Draft meeting questions." }, { role: "assistant", content: "Review the proposed meeting questions below." }, { role: "user", content: text }];
    const res = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: history, prepareChanges: true, context: { view: "feasibility-5", mode: "step", detail: "compact", currentTodo: "Draft meeting questions." } }) }));
    const events = []; for await (const event of jsonLines(res.body)) events.push(event);
    assert.equal(res.status, 200);
    assert.equal(events.at(-1).type, "done"); assert.equal(events.at(-1).changeId, undefined);
    assert.match(events[0].text, /Hi!|You're welcome/);
    assert.doesNotMatch(events[0].text, /Review the proposed|1\. Which|specialist checks/);
  }
  assert.equal(calls, 6); assert.deepEqual(study(), before);
  for (const request of ["hi", "hallo was kannst du mir erzählen?"]) {
    assert.equal(await proposeFeasibilityChanges(model, messages(request), "feasibility-5", signal(), { fetcher: async () => { throw Error("Planner must not run."); } }), null);
    assert.equal(await proposeBuildingChanges(model, messages(request), [], signal(), { fetcher: async () => { throw Error("Planner must not run."); } }), null);
  }
  assert.equal(allowsChangePlanning("Hi, draft meeting questions."), true);
  assert.equal(allowsChangePlanning("Kannst du Szenarios erstellen?"), true);
  assert.equal(allowsChangePlanning("Ich habe ein A+ :)"), false);
  assert.equal(allowsChangePlanning("Ich habe ein A+ :)", false, [{ role: "assistant", content: "What is your energy label?" }, { role: "user", content: "Ich habe ein A+ :)" }]), true);
  assert.equal(allowsChangePlanning("gerne"), false);
});

test("ordinary questions use the answer model, not the earlier decision planner", async () => {
  const before = study();
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body);
    assert.equal(body.stream, true, "an ordinary question must not invoke a structured changes planner");
    assert.match(body.messages[0].content, /Respond directly to the latest user message/);
    assert.match(body.messages.at(-1).content, /Why is solar useful\?/);
    return new Response(JSON.stringify({ message: { content: "Solar can generate electricity for shared use." }, done: true, done_reason: "stop" }) + "\n");
  } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
    messages: [{ role: "user", content: "Draft meeting questions." }, { role: "assistant", content: "Here is your review." }, { role: "user", content: "Why is solar useful?" }],
    prepareChanges: true, context: { view: "feasibility-5", mode: "step", detail: "compact" },
  }) }));
  const events = []; for await (const event of jsonLines(result.body)) events.push(event);
  assert.equal(events.at(-1).type, "done"); assert.equal(events.at(-1).changeId, undefined);
  assert.match(events[0].text, /Solar can generate/);
  assert.deepEqual(study(), before);
});

test("manual decision edits and selected AI questions save together in one revision without refresh", async () => {
  const before = completeStudyThrough(), preview = await questionsPreview();
  const draft = structuredClone(before.data);
  draft.decisionReason = "My new reason."; draft.scenarios[0].decisionRemarks = "Keep this manually entered remark.";
  const res = await patch(editRequest(before, preview, draft));
  assert.equal(res.status, 200);
  const result = await res.json(); assert.equal(result.saved, true); assert.equal(result.record.revision, before.revision + 1);
  assert.equal(result.record.data.decisionReason, draft.decisionReason); assert.equal(result.record.data.scenarios[0].decisionRemarks, draft.scenarios[0].decisionRemarks);
  assert.equal(result.record.data.decisionQuestions, preview.changes[0].after);
  assert.deepEqual(result.record.completed, before.completed);
  assert.equal((await patch(editRequest(result.record, preview))).status, 409);
});

test("a proposal remains usable after unrelated edits were already saved", async () => {
  const preview = await questionsPreview();
  const current = editStudy(data => { data.decisionReason = "New saved reason."; });
  const res = await patch(editRequest(current, preview));
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.record.data.decisionReason, "New saved reason.");
  assert.equal(result.record.data.decisionQuestions, preview.changes[0].after);
});

test("an overlapping unsaved edit is shown for renewed selection before saving anything", async () => {
  const preview = await questionsPreview(), before = study(), draft = structuredClone(before.data);
  draft.decisionQuestions = "My own questions."; draft.decisionReason = "Keep my reason.";
  const res = await patch(editRequest(before, preview, draft));
  assert.equal(res.status, 409);
  const conflict = await res.json();
  assert.equal(conflict.saved, false); assert.deepEqual(conflict.conflicts, [0]);
  assert.equal(conflict.preview.changes[0].before, "My own questions.");
  assert.deepEqual(study(), before);
  draft.decisionQuestions = "Even newer questions.";
  const again = await patch(editRequest(before, preview, draft, [0], conflict.comparison));
  assert.equal(again.status, 409, "an earlier comparison cannot authorise overwriting the changed form");
  const fresh = await again.json();
  assert.equal(fresh.preview.changes[0].before, draft.decisionQuestions);
  const saved = await patch(editRequest(before, preview, draft, [0], fresh.comparison));
  assert.equal(saved.status, 200);
  assert.equal(study().data.decisionQuestions, preview.changes[0].after); assert.equal(study().data.decisionReason, draft.decisionReason);
});

test("a stale editor or a cross-site request cannot overwrite another saved record", async () => {
  const preview = await questionsPreview(), before = study(), draft = structuredClone(before.data);
  draft.decisionReason = "Old tab's edit.";
  const other = editStudy(data => { data.decisionReason = "New tab's edit."; });
  assert.equal((await patch(editRequest(before, preview, draft))).status, 409);
  assert.deepEqual(study(), other);
  const res = await PATCH(new Request("http://localhost/api/chat/changes", { method: "PATCH", headers: { "sec-fetch-site": "cross-site" }, body: JSON.stringify(editRequest(other, preview)) }));
  assert.equal(res.status, 403);
});

test("building form and AI fields also save together; completed records stay protected", async () => {
  const db = openAssessmentDatabase(); let before;
  try { before = db.read(); db.setCompletion(before.building.revision, false); before = db.read(); } finally { db.close(); }
  const phrase = "Set the number of homes to 30.";
  const preview = await proposeBuildingChanges(model, messages(phrase), [], signal(), { fetcher: async () => response([{ action: "set", section: "building", id: before.building.id, field: "homes", value: 30, source: "user-0", quote: phrase }]) });
  const draft = structuredClone(before); draft.building.city = "Venlo";
  const res = await patch({ id: preview.id, selected: [0], revision: before.building.revision, draft });
  assert.equal(res.status, 200);
  const saved = (await res.json()).record;
  assert.equal(saved.building.homes, 30); assert.equal(saved.building.city, "Venlo"); assert.equal(saved.building.revision, before.building.revision + 1);
  const db2 = openAssessmentDatabase(); try { db2.setCompletion(saved.building.revision, true); } finally { db2.close(); }
  const nextPhrase = "Set the number of homes to 31.";
  const next = await proposeBuildingChanges(model, messages(nextPhrase), [], signal(), { fetcher: async () => response([{ action: "set", section: "building", id: before.building.id, field: "homes", value: 31, source: "user-0", quote: nextPhrase }]) });
  const db3 = openAssessmentDatabase(); let locked; try { locked = db3.read(); } finally { db3.close(); }
  assert.equal((await patch({ id: next.id, selected: [0], revision: locked.building.revision })).status, 400);
});

test("conflicting suggestions may be deselected while other AI changes and manual edits save in 2.1.5", async () => {
  const before = completeStudyThrough(), preview = await sourcedDecisionDraft(), draft = structuredClone(before.data);
  const target = preview.changes.findIndex(change => change.label === "solar · Additional benefits");
  const other = preview.changes.findIndex(change => change.label === "pump · Additional benefits");
  assert.notEqual(target, -1); assert.notEqual(other, -1);
  draft.scenarios[0].additionalBenefits = "My own benefit."; draft.decisionReason = "My own reason.";
  const res = await patch(editRequest(before, preview, draft, [target, other]));
  assert.equal(res.status, 409);
  const conflict = await res.json();
  assert.deepEqual(conflict.conflicts, [target]);
  const saved = await patch(editRequest(before, preview, draft, [other], conflict.comparison));
  assert.equal(saved.status, 200);
  assert.equal(study().data.scenarios[0].additionalBenefits, "My own benefit.");
  assert.equal(study().data.scenarios[1].additionalBenefits, preview.changes[other].after);
  assert.equal(study().data.decisionReason, "My own reason.");
  assert.deepEqual(study().completed, before.completed);
});

test("repeated invented benefits are rewritten before the original request fails", async () => {
  editStudy(data => {
    data.scenarios[0].title = "Idea 1: Solar panels on shared roof";
    data.scenarios[0].measures = "Install solar panels for electricity generation after the roof renewal.";
    data.scenarios[1].title = "Idea 2: Shared hybrid heat pump";
    data.scenarios[1].measures = "Improve shared heating with a hybrid heat pump.";
  });
  const before = study();
  let calls = 0;
  const preview = await proposeFeasibilityChanges(model, messages("Can you add additional benefits for both ideas please?"), "feasibility-5", signal(), {
    fetcher: async (_url, init) => {
      const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
      calls++;
      assert.match(body.messages[0].content, /Prefer qualitative/);
      if (calls > 1) {
        assert.match(task.correction, /rewrite.*qualitative statements/);
        assert.equal(task.rejectedDrafts[0].scenario, "Idea 1: Solar panels on shared roof");
        assert.deepEqual(task.rejectedDrafts[0].unsupported, [37]);
      }
      return draftResponse({
        "scenario-1": { additionalBenefits: calls < 3 ? "Cut electricity bills by 37%." : "Use electricity generated on the shared roof, with potential savings depending on shared consumption." },
        "scenario-2": { additionalBenefits: "Potentially reduce reliance on gas, subject to technical checks." },
      });
    },
  });
  assert.equal(calls, 3);
  assert.equal(preview.changes.length, 2);
  assert.doesNotMatch(preview.changes.map(c => c.after).join(" "), /37%/);
  assert.deepEqual(study(), before);
  const saved = saveFeasibilityChanges(preview.id, [0, 1]);
  assert.match(saved.data.scenarios[0].additionalBenefits, /potential savings/);
  assert.match(saved.data.scenarios[1].additionalBenefits, /reduce reliance on gas/);
  assert.equal(saved.data.decisionReason, before.data.decisionReason);
});

test("persistent invalid decision drafts offer Retry answer instead of silently re-running on punctuation", async () => {
  editStudy(data => { data.scenarios[0].title = "Idea 1: Solar panels"; data.scenarios[1].title = "Idea 2: Hybrid heat pump"; });
  const before = study();
  let calls = 0;
  assert.equal(allowsChangePlanning("?"), false);
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    calls++;
    assert.equal(JSON.parse(init.body).stream, false);
    return draftResponse({
      "scenario-1": { additionalBenefits: "Save 37%." },
      "scenario-2": { additionalBenefits: "Reduce reliance on gas." },
    });
  } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
    messages: messages("Can you add additional benefits for both ideas please?"),
    prepareChanges: true, context: { view: "feasibility-5", mode: "step", detail: "compact" },
  }) }));
  const events = []; for await (const event of jsonLines(result.body)) events.push(event);
  assert.equal(calls, 3);
  assert.match(events[0].text, /No values were changed/);
  assert.equal(events.at(-1).type, "error");
  assert.match(events.at(-1).error, /Retry answer/);
  assert.deepEqual(study(), before);
});

test("optional remarks field requests and short follow-ups go to the requested draft, not fixed help", async () => {
  editStudy(data => {
    data.scenarios[0].title = "Idea 1: Solar panels"; data.scenarios[1].title = "Idea 2: Hybrid heat pump";
    data.scenarios.push({ ...newScenario("extra"), title: "S3: Maintenance", measures: "Other option" });
    Object.assign(data, scenarioSelectionPatch(["solar", "pump"]));
    data.scenarios[0].additionalBenefits = "Existing benefit.";
  });
  const explicit = "Additional remarks (optional) kannst du dies ausfüllen?";
  assert.deepEqual(scenarioDecisionDraftFields(explicit), ["decisionRemarks"]);
  assert.deepEqual(scenarioDecisionDraftFields("and remarks?"), ["decisionRemarks"]);
  assert.deepEqual(scenarioDecisionDraftFields("Should I add benefits?"), []);
  assert.equal(asksAboutOptionalDecisionFields("Should I add benefits?"), true);
  assert.equal(asksAboutOptionalDecisionFields(explicit), false);
  assert.equal(asksAboutOptionalDecisionFields("and remarks?"), false);
  assert.equal(asksAboutOptionalDecisionFields("What are possible benefits for solar panels?"), false);
  const earlier = [
    { role: "user", content: "Can you add additional benefits for both ideas please?" },
    { role: "assistant", content: "Feasibility changes saved." },
  ];
  const continuation = [...earlier, ...messages("and remarks?")];
  const confirmed = [...continuation, { role: "assistant", content: "Review Benefits and remarks" }, ...messages("ja füge es bitte mit ein")];
  assert.deepEqual(resolveScenarioDecisionDraft(confirmed), { fields: ["decisionRemarks"], targetRequest: earlier[0].content });
  assert.deepEqual(resolveScenarioDecisionDraft([...earlier, ...messages("?")]).fields, []);
  for (const history of [messages(explicit), messages("Additional remarks (optional) brauche ich noch für beide ideas"), messages("nein keine questions für das homeowner meeting Additional remakrs für beide ideas individuell"), messages("Additional remarks (optional) this field"), continuation, confirmed]) {
    let calls = 0;
    const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
      calls++;
      const body = JSON.parse(init.body);
      assert.equal(body.stream, false);
      const schema = body.format.properties.drafts;
      assert.deepEqual(schema.required, ["scenario-1", "scenario-2"]);
      for (const row of Object.values(schema.properties)) assert.deepEqual(row.required, ["decisionRemarks"]);
      return draftResponse({
        "scenario-1": { decisionRemarks: "Check roof suitability and shared electricity allocation." },
        "scenario-2": { decisionRemarks: "Confirm compatibility before detailed planning." },
      });
    } });
    const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
      messages: history, prepareChanges: true, context: { view: "feasibility-5", mode: "step", detail: "compact" },
    }) }));
    const events = []; for await (const event of jsonLines(result.body)) events.push(event);
    assert.equal(calls, 1, "The model must prepare the requested remarks.");
    assert.match(events.at(-1).changeId, /^study-change-/);
    const preview = await (await GET(new Request("http://localhost/api/chat/changes?id=" + events.at(-1).changeId))).json();
    assert.deepEqual(preview.changes.map(row => row.label), ["Idea 1: Solar panels · Additional remarks", "Idea 2: Hybrid heat pump · Additional remarks"]);
  }
  assert.equal(study().data.scenarios[0].additionalBenefits, "Existing benefit.");
});

test("free conversation, feedback and research follow-ups cannot replay a cached edit request", () => {
  const prior = [{ role: "user", content: "Draft meeting questions" }, { role: "assistant", content: "Review the proposed questions." }];
  for (const content of ["Are you also able to write like in a real conservation?", "That is all stuff i already know", "also that is already known", "I don't like this", "Tell me more", "?", "You always write the same things about my scenarios.", "What additional remarks should I mention?", "Are there any important information, remakrs for my scenarios i should mention in the decision brief"]) {
    assert.equal(allowsChangePlanning(content, false, [...prior, ...messages(content)]), false, content);
  }
  assert.deepEqual(scenarioDecisionDraftFields("nein keine questions für das homeowner meeting Additional remakrs für jedes szenario individuell"), ["decisionRemarks"]);
  assert.deepEqual(decisionDraftFields("Please draft no questions, only additional remarks"), []);
  assert.equal(scenarioDecisionDraftTargets("Additional remarks für jedes szenario", study().data.scenarios, ["solar"]).length, 2);
});

test("cloud draft proposals use the direct hosted model and retain validated review cards", async () => {
  const old = process.env.OLLAMA_API_KEY;
  process.env.OLLAMA_API_KEY = "test-key";
  try {
    let calls = 0;
    const before = study();
    const handlers = createChatHandlers({ retrieve: () => [], remember: async () => { throw Error("No local memory call"); }, fetcher: async (url, init) => {
      assert.ok(url.startsWith("https://ollama.com/"));
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test-key");
      const body = JSON.parse(init.body);
      if (url.endsWith("/api/web_search")) return Response.json({ results: [] });
      calls++;
      assert.equal(body.stream, false);
      assert.equal(body.format, undefined);
      if (calls === 1) return Response.json({ done: true, done_reason: "stop", message: { content: '{"queries":["VvE scenario decision guidance"]}' } });
      assert.match(body.messages[0].content, /Required JSON schema/);
      return draftResponse({ "scenario-1": { decisionRemarks: "Confirm the suitable installation before proceeding." }, "scenario-2": { decisionRemarks: "Check compatibility with the building." } });
    } });
    const res = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
      messages: messages("Additional remarks (optional) kannst du dies ausfüllen?"), prepareChanges: true, webSearch: true,
      context: { view: "feasibility-5", mode: "step", detail: "compact" },
    }) }));
    const events = []; for await (const event of jsonLines(res.body)) events.push(event);
    assert.equal(calls, 2);
    assert.match(events.at(-1).changeId, /^study-change-/);
    assert.match(events.at(-1).model, /Ollama Cloud/);
    assert.deepEqual(study(), before);
  } finally { if (old === undefined) delete process.env.OLLAMA_API_KEY; else process.env.OLLAMA_API_KEY = old; }
});
