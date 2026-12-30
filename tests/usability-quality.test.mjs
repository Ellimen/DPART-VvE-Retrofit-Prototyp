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
import { emptyFeasibility, newScenario, scenarioSelectionPatch, feasibilityMissing, feasibilityTaskStatus } from "../lib/feasibility-model.ts";
import { isObviousPlaceholder, feasibilityTextIssues } from "../lib/text-quality.ts";
import { asksAboutOptionalDecisionFields, optionalDecisionHelp } from "../lib/optional-decision-help.ts";
import { taskTarget } from "../lib/task-target.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines } from "../lib/chat-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const folder = mkdtempSync(join(tmpdir(), "vve-quality-")); let index = 0;
const steps = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(folder, ++index + ".sqlite");
  const db = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.address = "Teststraat 1"; const saved = db.save(data); db.setCompletion(saved.building.revision, true); } finally { db.close(); }
});
after(() => rmSync(folder, { recursive: true, force: true }));
function data() {
  return { ...emptyFeasibility(), reviewed: true, scenarios: [
    { ...newScenario("roof"), title: "Solar panels", measures: "Install solar panels on the shared roof.", technicalStatus: "Needs specialist", technicalFinding: "Verify roof capacity before design.", specialistCheck: "Ask a structural engineer to inspect the roof.", estimateNote: "A quote and energy calculation are pending." },
  ], ...scenarioSelectionPatch(["roof"]), decisionReason: "Develop solar panels further, subject to the roof check." };
}
function saveStudy(next) { const db = openFeasibilityDatabase(); try { const current = db.read(); return db.save(current.revision, current.buildingRevision, next); } finally { db.close(); } }

test("clear placeholders are distinguished from meaningful short descriptions and explicit uncertainty", () => {
  for (const value of ["sdf", " ASDF ", "xxx", "placeholder", "test123", "Lorem ipsum dolor sit amet"]) assert.equal(isObviousPlaceholder(value), true, value);
  for (const value of ["", "PV", "Roof", "No additional benefit identified.", "Unknown; ask the installer.", "A quote is still needed.", "Test solar performance", "None", "N/A"]) assert.equal(isObviousPlaceholder(value), false, value);
  const study = data(); study.decisionReason = "sdf"; study.decisionQuestions = "asdf";
  const issues = feasibilityTextIssues(study, "2.1.5");
  assert.deepEqual(issues.map(issue => issue.label), ["Reason for the proposed choice", "Questions for the owners meeting"]);
  assert.match(issues[1].message, /optional field blank/);
  assert.match(feasibilityMissing(study, "2.1.5")[0], /Replace the placeholder/);
  assert.equal(taskTarget("feasibility-5", null, study).field, "Reason for the proposed choice");
});

test("completion rejects placeholders while optional empty fields remain valid", () => {
  const study = data(), saved = saveStudy(study), db = openFeasibilityDatabase();
  try {
    let record = saved;
    for (const step of steps.slice(0, 4)) record = db.complete(record.revision, step, true);
    record.data.decisionReason = "sdf"; record.data.decisionQuestions = "asdf";
    record = db.save(record.revision, record.buildingRevision, record.data);
    assert.throws(() => db.complete(record.revision, "2.1.5", true), /placeholder.*Reason for the proposed choice/);
    assert.deepEqual(db.read().completed, steps.slice(0, 4));
    record.data.decisionReason = study.decisionReason; record.data.decisionQuestions = "";
    record = db.save(record.revision, record.buildingRevision, record.data);
    assert.deepEqual(feasibilityMissing(record.data, "2.1.5"), []);
    assert.deepEqual(db.complete(record.revision, "2.1.5", true).completed, steps);
  } finally { db.close(); }
});

