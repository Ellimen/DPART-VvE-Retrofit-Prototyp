import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openFeasibilityTaskTarget } from "../lib/feasibility-navigation.ts";
import { taskTarget } from "../lib/task-target.ts";
import { emptyFeasibility, newScenario, feasibilityTaskStatus } from "../lib/feasibility-model.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const previous = ["2.1.1", "2.1.2", "2.1.3"];
const state = { completed: previous, dirty: false, assessmentComplete: true };
function costStudy() {
  const row = { ...newScenario("solar"), title: "Solar panels", measures: "Install solar panels on the shared roof.",
    technicalStatus: "Needs specialist", technicalFinding: "Verify roof capacity.", specialistCheck: "Ask a structural engineer.",
    costLow: 14000, costHigh: 20000, savingsLow: 6100, savingsHigh: 6100, benefitType: "Energy generation",
    estimateProvenance: [{ field: "costLow", value: 14000, source: "Renovation ideas.pdf", quote: "Additional investment: EUR 14,000–20,000.",
      origin: "document", acceptedInStep: "2.1.2", costBasis: "Additional investment" }] };
  return { ...emptyFeasibility(), reviewed: true, scenarios: [row] };
}

test("the empty-scenario to-do activates Add scenario once rather than only focusing it", () => {
  const target = taskTarget("feasibility-2", null, emptyFeasibility());
  assert.equal(target.label, "Add a renovation scenario");
  let adds = 0, disabled = false, focusOnly = 0;
  const button = {
    matches: selector => { assert.equal(selector, ":disabled"); return disabled; },
    click: () => { adds++; }, focus: () => { focusOnly++; },
  };
  const page = { getElementById: id => { assert.equal(id, "scenario-add"); return button; } };
  const navigation = { selectScenario() { assert.fail("The live Add handler selects its new scenario."); }, selectDecision() { assert.fail("This is not a decision action."); } };
  const schedule = () => assert.fail("The live Add handler owns scrolling and focus for the new fields.");
  openFeasibilityTaskTarget(target, navigation, page, schedule);
  assert.equal(adds, 1); assert.equal(focusOnly, 0);
  disabled = true;
  openFeasibilityTaskTarget(target, navigation, page, schedule);
  assert.equal(adds, 1, "disabled, completed and full scenario lists cannot be edited through the shortcut");
  openFeasibilityTaskTarget(target, navigation, { getElementById: () => null }, schedule);
  assert.equal(adds, 1);
});

test("field shortcuts still select the right scenario and reveal its field after the panel changes", () => {
  const data = costStudy();
  data.scenarios.push({ ...newScenario("heat"), title: "Heat pump", measures: "Renew heating", technicalStatus: "Needs specialist", technicalFinding: "" });
  const target = taskTarget("feasibility-3", null, data);
  assert.equal(target.scenarioId, "heat");
  const calls = [], frames = [], detail = { tagName: "DETAILS", open: false, parentElement: null };
  const input = { focus: options => { assert.equal(detail.open, true); calls.push(["focus", options]); } };
  const field = { dataset: { field: "Technical finding" }, parentElement: detail, querySelector: () => input, scrollIntoView: options => calls.push(["scroll", options]) };
  let root = null;
  const page = { querySelector: selector => { assert.equal(selector, "#scenario-panel"); return root; } };
  openFeasibilityTaskTarget(target, { selectScenario: id => calls.push(["select", id]), selectDecision: () => assert.fail() }, page, callback => frames.push(callback));
  assert.deepEqual(calls, [["select", "heat"]]);
  root = { querySelectorAll: () => [field] };
  frames.shift()();
  assert.equal(detail.open, true);
  assert.deepEqual(calls, [["select", "heat"], ["focus", { preventScroll: true }], ["scroll", { block: "center" }]]);
});

test("ready cost guidance explains carried-forward figures and asks for review before completion", () => {
  const data = costStudy();
  const text = feasibilityTaskStatus(data, "2.1.4", undefined, state);
  assert.match(text, /accepted in Mr VvE in an earlier step and carried forward/);
  assert.match(text, /Review the investment basis, cost and energy estimates, sources and assumptions for each scenario/);
  assert.match(text, /Correct and save anything that needs changing, then choose Complete 2.1.4/);
  assert.doesNotMatch(text, /Everything needed is saved|No to-dos open/);
  const target = taskTarget("feasibility-4", null, data);
  assert.equal(target.scenarioId, "solar"); assert.equal(target.field, "Investment basis");
  assert.match(target.label, /Review Solar panels/);
  assert.equal(feasibilityTaskStatus(data, "2.1.4", undefined, { ...state, completed: [...previous, "2.1.4"] }), "No to-dos open for this step.");
});

test("cost guidance does not attribute edited or current-step figures to an earlier step and keeps missing-data gates", () => {
  const data = costStudy(), row = data.scenarios[0];
  row.estimateProvenance[0].acceptedInStep = "2.1.4";
  assert.doesNotMatch(feasibilityTaskStatus(data, "2.1.4", undefined, state), /earlier step/);
  row.estimateProvenance[0].acceptedInStep = "2.1.2"; row.costLow = 15000;
  assert.doesNotMatch(feasibilityTaskStatus(data, "2.1.4", undefined, state), /earlier step/);
  row.costLow = 14000; row.costBasis = "Total investment";
  assert.doesNotMatch(feasibilityTaskStatus(data, "2.1.4", undefined, state), /earlier step/);
  row.costBasis = "Additional investment";
  assert.match(feasibilityTaskStatus(data, "2.1.4", undefined, { ...state, dirty: true }), /^Save feasibility data/);
  assert.match(feasibilityTaskStatus(data, "2.1.4", undefined, { ...state, assessmentComplete: false }), /complete 1.3/);
  row.costHigh = null;
  assert.match(feasibilityTaskStatus(data, "2.1.4", undefined, state), /Add estimate ranges or explain/);
  assert.equal(taskTarget("feasibility-4", null, data).field, "Assumptions or why an estimate is unknown");
});

test("the ready cost-step panel shows review guidance, and only explicit completion changes it to Step completed", async () => {
  const data = costStudy(), building = newAssessment();
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "const data=" + JSON.stringify(building) + ";export const useAssessment=()=>({record:data,draft:data,assessmentComplete:true,dirty:false,loading:false});",
    [resolve("app/feasibility-state.tsx")]: "const data=" + JSON.stringify(data) + ";let completed=" + JSON.stringify(previous) + ";export const finish=()=>{completed.push('2.1.4')};export const useFeasibility=()=>({draft:data,record:{revision:1},completed,dirty:false,loading:false});",
  });
  try {
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx");
    const study = await modules.load("app/feasibility-state.tsx");
    const render = completed => renderToStaticMarkup(h(TaskAssistant, { view: "feasibility-4", paused: false, state: { detail: "compact", completed, delivery: "manual" }, onTodo() {} }));
    const ready = render(previous);
    assert.match(ready, /Current to-do/); assert.match(ready, /earlier step and carried forward/);
    assert.match(ready, /Review Solar panels → Cost and energy estimates/);
    assert.match(ready, /data-complete="false"/); assert.doesNotMatch(ready, /Step completed/);
    study.finish();
    const done = render([...previous, "2.1.4"]);
    assert.match(done, /data-complete="true"/); assert.match(done, /Step completed/);
    assert.doesNotMatch(done, /Review Solar panels → Cost and energy estimates/);
  } finally { modules.close(); }
});
