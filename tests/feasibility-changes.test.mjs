import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { newScenario } from "../lib/feasibility-model.ts";
import { proposeFeasibilityChanges, useFeasibilityPlanner } from "../lib/feasibility-changes.ts";
import { GET, POST, proposeBuildingChanges } from "../lib/chat-changes.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines, readChatState } from "../lib/chat-model.ts";
import { statedComponentCondition } from "../lib/chat-component-condition.ts";

const directory = mkdtempSync(join(tmpdir(), "vve-study-changes-")); let index = 0;
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite");
  const db = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.address = "Teststraat 1"; data.components[0].name = "Clay roof tiles"; const saved = db.save(data); db.setCompletion(saved.building.revision, true); }
  finally { db.close(); }
});
after(() => rmSync(directory, { recursive: true, force: true }));
const model = { model: "qwen3:14b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const user = content => [{ role: "user", content }];
const signal = () => new AbortController().signal;
function study() { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } }
function seed() { const db = openFeasibilityDatabase(); try { const current = db.read(); const data = current.data; data.reviewed = true; data.scenarios = ["Roof insulation", "Maintenance only"].map((title, i) => ({ ...newScenario("option-" + i), title, measures: "Work on the recorded main roof.", componentIds: ["roof"] })); data.selectedScenarioId = "option-0"; return db.save(current.revision, current.buildingRevision, data); } finally { db.close(); } }
const reply = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });
const options = changes => ({ fetcher: async () => reply(changes) });
const add = title => ({ action: "addScenario", title, measures: "Assess roof insulation alongside the planned roof maintenance; verify the roof build-up first.", componentIds: ["roof"] });
const save = (id, selected, headers) => POST(new Request("http://localhost/api/chat/changes", { method: "POST", headers, body: JSON.stringify({ id, selected }) }));

test("2.1.4 updates the existing scenarios from a multi-option PDF without requiring new scenario imports", async () => {
  seed();
  const roof = "S2 Roof insulation: gross budget EUR 345,122.";
  const baseline = "S0 Maintenance only: gross budget EUR 98,050.";
  const source = [baseline, "S1 Hybrid heating: gross budget EUR 175,200.", roof, "S3 Envelope: gross budget EUR 604,802."].join("\n");
  const messages = [{ role: "user", content: "Use the documented costs for these scenarios.", attachments: [{ name: "Energy scenarios.pdf", text: source, truncated: false }] }];
  const changes = [["option-0", 345122, roof], ["option-1", 98050, baseline]].flatMap(([id, value, quote]) => ["costLow", "costHigh"].map(field => ({ action: "setScenario", id, field, value, evidence: [{ field, source: "attachment-0", quote }] })));
  const before = study();
  const preview = await proposeFeasibilityChanges(model, messages, "feasibility-4", signal(), options(changes));
  assert.equal(preview.changes.length, 4);
  assert.deepEqual(study(), before);
  const saved = await save(preview.id, [0, 1, 2, 3]);
  assert.equal(saved.status, 200);
  const rows = study().data.scenarios;
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => [row.costLow, row.costHigh, row.costBasis]), [[345122, 345122, "Total investment"], [98050, 98050, "Total investment"]]);
});

test("scenario provider failures and timeouts surface an actionable message without repeating the request", async () => {
  const before = study();
  for (const [failure, expected] of [
    [() => new Response("PRIVATE_PROVIDER_ERROR", { status: 500 }), /could not start the scenario preview/],
    [() => { throw new DOMException("PRIVATE_TIMEOUT", "TimeoutError"); }, /two-minute request limit/],
    [() => { throw new TypeError("PRIVATE_CONNECTION"); }, /could not be reached/],
  ]) {
    let calls = 0;
    await assert.rejects(() => proposeFeasibilityChanges(model, user("Suggest renovation scenarios."), "feasibility-2", signal(), { fetcher: async () => { calls++; return failure(); } }), error => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /PRIVATE/);
      return true;
    });
    assert.equal(calls, 1);
    assert.deepEqual(study(), before);
  }
});

