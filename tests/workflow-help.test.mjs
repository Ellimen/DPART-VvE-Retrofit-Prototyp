import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { emptyAssessment, newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { emptyFeasibility, newScenario, scenarioSelectionPatch } from "../lib/feasibility-model.ts";
import { stepPrompts, stepPrompt, isReadOnlyStepQuestion } from "../lib/step-prompts.ts";
import { proposeFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { proposeBuildingChanges } from "../lib/chat-changes.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines } from "../lib/chat-model.ts";
import { inProject } from "../lib/project-db.ts";
import * as projects from "../app/api/projects/route.ts";

const folder = mkdtempSync(join(tmpdir(), "vve-workflow-help-"));
let index = 0;
const steps = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
const state = { assessmentComplete: false, completed: [] };
const nextQuestion = stepPrompts("workflow", state)[0].prompt;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(folder, ++index + ".sqlite"); });
after(() => rmSync(folder, { recursive: true, force: true }));

function snapshot() {
  const db = openFeasibilityDatabase();
  try { return { ...db.overview(), study: db.read() }; } finally { db.close(); }
}
function blankBuilding() {
  const db = openAssessmentDatabase();
  try { db.save(emptyAssessment()); } finally { db.close(); }
}
function completeBuilding() {
  const db = openAssessmentDatabase();
  try {
    const data = newAssessment(); data.building.address = "Teststraat 1";
    const saved = db.save(data); db.setCompletion(saved.building.revision, true);
  } finally { db.close(); }
}
function prepareStudy() {
  const db = openFeasibilityDatabase();
  try {
    const record = db.read();
    return db.save(record.revision, record.buildingRevision, { ...emptyFeasibility(), reviewed: true,
      scenarios: [{ ...newScenario("solar"), title: "Solar panels", measures: "Install solar panels on the shared roof.",
        technicalStatus: "Needs specialist", technicalFinding: "Verify roof capacity before design.",
        specialistCheck: "Ask a structural engineer to inspect the roof.", estimateNote: "A quote and energy calculation are pending." }],
      ...scenarioSelectionPatch(["solar"]), decisionReason: "Develop solar panels further, subject to the roof check.",
    });
  } finally { db.close(); }
}
const noModel = { fetcher: async () => { throw Error("Navigation must not call Ollama or the change planner."); },
  retrieve: () => { throw Error("Navigation does not need document retrieval."); } };
const request = (content = nextQuestion, extra = {}, project = "") => new Request("http://localhost/api/chat" + (project ? "?project=" + project : ""), {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
    messages: [{ role: "assistant", content: "The next task is 2.1.5." }, { role: "user", content }],
    context: { view: "workflow", detail: "compact", mode: "step", currentTodo: "Complete 2.1.5." },
    prepareChanges: true, ...extra,
  }),
});
async function result(response) {
  assert.equal(response.status, 200);
  const items = [];
  for await (const item of jsonLines(response.body)) items.push(item);
  assert.deepEqual(items.map(item => item.type), ["delta", "done"]);
  assert.equal(items[1].changeId, undefined);
  return items[0].text;
}

