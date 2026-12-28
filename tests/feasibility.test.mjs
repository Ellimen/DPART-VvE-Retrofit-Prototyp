import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { emptyFeasibility, newScenario, feasibilityDataSchema, feasibilityMissing, feasibilityContext } from "../lib/feasibility-model.ts";
import { decisionBriefText } from "../lib/feasibility-brief.ts";
import { GET, PUT, POST } from "../app/api/feasibility/route.ts";
import { workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { createTaskGuidance } from "../lib/task-guidance.ts";
import { withComponentCategory } from "../lib/assessment-groups.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-feasibility-")); let index = 0;
const stepIds = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite");
  const db = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.name = "Actual VvE"; data.building.address = "Teststraat 1"; const saved = db.save(data); db.setCompletion(saved.building.revision, true); } finally { db.close(); }
});
after(() => rmSync(directory, { recursive: true, force: true }));
function readyData() {
  return { ...emptyFeasibility(), reviewed: true,
    scenarios: ["Roof insulation", "Roof and wall insulation"].map((title, i) => ({ ...newScenario("option-" + i), title, measures: "Insulate the shared elements in scope.", componentIds: ["roof"], technicalStatus: "Needs specialist", technicalFinding: "Screened against the recorded roof condition.", specialistCheck: "Check moisture and roof build-up.", costLow: 20000 * (i + 1), costHigh: 30000 * (i + 1), savingsLow: 18000 * (i + 1), savingsHigh: 25000 * (i + 1) })),
    selectedScenarioId: "option-1", decisionReason: "Larger expected energy benefit, with the technical checks kept open." };
}
function saveData(db, data) { const state = db.read(); return db.save(state.revision, state.buildingRevision, data); }
function finish(db) { let state = db.read(); for (const step of stepIds) state = db.complete(state.revision, step, true); return state; }
const request = (method, body, headers = {}) => new Request("http://localhost/api/feasibility", { method, headers, body: JSON.stringify(body) });

test("the five steps persist real project inputs, ordered completion and an actual decision brief across reopen", () => {
  let db = openFeasibilityDatabase();
  assert.deepEqual(db.read().data, emptyFeasibility());
  const saved = saveData(db, readyData());
  assert.throws(() => db.complete(saved.revision, "2.1.3", true), /earlier/);
  const completed = finish(db); assert.deepEqual(completed.completed, stepIds); db.close();
  db = openFeasibilityDatabase();
  try { assert.deepEqual(db.read(), completed); } finally { db.close(); }
  const building = openAssessmentDatabase();
  try {
    const brief = decisionBriefText(building.read(), completed.data);
    assert.match(brief, /Actual VvE/); assert.match(brief, /Roof and wall insulation/);
    assert.ok(brief.includes("| Extra cost above planned maintenance | 40,000–60,000 EUR |")); assert.match(brief, /does not record an owners.*vote/); assert.match(brief, /Check moisture/);
    assert.equal(building.read().building.floorAreaM2, null);
  } finally { building.close(); }
});

test("2.1.2 accepts one named scenario with scope but still rejects empty or incomplete scenarios", () => {
  const db = openFeasibilityDatabase();
  try {
    const data = { ...emptyFeasibility(), reviewed: true };
    let saved = saveData(db, data);
    saved = db.complete(saved.revision, "2.1.1", true);
    assert.throws(() => db.complete(saved.revision, "2.1.2", true), /at least one scenario/);
    data.scenarios = [{ ...newScenario("only-scenario"), title: "Roof insulation" }];
    saved = saveData(db, data);
    assert.throws(() => db.complete(saved.revision, "2.1.2", true), /name and scope/);
    data.scenarios[0].measures = "Insulate the shared roof while maintaining its covering.";
    saved = saveData(db, data);
    saved = db.complete(saved.revision, "2.1.2", true);
    assert.deepEqual(saved.completed, ["2.1.1", "2.1.2"]);
    assert.equal(db.read().data.scenarios.length, 1);
  } finally { db.close(); }
});

test("removed baseline inputs do not block completion and legacy stored values survive normal saves", () => {
  let db = openFeasibilityDatabase();
  const data = readyData();
  assert.equal(data.baselineScope, ""); assert.equal(data.baselineKwh, null);
  assert.deepEqual(feasibilityMissing(data, "2.1.4"), []);
  saveData(db, data); assert.deepEqual(finish(db).completed, stepIds);
  let current = db.read();
  current.data.baselineScope = "Legacy shared heating"; current.data.baselineKwh = 240000;
  current = saveData(db, current.data);
  assert.deepEqual(current.completed, stepIds, "retired fields no longer reopen completed steps");
  db.close(); db = openFeasibilityDatabase();
  try {
    current = db.read(); current = db.complete(current.revision, "2.1.4", false); current.data.scenarios[0].costLow = 19000;
    current = saveData(db, current.data);
    assert.equal(current.data.baselineScope, "Legacy shared heating"); assert.equal(current.data.baselineKwh, 240000);
    const building = openAssessmentDatabase();
    try { assert.doesNotMatch(decisionBriefText(building.read(), current.data), /Energy scope:|Annual baseline:/); }
    finally { building.close(); }
  } finally { db.close(); }
});