test("the figure index guides a corrected citation while unsupported passages still fail validation", async () => {
  seed();
  const source = "Building background. ".repeat(90) + "\nS2 Roof insulation gross budget EUR 175,200.\n";
  const messages = [{ role: "user", content: "Use the documented cost for Roof insulation.", attachments: [{ name: "Costs.pdf", text: source, truncated: false }] }];
  let calls = 0;
  const preview = await proposeFeasibilityChanges(model, messages, "feasibility-4", signal(), { fetcher: async (_, init) => {
    const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
    const valid = task.figurePassages.find(row => row.value === 175200);
    assert.ok(valid?.passages.length);
    const passage = ++calls === 1 ? "p0" : valid.passages[0];
    if (calls > 1) assert.match(task.correction, /Missing support for costLow/);
    return reply([{ action: "setScenario", id: "option-0", field: "costLow", value: 175200, evidence: [{ field: "costLow", passage }] }]);
  } });
  assert.equal(calls, 2);
  assert.match(preview.changes[0].quote, /175,200/);
  assert.equal(study().data.scenarios[0].costLow, null);
});

test("short model aliases update the original saved scenario IDs without changing their identity", async () => {
  seed();
  const originalId = "study-change-12345678-1234-4234-8234-123456789012-0";
  const db = openFeasibilityDatabase();
  try { const current = db.read(); current.data.scenarios[0].id = originalId; current.data.selectedScenarioId = originalId; db.save(current.revision, current.buildingRevision, current.data); } finally { db.close(); }
  const content = "Set the cost for Roof insulation to 90000.";
  const preview = await proposeFeasibilityChanges(model, user(content), "feasibility-4", signal(), { fetcher: async (_, init) => {
    const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
    assert.equal(task.study.scenarios[0].id, "scenario-1");
    assert.equal(task.study.selectedScenarioId, "scenario-1");
    assert.doesNotMatch(JSON.stringify(body.format), /12345678/);
    return reply([{ action: "setScenario", id: "scenario-1", field: "costLow", value: 90000, evidence: [{ field: "costLow", source: "user-0", quote: content }] }]);
  } });
  const saved = await save(preview.id, [0]);
  assert.equal(saved.status, 200);
  assert.equal(study().data.scenarios[0].id, originalId);
  assert.equal(study().data.scenarios[0].costLow, 90000);
  assert.equal(study().data.scenarios[1].costLow, null);
});

test("a costs-only request cannot silently put euro savings into the energy fields", async () => {
  seed();
  const before = study();
  await assert.rejects(() => proposeFeasibilityChanges(model, [{ role: "user", content: "Use the costs from this PDF.", attachments: [{ name: "Costs.pdf", text: "Annual electricity use 17,800 kWh. Annual cost saving EUR 2,582.", truncated: false }] }], "feasibility-4", signal(), { fetcher: async (_, init) => {
    const body = JSON.parse(init.body);
    const item = body.format.properties.changes.items;
    const fields = (item.oneOf ?? item.anyOf ?? [item]).flatMap(row => row.properties.field.enum ?? [row.properties.field.const]);
    assert.ok(fields.includes("costLow"));
    assert.ok(!fields.some(field => ["savingsLow", "savingsHigh", "benefitType"].includes(field)));
    return reply([{ action: "setScenario", id: "option-0", field: "savingsLow", value: 2582, evidence: [{ field: "savingsLow", source: "attachment-0", quote: "Annual electricity use 17,800 kWh. Annual cost saving EUR 2,582." }] }]);
  } }), /unrelated fields/);
  assert.deepEqual(study(), before);
});

test("a failed scenario preview is shown directly instead of generating misleading import instructions", async () => {
  let generation = false;
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    if (JSON.parse(init.body).stream) generation = true;
    return new Response("PRIVATE_PROVIDER_ERROR", { status: 500 });
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: user("Use the scenario costs from the PDF."), prepareChanges: true, context: { view: "feasibility-4", detail: "compact" } }) }));
  const result = []; for await (const event of jsonLines(response.body)) result.push(event);
  const answer = result.filter(event => event.type === "delta").map(event => event.text).join("");
  assert.match(answer, /could not start the scenario preview/);
  assert.match(answer, /No values were changed/);
  assert.doesNotMatch(answer, /PRIVATE|Add these|Save selected changes/);
  assert.equal(result.at(-1).changeId, undefined);
  assert.equal(generation, false);
});