test("the exact overview prompt from a new project explains 1.3 without a technical draft prerequisite", async () => {
  blankBuilding();
  const before = snapshot(), handlers = createChatHandlers(noModel);
  const text = await result(await handlers.POST(request()));
  assert.match(text, /Your next step: 1.3 Assess the building/);
  assert.match(text, /Name, Address, City/);
  assert.match(text, /\[Open 1.3 Assess the building\]\(#assessment\)/);
  assert.doesNotMatch(text, /Define and save at least one scenario|before requesting technical checks|Your next step: 2\.1/);
  assert.deepEqual(snapshot(), before, "navigation must not edit data, progress or store an AI change proposal");
});

test("curated explanation actions never enter either change planner, while drafting actions remain explicit", async () => {
  const prompts = ["workflow", "assessment", "feasibility", ...steps.map((_, i) => "feasibility-" + (i + 1))]
    .flatMap(view => [false, true].flatMap(hasPreferredScenario => stepPrompts(view, { ...state, hasPreferredScenario })));
  const drafts = new Set();
  for (const prompt of prompts) {
    assert.deepEqual(stepPrompt(prompt.prompt), prompt);
    assert.equal(isReadOnlyStepQuestion(prompt.prompt), !prompt.prepareChanges, prompt.label);
    if (prompt.prepareChanges) { drafts.add(prompt.label); continue; }
    const messages = [{ role: "user", content: prompt.prompt }];
    const model = { model: "qwen3:30b", baseUrl: "http://127.0.0.1:11434", thinking: false };
    const signal = new AbortController().signal;
    assert.equal(await proposeFeasibilityChanges(model, messages, "workflow", signal, noModel), null);
    assert.equal(await proposeBuildingChanges(model, messages, [], signal, noModel), null);
  }
  assert.deepEqual([...drafts].sort(), ["Draft meeting questions", "Draft technical checks", "Draft the reason", "Suggest renovation scenarios"]);
  assert.equal(isReadOnlyStepQuestion("Draft technical checks for the solar panels."), false);
  assert.equal(isReadOnlyStepQuestion("Set the building name to Parkhof."), false);
});

test("next-step answers follow each saved completion, ignore stale chat context and distinguish saved from completed", async () => {
  completeBuilding(); prepareStudy();
  const handlers = createChatHandlers(noModel);
  const summary = await result(await handlers.POST(request(stepPrompts("workflow", state)[1].prompt)));
  assert.match(summary, /Recorded open checks and questions/);
  assert.match(summary, /Ask a structural engineer to inspect the roof/);
  assert.match(summary, /Your next step: 2\.1\.1/);
  for (let count = 0; count <= steps.length; count++) {
    const text = await result(await handlers.POST(request()));
    if (count < steps.length) {
      assert.match(text, new RegExp("Your next step: " + steps[count].replaceAll(".", "\\.")));
    } else {
      assert.match(text, /Next: prepare the owners' scenario vote/);
      assert.match(text, /No owners' vote or approval of renovation work is recorded/);
    }
    if (count < steps.length) {
      const db = openFeasibilityDatabase();
      try { db.complete(db.read().revision, steps[count], true); } finally { db.close(); }
    }
  }
  const building = openAssessmentDatabase();
  try { building.setCompletion(building.read().building.revision, false); } finally { building.close(); }
  assert.match(await result(await handlers.POST(request())), /Your next step: 1.3 Assess the building/);
});

test("progress, process overview and unsaved edits are explained without marking work complete", async () => {
  blankBuilding();
  const handlers = createChatHandlers(noModel);
  const summary = await result(await handlers.POST(request(stepPrompts("workflow", state)[1].prompt)));
  assert.match(summary, /1.3 Assess the building\*\* — Not completed/);
  assert.equal((summary.match(/— Not completed/g) ?? []).length, 6);
  assert.match(summary, /Your next step: 1.3/);
  const overview = await result(await handlers.POST(request(stepPrompts("feasibility", state)[0].prompt)));
  for (const step of steps) assert.ok(overview.includes(step));
  assert.match(overview, /Complete 1.3 Assess the building first/);
  const unsaved = await result(await handlers.POST(request(nextQuestion, { context: { view: "workflow", detail: "compact", unsaved: true } })));
  assert.match(unsaved, /uses your saved progress.*Save or discard your unsaved edits/s);
  assert.match(unsaved, /Your next step: 1.3/);
});

test("a read-only prompt still receives a model answer when building details need analysis, without a change-planning call", async () => {
  blankBuilding();
  let calls = 0;
  const handlers = createChatHandlers({
    remember: async () => {},
    retrieve: () => [],
    fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen3.context_length": 40960 } });
      calls++;
      const body = JSON.parse(init.body);
      assert.equal(body.stream, true); assert.equal(body.format, undefined);
      return new Response(JSON.stringify({ message: { role: "assistant", content: "No building details are recorded yet." }, done: true }) + "\n");
    },
  });
  const text = await result(await handlers.POST(request(stepPrompts("assessment", state)[1].prompt, { context: { view: "assessment", detail: "compact" } })));
  assert.match(text, /No building details/); assert.equal(calls, 1, "there is only an answer generation, no JSON edit plan");
});

test("saved navigation is isolated between a completed project and a newly created project", async () => {
  completeBuilding(); prepareStudy();
  const db = openFeasibilityDatabase();
  try { for (const step of steps) db.complete(db.read().revision, step, true); } finally { db.close(); }
  const created = await projects.POST(new Request("http://localhost/api/projects", { method: "POST", body: JSON.stringify({ name: "Testrun 1" }) }));
  assert.equal(created.status, 201);
  const project = await created.json();
  const handler = inProject(createChatHandlers(noModel).POST);
  const fresh = await result(await handler(request(nextQuestion, {}, project.id)));
  assert.match(fresh, /Your next step: 1.3/);
  const original = await result(await handler(request()));
  assert.match(original, /Next: prepare the owners' scenario vote/);
  assert.match(await result(await handler(request(nextQuestion, {}, project.id))), /Your next step: 1.3/);
});