test("sources are optional, unknown estimates are explained and a technically rejected scenario cannot be selected", () => {
  const data = readyData();
  data.scenarios[0].costLow = data.scenarios[0].costHigh = data.scenarios[0].savingsLow = data.scenarios[0].savingsHigh = null;
  data.scenarios[0].estimateNote = "Awaiting an indicative quote and energy assessment.";
  assert.deepEqual(feasibilityMissing(data, "2.1.4"), []);
  data.scenarios[1].technicalStatus = "Not feasible";
  assert.match(feasibilityMissing(data, "2.1.5")[0], /Remove scenarios marked Not feasible/);
  data.selectedScenarioId = "option-0";
  assert.deepEqual(feasibilityMissing(data, "2.1.5"), []);
  data.scenarios[0].specialistCheck = "";
  assert.match(feasibilityMissing(data, "2.1.3")[0], /specialist check/);
});

test("completed edits are rejected until explicit reopen, preserving later data", () => {
  const db = openFeasibilityDatabase();
  try {
    saveData(db, readyData()); finish(db);
    let data = db.read().data; data.scenarios[0].technicalFinding = "Updated technical finding.";
    assert.throws(() => saveData(db, data), /Open 2\.1\.3 and choose Reopen this step/);
    assert.deepEqual(db.read().completed, stepIds);
    db.complete(db.read().revision, "2.1.3", false);
    let result = saveData(db, data); assert.deepEqual(result.completed, ["2.1.1", "2.1.2"]);
    assert.equal(result.data.selectedScenarioId, "option-1"); assert.equal(result.data.scenarios[1].costHigh, 60000);
    finish(db); data = db.read().data; data.scenarios[0].costHigh = 35000;
    assert.throws(() => saveData(db, data), /Open 2\.1\.4 and choose Reopen this step/);
    db.complete(db.read().revision, "2.1.4", false);
    result = saveData(db, data); assert.deepEqual(result.completed, stepIds.slice(0, 3));
    finish(db); data = db.read().data; data.decisionReason = "Updated reason.";
    assert.throws(() => saveData(db, data), /Open 2\.1\.5 and choose Reopen this step/);
    db.complete(db.read().revision, "2.1.5", false);
    result = saveData(db, data); assert.deepEqual(result.completed, stepIds.slice(0, 4));
    assert.throws(() => db.save(result.revision - 1, result.buildingRevision, data), /another tab/);
    result = db.complete(result.revision, "2.1.2", false); assert.deepEqual(result.completed, ["2.1.1"]);
  } finally { db.close(); }
});

test("a changed 1.3 record requires a new review without deleting feasibility data", () => {
  const db = openFeasibilityDatabase();
  try {
    saveData(db, readyData()); finish(db); const old = db.read();
    const building = openAssessmentDatabase();
    try { const data = building.read(); building.setCompletion(data.building.revision, false); data.building.homes = 30; const saved = building.save(data); building.setCompletion(saved.building.revision, true); } finally { building.close(); }
    let current = db.read(); assert.deepEqual(current.completed, []); assert.equal(current.data.reviewed, false); assert.equal(current.data.scenarios.length, 2);
    assert.throws(() => db.save(old.revision, old.buildingRevision, old.data), /building record changed/);
    assert.throws(() => db.complete(current.revision, "2.1.1", true), /select the checkbox below the summary/);
    current.data.reviewed = true; current = saveData(db, current.data);
    assert.deepEqual(db.complete(current.revision, "2.1.1", true).completed, stepIds, "valid completed successors return after the renewed building review");
  } finally { db.close(); }
});

test("invalid ranges, duplicated IDs, removed links and client-injected completion never partially save", async () => {
  const db = openFeasibilityDatabase();
  try {
    const original = saveData(db, readyData());
    for (const change of [data => { data.scenarios[0].costHigh = 1; }, data => { data.scenarios[1].id = data.scenarios[0].id; }, data => { data.scenarios[0].componentIds = ["missing"]; }, data => { data.selectedScenarioId = "missing"; }]) {
      const bad = structuredClone(original.data); change(bad);
      assert.throws(() => db.save(original.revision, original.buildingRevision, bad)); assert.deepEqual(db.read(), original);
    }
    assert.equal((await PUT(request("PUT", { revision: original.revision, buildingRevision: original.buildingRevision, data: original.data, completed: stepIds }))).status, 400);
    assert.equal((await PUT(request("PUT", { revision: original.revision, buildingRevision: original.buildingRevision, data: original.data }, { "sec-fetch-site": "cross-site" }))).status, 403);
  } finally { db.close(); }
});