test("ready guidance invites optional review with a direct route and does not invent a completion requirement", () => {
  const study = data();
  const status = feasibilityTaskStatus(study, "2.1.5", undefined, { completed: steps.slice(0, 4), dirty: false, assessmentComplete: true });
  assert.match(status, /review Benefits and remarks/); assert.match(status, /optional meeting questions/); assert.match(status, /leave these fields blank/);
  assert.equal(taskTarget("feasibility-5", null, study).decision, "remarks");
  study.scenarios[0].additionalBenefits = "sdf";
  const target = taskTarget("feasibility-5", null, study);
  assert.equal(target.id, "decision-notes-roof"); assert.equal(target.decision, "remarks"); assert.equal(target.field, "Additional benefits (optional)");
  for (const [view, field, value] of [["feasibility-2", "measures", "sdf"], ["feasibility-3", "technicalFinding", "asdf"], ["feasibility-4", "estimateNote", "xxx"]]) {
    const next = data(); next.scenarios[0][field] = value;
    assert.ok(feasibilityTextIssues(next).some(issue => issue.field));
    assert.match(taskTarget(view, null, next).label, /Review/);
  }
});

test("decision guidance and review buttons follow only the optional fields still blank in the live draft", async () => {
  const building = newAssessment(), completed = steps.slice(0, 4);
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "const data=" + JSON.stringify(building) + ";export const useAssessment=()=>({record:data,draft:data,assessmentComplete:true,dirty:false,loading:false});",
    [resolve("app/feasibility-state.tsx")]: "let draft,dirty=false;export const update=(value,edited)=>{draft=value;dirty=edited};export const useFeasibility=()=>({draft,record:{revision:1},completed:" + JSON.stringify(completed) + ",dirty,loading:false});",
  });
  try {
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx");
    const store = await modules.load("app/feasibility-state.tsx");
    for (const remarksMissing of [false, true]) for (const questionsMissing of [false, true]) {
      const study = data();
      study.scenarios.push({ ...study.scenarios[0], id: "facade", title: "Facade insulation", measures: "Insulate the shared facade." });
      for (const row of study.scenarios) {
        row.additionalBenefits = "Potential improvement in shared building performance.";
        row.decisionRemarks = "Specialist verification is needed before detailed planning.";
      }
      if (remarksMissing) study.scenarios[1].decisionRemarks = " ";
      study.decisionQuestions = questionsMissing ? " " : "Which option should we investigate further?";
      const status = feasibilityTaskStatus(study, "2.1.5", undefined, { completed, dirty: false, assessmentComplete: true });
      assert.equal(status.includes("Benefits and remarks"), remarksMissing);
      assert.equal(status.includes("optional meeting questions"), questionsMissing);
      for (const dirty of [false, true]) {
        store.update(study, dirty);
        const html = renderToStaticMarkup(h(TaskAssistant, { view: "feasibility-5", state: { completed, delivery: "manual", detail: "compact" }, paused: false, onTodo() {} }));
        assert.equal(html.includes("Review optional benefits and remarks"), remarksMissing);
        assert.equal((html.match(/Review optional meeting questions/g) ?? []).length, Number(questionsMissing));
        if (dirty) assert.match(html, /Save feasibility data/);
        else {
          assert.equal(html.includes("Benefits and remarks"), remarksMissing);
          assert.equal(html.includes("optional meeting questions"), questionsMissing);
        }
        if (!remarksMissing && !questionsMissing) assert.match(html, /Review the decision brief/);
        assert.match(html, /Current to-do/);
        assert.doesNotMatch(html, /Step completed/);
      }
    }
  } finally { modules.close(); }
});