test("scenario previews accept reasoning-prefixed JSON from a thinking model", async () => {
  const preview = await proposeFeasibilityChanges({ ...model, thinking: true, thinkingControl: true }, user("Please draft a roof insulation scenario."), "feasibility-2", signal(), { fetcher: async (_, init) => {
    assert.equal(JSON.parse(init.body).think, false);
    return Response.json({ done: true, done_reason: "stop", message: { content: '<think>Private reasoning</think>' + JSON.stringify({ requested: true, changes: [add("Roof insulation")] }) } });
  } });
  assert.match(preview.id, /^study-change-/);
  assert.equal(study().data.scenarios.length, 0, "preparation never saves without selection");
});

test("scenarios use the actual 1.3 inventory, remain previews and save only selected alternatives", async () => {
  const before = study(); let context;
  const preview = await proposeFeasibilityChanges(model, user("Kannst du selbst Szenarios aus 1.3 erstellen?"), "feasibility-2", signal(), { fetcher: async (_, init) => { const request = JSON.parse(init.body); context = JSON.parse(request.messages[1].content); assert.doesNotMatch(JSON.stringify(request.format), /\"baselineScope\"|\"baselineKwh\"/); assert.equal("baselineScope" in context.study, false); assert.equal("baselineKwh" in context.study, false); return reply([add("Roof insulation"), add("Maintenance baseline")]); } });
  assert.equal(context.components.rows[0].name, "Clay roof tiles");
  assert.equal(context.maintenance.rows[0].year, 2028);
  assert.equal(preview.scope, "feasibility");
  assert.deepEqual(study(), before);
  const loaded = await GET(new Request("http://localhost/api/chat/changes?id=" + preview.id));
  assert.equal((await loaded.json()).changes.length, 2);
  assert.equal((await save(preview.id, [0], { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await save(preview.id, [99])).status, 400);
  const response = await save(preview.id, [1]); assert.equal(response.status, 200);
  const saved = await response.json(); assert.equal(saved.data.scenarios.length, 1);
  assert.equal(saved.data.scenarios[0].title, "Maintenance baseline");
  assert.deepEqual(saved.data.scenarios[0].componentIds, ["roof"]);
  assert.equal(saved.data.scenarios[0].costLow, null);
  assert.equal(saved.data.scenarios[0].technicalStatus, "Not checked");
  assert.match(saved.data.scenarios[0].source, /AI draft/);
  assert.deepEqual(study(), saved); assert.deepEqual(saved.completed, []);
  assert.equal((await save(preview.id, [0])).status, 409);
});

test("technical findings and the decision reason populate their saved fields without completing steps", async () => {
  const before = seed();
  const checks = [
    { action: "setScenario", id: "option-0", field: "technicalStatus", value: "Needs specialist" },
    { action: "setScenario", id: "option-0", field: "technicalFinding", value: "Roof maintenance is recorded; load capacity and moisture have not been verified." },
    { action: "setScenario", id: "option-0", field: "specialistCheck", value: "Inspect the roof build-up, moisture and capacity before design." },
  ];
  const technical = await proposeFeasibilityChanges(model, user("Draft the technical checks for roof insulation."), "feasibility-3", signal(), options(checks));
  assert.equal((await save(technical.id, [0, 1, 2])).status, 200);
  const reason = "Combines the planned roof work with insulation, subject to technical checks and estimates.";
  const proposal = await proposeFeasibilityChanges(model, user("Write a reason for my preferred scenario and put it in the field."), "feasibility-5", signal(), options([{ action: "setStudy", field: "decisionReason", value: reason }]));
  assert.equal(proposal.changes[0].before, "Not recorded");
  assert.equal(study().data.decisionReason, "");
  const response = await save(proposal.id, [0]); assert.equal(response.status, 200);
  const after = study(); assert.equal(after.data.decisionReason, reason);
  assert.equal(after.data.selectedScenarioId, before.data.selectedScenarioId);
  assert.equal(after.data.scenarios[1].technicalFinding, ""); assert.deepEqual(after.completed, []);
});

test("scenario benefits and remarks remain reviewable changes and save only to the chosen scenario", async () => {
  seed();
  const proposal = await proposeFeasibilityChanges(model, user("Add improved comfort as a benefit and coordinate resident access as a remark for the first scenario."), "feasibility-5", signal(), { fetcher: async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.deepEqual(body.format.properties.drafts.required, ["scenario-1"]);
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, drafts: { "scenario-1": { additionalBenefits: "Improved comfort.", decisionRemarks: "Coordinate resident access." } } }) } });
  } });
  assert.equal(study().data.scenarios[0].additionalBenefits, "");
  assert.equal((await save(proposal.id, [0, 1])).status, 200);
  assert.equal(study().data.scenarios[0].additionalBenefits, "Improved comfort.");
  assert.equal(study().data.scenarios[0].decisionRemarks, "Coordinate resident access.");
  assert.equal(study().data.scenarios[1].decisionRemarks, "");
});