test("API saves, completion and live chat retrieval share the same study", async () => {
  const original = await GET().json();
  let response = await PUT(request("PUT", { revision: original.revision, buildingRevision: original.buildingRevision, data: readyData() }));
  assert.equal(response.status, 200); let saved = await response.json();
  response = await POST(request("POST", { revision: saved.revision, step: "2.1.1", complete: true })); assert.equal(response.status, 200); saved = await response.json();
  assert.deepEqual(saved.completed, ["2.1.1"]);
  const source = workspaceKnowledge("preferred scenario", "compact").find(row => row.id === "feasibility");
  assert.ok(source); const context = JSON.parse(source.text); assert.equal(context.scenarioCount, 2); assert.equal(context.selectedScenarioId, "option-1");
  const guidance = createTaskGuidance({ fetcher: async () => { throw Error("No invented model task for recorded feasibility state"); } });
  for (const [view, expected] of [["feasibility-1", "No to-dos open"], ["feasibility-2", "Complete 2.1.2"]]) {
    const result = await guidance(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view, detail: "compact", completed: [], dirty: false }) }));
    assert.match((await result.json()).todo, new RegExp(expected));
  }
});

test("chat context keeps absolute energy benefits and omits retired baseline fields", () => {
  const data = readyData(); data.baselineScope = "Legacy heating scope"; data.baselineKwh = 240000;
  const before = structuredClone(data), context = feasibilityContext(data);
  assert.deepEqual(data, before); assert.equal(context.scenarios.find(row => row.id === "option-0").savingsLow, 18000);
  assert.equal("baselineScope" in context, false); assert.equal("baselineKwh" in context, false);
  data.scenarios[0].benefitType = "Energy generation";
  assert.equal(feasibilityContext(data).scenarios.find(row => row.id === "option-0").benefitType, "Energy generation");
  data.scenarios = Array.from({ length: 20 }, (_, i) => ({ ...data.scenarios[0], id: "long-" + i, measures: "x".repeat(4000), technicalFinding: "y".repeat(4000), source: "z".repeat(4000) }));
  const bounded = feasibilityContext(data); assert.equal(bounded.scenarioCount, 20); assert.ok(JSON.stringify(bounded).length <= 3000); assert.ok(feasibilityDataSchema.safeParse(readyData()).success);
});

test("all five real editor pages expose saved-data actions and preserve collapsed details in both views", async () => {
  const db = openFeasibilityDatabase(); let record;
  try { record = saveData(db, readyData()); } finally { db.close(); }
  const building = openAssessmentDatabase(); let assessment;
  try { assessment = building.read(); } finally { building.close(); }
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(assessment)},dirty:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `const record=${JSON.stringify(record)}; export const useFeasibility=()=>({record,draft:record.data,completed:[],dirty:false,saving:false,loading:false,error:"",message:"",setDraft(){},save(){},complete(){},discard(){},reload(){}});`,
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    for (const detail of ["compact", "detailed"]) for (let index = 1; index <= 5; index++) {
      const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-" + index, state: { detail, completed: [], delivery: "auto" } }));
      assert.match(html, /Save feasibility data/); assert.match(html, new RegExp("Complete 2.1." + index));
      assert.doesNotMatch(html, /Fictional example|VvE Den Hof|original fictional/);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
      if (index >= 2) assert.match(html, /Roof insulation/);
      if (index === 4) {
        assert.doesNotMatch(html, /Energy baseline and scope|Annual baseline|Use this yearly baseline|Share of baseline/);
        assert.match(html, /Recorded energy use from 1\.3/); assert.match(html, /Annual energy benefit/);
      }
      if (index === 5) assert.match(html, /Download decision brief/);
    }
  } finally { modules.close(); }
});