test("optional-field questions go to the conversational model with actual placeholder warnings", async () => {
  const study = data(); study.decisionReason = "sdf"; study.decisionQuestions = "sdf"; saveStudy(study);
  const question = "Everything needed is saved. Choose Complete 2.1.5. -> Sollte ich nicht noch Benefit beschreiben?";
  assert.equal(asksAboutOptionalDecisionFields(question), true);
  assert.equal(asksAboutOptionalDecisionFields("Please draft additional benefits for the solar scenario."), false);
  assert.equal(asksAboutOptionalDecisionFields("Can you draft benefits?"), false);
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body); assert.equal(body.stream, true); assert.match(body.messages[0].content, /Reason for the proposed choice/); assert.match(body.messages[0].content, /placeholder/);
    return new Response(JSON.stringify({ message: { content: "Replace the placeholder in Reason for the proposed choice. Review **Benefits and remarks**; add useful information or leave them blank if irrelevant." }, done: true, done_reason: "stop" }) + "\n");
  } });
  const result = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: question }], context: { mode: "step", view: "feasibility-5", detail: "compact" }, prepareChanges: true }) }));
  assert.equal(result.status, 200);
  const events = []; for await (const event of jsonLines(result.body)) events.push(event);
  const answer = events.filter(event => event.type === "delta").map(event => event.text).join("");
  assert.match(answer, /Replace the placeholder in Reason for the proposed choice/);
  assert.match(answer, /Review \*\*Benefits and remarks\*\*/); assert.match(answer, /leave them blank/);
  assert.doesNotMatch(answer, /Do not add benefits|no further input|decisionReason|decisionQuestions|additionalBenefits/);
  assert.equal(events.at(-1).changeId, undefined);
  assert.match(optionalDecisionHelp(emptyFeasibility()), /Define the scenarios in 2\.1\.2 first/);
});

test("assistant prose uses visible field names while source links and explicit code stay intact", async () => {
  const modules = uiModules();
  try {
    const { ChatMarkdown, UserMessage } = await modules.load("app/chat-markdown.tsx");
    const tick = String.fromCharCode(96);
    const text = "**additionalBenefits** and " + tick + "decisionReason" + tick + " plus technicalFinding. [decisionQuestions](https://example.test/decisionQuestions)\n\n" + tick.repeat(3) + "json\n{\"decisionReason\": \"for debugging\"}\n" + tick.repeat(3);
    const html = renderToStaticMarkup(h(ChatMarkdown, { text }));
    assert.match(html, /Additional benefits/); assert.match(html, /Reason for the proposed choice/); assert.match(html, /Technical finding/);
    assert.match(html, />Questions for the owners meeting<\/a>/);
    assert.match(html, /href="https:\/\/example.test\/decisionQuestions"/);
    assert.match(html, /<pre><code>[\s\S]*decisionReason/);
    const user = renderToStaticMarkup(h(UserMessage, { text: "decisionReason" })); assert.match(user, /decisionReason/);
  } finally { modules.close(); }
});

test("completed decision actions share a spaced group, and project cards expose one settings gear each", async () => {
  const modules = uiModules();
  try {
    const { TaskAssistantCard } = await modules.load("app/task-assistant.tsx");
    const html = renderToStaticMarkup(h(TaskAssistantCard, { todo: "", busy: false, error: "", disabled: false, complete: true, stepId: "2.1.5", onRefresh() {}, next: { href: "#workflow", label: "Return to the workflow" } }));
    const group = html.match(/<div class="task-guidance-actions">([\s\S]*?)<\/div>/)[1];
    assert.match(group, /Download decision brief/); assert.match(group, /Return to the workflow/);
    const optional = renderToStaticMarkup(h(TaskAssistantCard, { todo: "Review optional information", busy: false, error: "", disabled: false, onRefresh() {}, reviewQuestions: true, target: { label: "Review optional benefits and remarks", decision: "remarks" }, onOpen() {} }));
    assert.match(optional, /Review optional benefits and remarks/); assert.match(optional, /Review optional meeting questions/);
    const { ProjectList } = await modules.load("app/projects.tsx");
    const entries = ["Parkhof", "Acaciastraat"].map((name, i) => ({ id: "p" + i, name, buildingName: name, city: "", homes: 17, componentCount: 7, energyLabel: "", completed: [], assessmentComplete: false }));
    const cards = renderToStaticMarkup(h(ProjectList, { active: entries[0], directory: { entries }, loading: false })).split("</article>")[0];
    assert.match(cards, /aria-label="Project settings for Parkhof"/);
    assert.doesNotMatch(cards, /aria-label="Rename |aria-label="Delete |Project settings<\/button>/);
  } finally { modules.close(); }
});