test("chat cannot change completed scenario fields before explicit Reopen", async () => {
  const db = openFeasibilityDatabase();
  try { seed(); let s = db.read(); s = db.complete(s.revision, "2.1.1", true); db.complete(s.revision, "2.1.2", true); } finally { db.close(); }
  const changes = [{ action: "setScenario", id: "option-0", field: "title", value: "Roof insulation with moisture check" }];
  const proposal = await proposeFeasibilityChanges(model, user("Rename the first scenario."), "feasibility-2", signal(), options(changes));
  const before = study(), rejected = await save(proposal.id, [0]);
  assert.equal(rejected.status, 400); assert.match((await rejected.json()).error, /Open 2\.1\.2 and choose Reopen this step/);
  assert.deepEqual(study(), before);
  const reopened = openFeasibilityDatabase();
  try { reopened.complete(before.revision, "2.1.2", false); } finally { reopened.close(); }
  assert.equal((await save(proposal.id, [0])).status, 409, "Reopen invalidates an older proposal revision");
  const fresh = await proposeFeasibilityChanges(model, user("Rename the first scenario."), "feasibility-2", signal(), options(changes));
  assert.equal((await save(fresh.id, [0])).status, 200);
  assert.deepEqual(study().completed, ["2.1.1"]);
  assert.equal(study().data.selectedScenarioId, "option-0");
});

test("stale building and study snapshots cannot overwrite newer records", async () => {
  seed();
  const proposal = await proposeFeasibilityChanges(model, user("Write the reason."), "feasibility-5", signal(), options([{ action: "setStudy", field: "decisionReason", value: "Draft reason." }]));
  const db = openFeasibilityDatabase(); try { const state = db.read(); db.save(state.revision, state.buildingRevision, { ...state.data, decisionQuestions: "Keep this newer question." }); } finally { db.close(); }
  assert.equal((await save(proposal.id, [0])).status, 409);
  const next = await proposeFeasibilityChanges(model, user("Write the reason."), "feasibility-5", signal(), options([{ action: "setStudy", field: "decisionReason", value: "Draft reason." }]));
  const building = openAssessmentDatabase(); try { const a = building.read(); building.setCompletion(a.building.revision, false); a.building.homes = 30; building.save(a); } finally { building.close(); }
  assert.equal((await save(next.id, [0])).status, 409);
  assert.equal(study().data.decisionReason, ""); assert.equal(study().data.decisionQuestions, "Keep this newer question.");
});

test("invented links, expert certification, arbitrary fields and unsupported costs are rejected", async () => {
  seed(); const before = study();
  for (const changes of [
    [{ ...add("Heat pump"), componentIds: ["invented-hvac"] }],
    [{ action: "setScenario", id: "option-0", field: "technicalStatus", value: "Feasible" }],
    [{ action: "setScenario", id: "option-0", field: "id", value: "changed-id" }],
    [{ action: "setStudy", field: "reviewed", value: true }],
    [{ action: "setStudy", field: "selectedScenarioId", value: "nonexistent" }],
    [{ action: "setScenario", id: "option-0", field: "costLow", value: 12345 }],
  ]) await assert.rejects(() => proposeFeasibilityChanges(model, user("Draft the technical check based on 1.3."), "feasibility-3", signal(), options(changes)));
  assert.deepEqual(study(), before);
});