test("a single category editor cannot pair foundations with a heating-type selection", async () => {
  const building = newAssessment(); building.components[0].kind = "Heating";
  const mapped = withComponentCategory(building.components[0], "structure"); assert.equal(mapped.kind, "Other"); assert.equal(mapped.group, "structure");
  const path = resolve("app/assessment.tsx"); const source = readFileSync(path, "utf8").replace('useState<Tab>("Building")', 'useState<Tab>("Components")');
  const modules = uiModules({ [path]: source, [resolve("app/assessment-state.tsx")]: `const data=${JSON.stringify(building)};export const useAssessment=()=>({record:data,draft:data,loading:false,saving:false,dirty:false,error:"",setDraft(){},save(){},discard(){},completeAssessment(){},reload(){}});` });
  try {
    const { BuildingAssessment } = await modules.load("app/assessment.tsx");
    const html = renderToStaticMarkup(h(BuildingAssessment, { detail: "detailed" }));
    assert.match(html, />Category</); assert.doesNotMatch(html, /Component type|<option[^>]*>Heating/);
    assert.match(html, /Condition score \(1–6\)/); assert.doesNotMatch(html, /NEN 2767/);
  } finally { modules.close(); }
});

test("API rejects changes to a completed review and accepts them after Reopen", async () => {
  const db = openFeasibilityDatabase();
  let original;
  try {
    original = saveData(db, readyData());
    original = db.complete(original.revision, "2.1.1", true);
  } finally { db.close(); }
  const data = { ...original.data, reviewNotes: "A new review note." };
  let response = await PUT(request("PUT", { revision: original.revision, buildingRevision: original.buildingRevision, data }));
  assert.equal(response.status, 400); assert.match((await response.json()).error, /Open 2\.1\.1 and choose Reopen this step/);
  assert.deepEqual(await GET().json(), original, "a rejected edit changes neither data nor completion");
  response = await POST(request("POST", { revision: original.revision, step: "2.1.1", complete: false }));
  assert.equal(response.status, 200);
  const reopened = await response.json();
  response = await PUT(request("PUT", { revision: reopened.revision, buildingRevision: reopened.buildingRevision, data }));
  assert.equal(response.status, 200); assert.equal((await response.json()).data.reviewNotes, data.reviewNotes);
});

test("reclosing a reopened task restores only previously completed valid successors, including after reload", () => {
  let db = openFeasibilityDatabase();
  saveData(db, readyData()); finish(db);
  let current = db.complete(db.read().revision, "2.1.2", false);
  assert.deepEqual(current.completed, ["2.1.1"]);
  db.close(); db = openFeasibilityDatabase();
  try {
    current = db.read();
    assert.deepEqual(db.complete(current.revision, "2.1.2", true).completed, stepIds);
  } finally { db.close(); }
});

test("adding a scenario keeps newly required downstream work open until its fields are filled", () => {
  const db = openFeasibilityDatabase();
  try {
    saveData(db, readyData()); finish(db);
    let current = db.complete(db.read().revision, "2.1.2", false);
    current.data.scenarios.push({ ...newScenario("new"), title: "Heating", measures: "Replace shared heating." });
    current = saveData(db, current.data);
    current = db.complete(current.revision, "2.1.2", true);
    assert.deepEqual(current.completed, stepIds.slice(0,2));
    current.data.scenarios.at(-1).technicalStatus = "Needs specialist";
    current.data.scenarios.at(-1).technicalFinding = "Equipment space needs checking.";
    current.data.scenarios.at(-1).specialistCheck = "Check equipment room and connections.";
    current = saveData(db, current.data);
    current = db.complete(current.revision, "2.1.3", true);
    assert.deepEqual(current.completed, stepIds.slice(0,3));
    current.data.scenarios.at(-1).estimateNote = "Awaiting an equipment quote.";
    current = saveData(db, current.data);
    current = db.complete(current.revision, "2.1.4", true);
    assert.deepEqual(current.completed, stepIds, "the previously finished decision can return once comparison requirements pass");
  } finally { db.close(); }
});

test("reclosing does not complete successors that were never completed by the user", () => {
  const db = openFeasibilityDatabase();
  try {
    let current = saveData(db, readyData());
    current = db.complete(current.revision,"2.1.1",true);
    current = db.complete(current.revision,"2.1.2",true);
    current = db.complete(current.revision,"2.1.2",false);
    current = db.complete(current.revision,"2.1.2",true);
    assert.deepEqual(current.completed, stepIds.slice(0,2));
  } finally { db.close(); }
});

test("range errors identify both the scenario and high field without saving invalid amounts", async () => {
  const db = openFeasibilityDatabase();
  try {
    const current = saveData(db, readyData()), data = structuredClone(current.data);
    data.scenarios[1].costHigh = 1;
    data.scenarios[0].savingsHigh = 1;
    const response = await PUT(request("PUT",{ revision:current.revision, buildingRevision:current.buildingRevision,data }));
    assert.equal(response.status,400);
    const result = await response.json();
    assert.ok(result.fieldErrors.some(issue => issue.scenarioId === "option-1" && issue.field === "costHigh" && issue.label.includes("Roof and wall insulation") && issue.message.includes("high investment")));
    assert.ok(result.fieldErrors.some(issue => issue.scenarioId === "option-0" && issue.field === "savingsHigh"));
    assert.deepEqual(db.read(),current);
  } finally { db.close(); }
});

test("saved feasibility gaps receive an AI explanation with the actual scenario and required action", async () => {
  const db = openFeasibilityDatabase();
  try { const data = readyData(); data.scenarios[1].technicalFinding = ""; saveData(db,data); } finally { db.close(); }
  let context;
  const post = createTaskGuidance({ fetcher:async(url,init) => {
    if(url.endsWith("/api/show")) return Response.json({details:{format:"gguf"},capabilities:["completion","thinking"],model_info:{"qwen.context_length":40960}});
    context = JSON.parse(JSON.parse(init.body).messages[1].content);
    return Response.json({done:true,done_reason:"stop",message:{content:JSON.stringify({todo:"Explain the recorded roof condition and flag the missing wall construction details before confirming suitability."})}});
  }});
  const response = await post(new Request("http://localhost/api/guidance",{method:"POST",body:JSON.stringify({view:"feasibility-3",detail:"compact",completed:[],dirty:false})}));
  assert.equal(response.status,200);
  assert.match((await response.json()).todo,/wall construction/);
  assert.match(context.requiredNextAction,/Roof and wall insulation/);
  assert.ok(context.study.scenarios.some(row=>row.title === "Roof and wall insulation"));
  assert.equal(context.scenarioNotice,undefined);
});

test("the first scenario guidance offers document import without a model call or changing saved data", async () => {
  const { scenarioStartTodo } = await import("../lib/scenario-documents.ts");
  const db = openFeasibilityDatabase(); const before = db.read(); db.close();
  const post = createTaskGuidance({ fetcher: async () => { throw Error("The document/manual choice must be visible before AI generation"); } });
  const response = await post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "feasibility-2", detail: "compact", completed: ["2.1.1"], dirty: false }) }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).todo, scenarioStartTodo);
  const reopened = openFeasibilityDatabase();
  try { assert.deepEqual(reopened.read(), before); } finally { reopened.close(); }
});

test("scenario upload is in Current to-do before manual creation, with no second upload banner", async () => {
  const { scenarioStartTodo } = await import("../lib/scenario-documents.ts");
  const record = newAssessment(), data = { ...emptyFeasibility(), reviewed: true };
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "const record=" + JSON.stringify(record) + ";export const useAssessment=()=>({record,draft:record,dirty:false,loading:false,assessmentComplete:true});",
    [resolve("app/feasibility-state.tsx")]: "const data=" + JSON.stringify(data) + ";export const useFeasibility=()=>({record:{data,revision:1},draft:data,completed:['2.1.1'],dirty:false,loading:false,saving:false,setDraft(){},save(){},discard(){},complete(){}});",
  });
  try {
    const { TaskAssistant, TaskAssistantCard } = await modules.load("app/task-assistant.tsx");
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const state = { completed: ["2.1.1"], delivery: "manual", detail: "compact" };
    const assistant = h(TaskAssistant, { view: "feasibility-2", state, paused: false, onTodo() {} });
    const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-2", state, assistant }));
    const todo = html.match(/<div class="task-assistant-todo"[\s\S]*?<div class="step-chat-slot">/)[0];
    assert.ok(todo.includes(scenarioStartTodo));
    assert.ok(todo.indexOf("Upload scenario document") < todo.indexOf("Create a scenario myself"));
    assert.equal((todo.match(/Upload scenario document/g) ?? []).length, 1);
    assert.match(todo, /How document import works/);
    assert.match(todo, /carried forward to the cost comparison in 2.1.4/);
    assert.doesNotMatch(html, /class="scenario-document"/);
    const completed = renderToStaticMarkup(h(TaskAssistantCard, { todo: scenarioStartTodo, documentUpload: { view: "feasibility-2", initial: true }, complete: true, stepId: "2.1.2", busy: false, error: "", disabled: false, onRefresh() {} }));
    assert.doesNotMatch(completed, /Upload scenario document|Create a scenario myself|How document import works/);
    for (const [view, title] of [["feasibility-3", "Upload technical document"], ["feasibility-4", "Upload cost or energy document"]]) {
      const otherAssistant = h(TaskAssistant, { view, state, paused: false, onTodo() {} });
      const other = renderToStaticMarkup(h(Feasibility, { view, state, assistant: otherAssistant }));
      assert.doesNotMatch(other, /class="scenario-document"/);
      assert.ok(other.includes(title));
    }
  } finally { modules.close(); }
});