test("the actual chat returns a persistent feasibility card and routes building scores correctly", async () => {
  let context;
  const handlers = createChatHandlers({ retrieve: () => [], fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body); assert.equal(body.stream, false);
    context = JSON.parse(body.messages[1].content); return reply([add("Roof insulation")]);
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: user("Kannst du Szenarios erstellen?"), context: { mode: "step", view: "feasibility-2", detail: "compact" }, prepareChanges: true }) }));
  assert.equal(response.status, 200); const events = [];
  for await (const event of jsonLines(response.body)) events.push(event);
  const done = events.find(e => e.type === "done"); assert.match(done.changeId, /^study-change-/);
  assert.match(events.find(e => e.type === "delta").text, /Save selected changes/);
  assert.equal(context.view, "feasibility-2"); assert.equal(study().data.scenarios.length, 0);
  const state = readChatState(JSON.stringify({ active: "step", threads: [{ id: "step", title: "Scenarios", messages: [{ id: "a", role: "assistant", content: "Review", changeId: done.changeId }] }] }));
  assert.equal(state.threads[0].messages[0].changeId, done.changeId);
  assert.equal(useFeasibilityPlanner(user("Give Clay roof tiles a score of 1."), "feasibility-3"), false);
});

test("an explicit technical conclusion and supplied estimates remain editable through the same review flow", async () => {
  seed();
  const proposal = await proposeFeasibilityChanges(model, user("Set Roof insulation technical status to Feasible, as confirmed by our adviser. Record its additional investment as EUR 12,000 to EUR 15,000."), "feasibility-3", signal(), options([
    { action: "setScenario", id: "option-0", field: "technicalStatus", value: "Feasible" },
    { action: "setScenario", id: "option-0", field: "costLow", value: 12000 },
    { action: "setScenario", id: "option-0", field: "costHigh", value: 15000 },
  ]));
  assert.equal((await save(proposal.id, [0, 1, 2])).status, 200);
  assert.equal(study().data.scenarios[0].technicalStatus, "Feasible");
  assert.equal(study().data.scenarios[0].costLow, 12000);
  assert.equal(study().data.scenarios[0].costHigh, 15000);
});

test("an explicit named component score works just like an energy-label edit and asks for repeated-name targets", async () => {
  const record = openAssessmentDatabase();
  try { record.setCompletion(record.read().building.revision, false); } finally { record.close(); }
  const text = 'Also kannst du dem Component "Clay roof tiles" einen core von 1 geben?';
  const preview = await proposeBuildingChanges(model, user(text), [], signal(), { fetcher: async () => { throw Error("No model needed for this explicit value."); } });
  assert.equal(preview.changes[0].after, "1");
  assert.deepEqual(preview.changes[0].rating, { kind: "condition", before: 4, after: 1 });
  assert.equal((await save(preview.id, [0])).status, 200);
  const db = openAssessmentDatabase();
  try {
    const a = db.read(); assert.equal(a.components[0].condition, 1);
    a.components.push({ ...a.components[0], id: "second-roof", location: "Garage" }); db.save(a);
    assert.equal(statedComponentCondition(user(text), a).ambiguous, true);
    const located = statedComponentCondition(user('Give "Clay roof tiles" at Garage a score of 2.'), a);
    assert.equal(located.component.id, "second-roof"); assert.equal(located.value, 2);
    assert.equal(statedComponentCondition(user('What score should Clay roof tiles have?'), a), null);
    assert.equal(statedComponentCondition(user('Do not give Clay roof tiles a score of 1.'), a), null);
    assert.equal(statedComponentCondition(user('How can I give Clay roof tiles a score of 1?'), a), null);
  } finally { db.close(); }
});