test("the top upload action targets the current step chat and the manual alternative remains independent", async () => {
  const { taskTarget } = await import("../lib/task-target.ts");
  const { scenarioStartTodo, openScenarioDocumentUpload } = await import("../lib/scenario-documents.ts");
  const modules = uiModules(), previousWindow = globalThis.window, events = []; let manual = 0;
  globalThis.window = { dispatchEvent: event => { events.push(event); return true; } };
  try {
    const { TaskAssistantCard } = await modules.load("app/task-assistant.tsx");
    const element = TaskAssistantCard({ todo: scenarioStartTodo, documentUpload: { view: "feasibility-2", initial: true }, target: taskTarget("feasibility-2", null, emptyFeasibility()), onOpen: () => manual++, busy: false, error: "", disabled: false, onRefresh() {} });
    const buttons = [];
    function walk(node) { if (Array.isArray(node)) return node.forEach(walk); if (!node?.props) return; if (node.type === "button") buttons.push(node); walk(node.props.children); }
    walk(element);
    const upload = buttons.find(button => Array.isArray(button.props.children) && button.props.children.at(-1) === "Upload scenario document");
    assert.ok(upload); upload.props.onClick();
    assert.equal(events.length, 1); assert.equal(events[0].type, "vve:attach-step-files"); assert.equal(events[0].detail.view, "feasibility-2");
    assert.equal(manual, 0);
    buttons.find(button => button.props.children === "Create a scenario myself").props.onClick();
    assert.equal(manual, 1); assert.equal(events.length, 1);
    openScenarioDocumentUpload("assessment"); assert.equal(events.length, 1, "unrelated views cannot trigger the scenario picker");
  } finally { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; modules.close(); }
});

test("technical and comparison guidance immediately offer their document routes without a model call", async () => {
  const { scenarioDocumentStartTodo } = await import("../lib/scenario-documents.ts");
  for (const [view, step] of [["feasibility-3", "2.1.3"], ["feasibility-4", "2.1.4"]]) {
    const db = openFeasibilityDatabase(); let before;
    try {
      const current = db.read();
      const row = { ...newScenario("roof"), title: "Roof insulation", measures: "Insulate the shared roof." };
      if (step === "2.1.4") Object.assign(row, { technicalStatus: "Needs specialist", technicalFinding: "The roof build-up requires verification.", specialistCheck: "Check moisture and load capacity." });
      before = db.save(current.revision, current.buildingRevision, { ...emptyFeasibility(), reviewed: true, scenarios: [row] });
    } finally { db.close(); }
    const post = createTaskGuidance({ fetcher: async () => { throw Error("The document/manual choice must be immediate"); } });
    const response = await post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view, detail: "compact", completed: ["2.1.1", "2.1.2"], dirty: false }) }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).todo, scenarioDocumentStartTodo(step, before.data));
    const reopened = openFeasibilityDatabase();
    try { assert.deepEqual(reopened.read(), before); } finally { reopened.close(); }
  }
});

test("technical and cost uploads are top actions with working step-specific manual alternatives", async () => {
  const { taskTarget } = await import("../lib/task-target.ts");
  const { scenarioDocumentStartTodo, scenarioDocumentHelp } = await import("../lib/scenario-documents.ts");
  const previousWindow = globalThis.window, events = []; let manual = 0;
  globalThis.window = { dispatchEvent: event => { events.push(event); return true; } };
  try {
    for (const [view, step, upload] of [["feasibility-3", "2.1.3", "Upload technical document"], ["feasibility-4", "2.1.4", "Upload cost or energy document"]]) {
      const record = newAssessment(), row = { ...newScenario("roof"), title: "Roof insulation", measures: "Insulate the shared roof." };
      if (step === "2.1.4") Object.assign(row, { technicalStatus: "Needs specialist", technicalFinding: "Check the roof build-up.", specialistCheck: "Confirm the insulation specification." });
      const data = { ...emptyFeasibility(), reviewed: true, scenarios: [row] };
      const completed = step === "2.1.3" ? ["2.1.1", "2.1.2"] : ["2.1.1", "2.1.2", "2.1.3"];
      const modules = uiModules({
        [resolve("app/assessment-state.tsx")]: "const record=" + JSON.stringify(record) + ";export const useAssessment=()=>({record,draft:record,dirty:false,loading:false,assessmentComplete:true});",
        [resolve("app/feasibility-state.tsx")]: "const data=" + JSON.stringify(data) + ",completed=" + JSON.stringify(completed) + ";export const useFeasibility=()=>({record:{data,revision:1},draft:data,completed,dirty:false,loading:false,saving:false,setDraft(){},save(){},discard(){},complete(){}});",
      });
      try {
        const { TaskAssistant, TaskAssistantCard } = await modules.load("app/task-assistant.tsx"), { Feasibility } = await modules.load("app/feasibility.tsx");
        const state = { completed, delivery: "manual", detail: "compact" };
        const html = renderToStaticMarkup(h(Feasibility, { view, state, assistant: h(TaskAssistant, { view, state, paused: false, onTodo() {} }) }));
        const todo = html.match(/<div class="task-assistant-todo"[\s\S]*?<div class="step-chat-slot">/)[0], help = scenarioDocumentHelp(view);
        assert.ok(todo.includes(scenarioDocumentStartTodo(step, data)));
        assert.ok(todo.indexOf(upload) < todo.indexOf(help.manual));
        assert.match(todo, /How document import works/);
        assert.doesNotMatch(html, /class="scenario-document"/);
        const element = TaskAssistantCard({ todo: scenarioDocumentStartTodo(step, data), documentUpload: { view, initial: true }, target: taskTarget(view, record, data), onOpen: () => manual++, busy: false, error: "", disabled: false, onRefresh() {} });
        const buttons = [];
        function walk(node) { if (Array.isArray(node)) return node.forEach(walk); if (!node?.props) return; if (node.type === "button") buttons.push(node); walk(node.props.children); }
        walk(element);
        buttons.find(button => Array.isArray(button.props.children) && button.props.children.at(-1) === upload).props.onClick();
        assert.equal(events.at(-1).type, "vve:attach-step-files");
        assert.equal(events.at(-1).detail.view, view);
        buttons.find(button => button.props.children === help.manual).props.onClick();
        const finished = renderToStaticMarkup(h(TaskAssistantCard, { todo: "", documentUpload: { view, initial: true }, complete: true, stepId: step, busy: false, error: "", disabled: false, onRefresh() {} }));
        assert.ok(!finished.includes(upload));
        assert.ok(!finished.includes(help.manual));
      } finally { modules.close(); }
    }
    assert.equal(events.length, 2);
    assert.equal(manual, 2);
  } finally { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; }
});

test("document entry choices do not replace guidance for imported or partially recorded technical and cost values", async () => {
  const { scenarioDocumentStartTodo } = await import("../lib/scenario-documents.ts");
  const { feasibilityTaskStatus } = await import("../lib/feasibility-model.ts");
  const data = readyData(), before = JSON.stringify(data);
  assert.equal(scenarioDocumentStartTodo("2.1.3", data), null);
  assert.equal(scenarioDocumentStartTodo("2.1.4", data), null);
  const review = feasibilityTaskStatus(data, "2.1.4", undefined, { completed: ["2.1.1", "2.1.2", "2.1.3"], dirty: false, assessmentComplete: true });
  assert.match(review, /Review the investment basis, cost and energy estimates/);
  assert.doesNotMatch(review, /Do you already have/);
  const blank = { ...emptyFeasibility(), scenarios: [{ ...newScenario("blank"), title: "Roof", measures: "Roof insulation" }] };
  blank.scenarios[0].costLow = 0;
  assert.equal(scenarioDocumentStartTodo("2.1.4", blank), null, "an explicit zero is a recorded value");
  blank.scenarios[0].costLow = null; blank.scenarios[0].estimateNote = "The cost is unknown until quotes are received.";
  assert.equal(scenarioDocumentStartTodo("2.1.4", blank), null, "recorded uncertainty is useful input");
  blank.scenarios[0].specialistCheck = "Confirm the roof structure.";
  assert.equal(scenarioDocumentStartTodo("2.1.3", blank), null, "keep already imported technical checks visible");
  blank.scenarios[0].technicalStatus = "Not feasible";
  assert.equal(scenarioDocumentStartTodo("2.1.4", blank), null, "do not ask for estimates of excluded scenarios");
  assert.equal(scenarioDocumentStartTodo("2.1.3", emptyFeasibility()), null, "scenarios must exist first");
  assert.equal(JSON.stringify(data), before);
});

test("decision guidance cannot replace the missing reason with the review checkbox from 2.1.1", async () => {
  const data = readyData();
  data.selectedScenarioId = "option-0";
  data.selectedScenarioIds = ["option-0", "option-1"];
  data.decisionReason = "";
  const db = openFeasibilityDatabase();
  let before;
  try {
    before = saveData(db, data);
    for (const step of stepIds.slice(0, 4)) before = db.complete(before.revision, step, true);
  } finally { db.close(); }
  let calls = 0;
  const post = createTaskGuidance({ fetcher: async url => {
    calls++;
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ todo: "Review the scenario decision brief and confirm the recommended option for the owners' vote by checking the 'I have reviewed the building information' checkbox." }) } });
  } });
  const result = await post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "feasibility-5", detail: "compact", completed: before.completed, dirty: false }) }));
  assert.equal(result.status, 200);
  const { todo } = await result.json();
  assert.match(todo, /Reason for the proposed choice/);
  assert.match(todo, /draft the reason/i);
  assert.doesNotMatch(todo, /checkbox|I have reviewed|2\.1\.1/);
  assert.equal(calls, 0, "fixed decision instructions must not be rewritten by the model");
  const reopened = openFeasibilityDatabase();
  try { assert.deepEqual(reopened.read(), before); } finally { reopened.close(); }
});