test("the technical-check prompt repairs an empty model plan and yields selectable saved-field changes", async () => {
  const before = seed();
  let calls = 0, proseGeneration = false;
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body);
    if (body.stream) { proseGeneration = true; throw Error("No prose fallback expected"); }
    const task = JSON.parse(body.messages[1].content);
    assert.match(task.planningInstruction, /Draft technical checks for the EXISTING scenarios/);
    assert.doesNotMatch(task.planningInstruction, /Create scenario drafts/);
    const schema = JSON.stringify(body.format);
    assert.doesNotMatch(schema, /addScenario|setStudy|costLow/);
    assert.match(schema, /technicalFinding/);
    assert.equal(task.study.scenarios[0].id, "scenario-1");
    if (++calls === 1) return Response.json({ done: true, message: { content: JSON.stringify({ requested: false, changes: [] }) } });
    assert.match(task.correction, /explicit technical draft request/);
    return reply([
      { action: "setScenario", id: "scenario-1", field: "technicalFinding", value: "The roof build-up and moisture risk remain unverified." },
      { action: "setScenario", id: "scenario-1", field: "specialistCheck", value: "Ask a qualified adviser to inspect the roof build-up and moisture risk before design." },
      { action: "setScenario", id: "scenario-2", field: "technicalFinding", value: "Review the recorded maintenance scope and confirm any missing condition information." },
    ]);
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
    messages: user("Prepare preliminary technical findings and specific specialist checks for my recorded renovation scenarios, based on the saved 1.3 data. Keep uncertainties explicit, do not certify feasibility, and prepare field changes for review."),
    prepareChanges: true, context: { view: "feasibility-3", detail: "compact", mode: "step", currentTodo: "Record the technical finding." },
  }) }));
  const events = []; for await (const event of jsonLines(response.body)) events.push(event);
  assert.equal(calls, 2); assert.equal(proseGeneration, false);
  assert.match(events.at(-1).changeId, /^study-change-/);
  assert.deepEqual(study(), before);
  const review = await (await GET(new Request("http://localhost/api/chat/changes?id=" + events.at(-1).changeId))).json();
  assert.equal(review.changes.length, 3);
  assert.equal((await save(review.id, [0])).status, 200);
  assert.match(study().data.scenarios[0].technicalFinding, /remain unverified/);
  assert.equal(study().data.scenarios[0].specialistCheck, "");
  assert.equal(study().data.scenarios[1].technicalFinding, "");
  assert.deepEqual(study().completed, []);
});

test("an explicit technical draft never silently falls back to prose when both plans are empty", async () => {
  const before = seed(); let calls = 0;
  await assert.rejects(() => proposeFeasibilityChanges(model, user("Draft technical checks for my scenarios."), "feasibility-3", signal(), {
    fetcher: async () => { calls++; return Response.json({ done: true, message: { content: JSON.stringify({ requested: false, changes: [] }) } }); },
  }), /explicit technical draft request.*No values were changed/);
  assert.equal(calls, 2); assert.deepEqual(study(), before);
  calls = 0;
  const explanation = await proposeFeasibilityChanges(model, user("What technical uncertainties remain for my scenarios?"), "feasibility-3", signal(), {
    fetcher: async () => { calls++; return Response.json({ done: true, message: { content: JSON.stringify({ requested: false, changes: [] }) } }); },
  });
  assert.equal(explanation, null); assert.equal(calls, 1);
});

test("technical drafts preserve recorded conclusions and cannot add scenarios or alter estimates", async () => {
  seed();
  const db = openFeasibilityDatabase();
  try { const current = db.read(); current.data.scenarios[0].technicalStatus = "Feasible"; db.save(current.revision, current.buildingRevision, current.data); } finally { db.close(); }
  const before = study();
  for (const changes of [
    [add("Unrequested scenario")],
    [{ action: "setScenario", id: "option-0", field: "costLow", value: 8000 }],
    [
      { action: "setScenario", id: "option-0", field: "technicalStatus", value: "Needs specialist" },
      { action: "setScenario", id: "option-0", field: "technicalFinding", value: "Unverified draft." },
    ],
  ]) await assert.rejects(() => proposeFeasibilityChanges(model, user("Draft technical checks from 1.3."), "feasibility-3", signal(), options(changes)));
  assert.deepEqual(study(), before);
});