test("decision to-do uses real selection, reason, optional fields and completion state", async () => {
  const { feasibilityTaskStatus } = await import("../lib/feasibility-model.ts");
  const { taskTarget } = await import("../lib/task-target.ts");
  const state = { completed: stepIds.slice(0, 4), dirty: false, assessmentComplete: true };
  const data = readyData();
  data.selectedScenarioIds = [];
  data.selectedScenarioId = "";
  data.decisionReason = "";
  const todo = () => feasibilityTaskStatus(data, "2.1.5", undefined, state);
  assert.match(todo(), /Scenarios to develop further/);
  assert.equal(taskTarget("feasibility-5", null, data).field, "Scenarios to develop further");
  data.selectedScenarioIds = ["option-0", "option-1"];
  assert.match(todo(), /Reason for the proposed choice/);
  assert.equal(taskTarget("feasibility-5", null, data).field, "Reason for the proposed choice");
  data.decisionReason = "sdf";
  assert.match(todo(), /Replace the placeholder in Reason for the proposed choice/);
  data.decisionReason = "Both options deserve further investigation; their benefits and uncertainties differ.";
  assert.match(todo(), /review Benefits and remarks and the optional meeting questions/);
  state.dirty = true;
  assert.match(todo(), /Save feasibility data/);
  state.dirty = false;
  state.completed.push("2.1.5");
  assert.equal(todo(), "No to-dos open for this step.");
});

test("decision missing-reason guidance is settled immediately, while Mr VvE drafting is still available", async () => {
  const record = newAssessment(), data = { ...readyData(), decisionReason: "", selectedScenarioIds: ["option-0", "option-1"] };
  const completed = stepIds.slice(0, 4);
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "const record=" + JSON.stringify(record) + ";export const useAssessment=()=>({record,draft:record,dirty:false,loading:false,assessmentComplete:true});",
    [resolve("app/feasibility-state.tsx")]: "const data=" + JSON.stringify(data) + ";export const useFeasibility=()=>({record:{data,revision:1},draft:data,completed:" + JSON.stringify(completed) + ",dirty:false,loading:false,saving:false,setDraft(){},save(){},discard(){},complete(){}});",
  });
  try {
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx");
    const html = renderToStaticMarkup(h(TaskAssistant, { view: "feasibility-5", state: { completed, delivery: "auto", detail: "compact" }, paused: false, onTodo() {}, onAsk() {} }));
    assert.match(html, /Reason for the proposed choice/);
    assert.match(html, /Open the scenario choice and reason/);
    assert.match(html, />Draft the reason</);
    assert.doesNotMatch(html, /Refresh next to-do|Preparing your next instruction|I have reviewed the building information/);
  } finally { modules.close(); }
});

test("review confirmation stays in 2.1.1 and the same instruction is rejected during technical checks", async () => {
  const db = openFeasibilityDatabase();
  let before;
  try {
    const data = readyData();
    data.reviewed = false;
    data.scenarios[1].technicalFinding = "";
    before = saveData(db, data);
  } finally { db.close(); }
  const prompts = [];
  const post = createTaskGuidance({ fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    prompts.push(JSON.parse(init.body).messages[0].content);
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ todo: "Select I have reviewed the building information and choose Complete 2.1.1." }) } });
  } });
  const ask = view => post(new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view, detail: "compact", completed: [], dirty: false }) }));
  const review = await ask("feasibility-1");
  assert.equal(review.status, 200);
  assert.match((await review.json()).todo, /I have reviewed the building information/);
  assert.equal(prompts.length, 0);
  const technical = await ask("feasibility-3");
  assert.equal(technical.status, 200);
  assert.match((await technical.json()).todo, /Record the technical status and finding for Roof and wall insulation/);
  assert.equal(prompts.length, 1, "technical scenarios still support contextual AI guidance");
  assert.doesNotMatch(prompts[0], /I have reviewed the building information|Complete 2\.1\.1|Complete 1\.3|If mjopAvailability/);
  const reopened = openFeasibilityDatabase();
  try { assert.deepEqual(reopened.read(), before); } finally { reopened.close(); }
});
