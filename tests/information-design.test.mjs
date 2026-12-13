import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { scenarioNeedsCheck, scenarioView } from "../lib/scenario-view.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const scenario = (id, cost, patch = {}) => ({ ...newScenario(id), title: id, costLow: cost, costHigh: cost, ...patch });

test("comparison filters and sorting preserve all original values and place unknown costs last", () => {
  const rows = [scenario("Unknown", null), scenario("Zero", 0), scenario("More", 30000), scenario("Less", 10000)];
  const before = structuredClone(rows);
  assert.deepEqual(scenarioView(rows, "all", "investment").map(row => row.id), ["Zero", "Less", "More", "Unknown"]);
  assert.deepEqual(scenarioView(rows, "all", "name").map(row => row.id), ["Less", "More", "Unknown", "Zero"]);
  assert.equal(scenarioView(rows, "feasible", "recorded").length, 0);
  assert.equal(scenarioView(rows, "all", "recorded").length, 4);
  assert.deepEqual(rows, before);
});

test("open checks include incomplete estimates and explicitly requested specialist work", () => {
  const ready = scenario("Ready", 10000, { technicalStatus: "Feasible", savingsLow: 1000, savingsHigh: 2000 });
  assert.equal(scenarioNeedsCheck(ready), false);
  assert.equal(scenarioNeedsCheck({ ...ready, savingsHigh: null }), true);
  assert.equal(scenarioNeedsCheck({ ...ready, specialistCheck: "Check roof load" }), true);
  assert.deepEqual(scenarioView([ready, { ...ready, id: "missing", savingsLow: null }], "checks", "recorded").map(row => row.id), ["missing"]);
});

test("short comparisons retain source access and explicit unknowns without silently deducting maintenance", async () => {
  const modules = uiModules();
  try {
    const { ScenarioComparison } = await modules.load("app/scenario-comparison.tsx");
    const data = { ...emptyFeasibility(), scenarios: [scenario("Roof insulation", 20000, { source: "Energy plan, page 4" }), scenario("Heating", null)] };
    const before = structuredClone(data);
    const quick = renderToStaticMarkup(h(ScenarioComparison, { data, building: emptyAssessment(), detailed: false }));
    assert.match(quick, /scope="row">Investment estimate/);
    assert.match(quick, /scope="col">Roof insulation/);
    assert.match(quick, /Energy plan, page 4/); assert.match(quick, /View source reference/);
    assert.match(quick, /Not estimated/); assert.match(quick, /Source not recorded/);
    assert.doesNotMatch(quick, /scope="row">Measures and scope/);
    const full = renderToStaticMarkup(h(ScenarioComparison, { data, building: emptyAssessment(), detailed: true }));
    assert.match(full, /scope="row">Measures and scope/);
    assert.match(full, /Linked planned maintenance/);
    assert.deepEqual(data, before);
  } finally { modules.close(); }
});

test("mixed investment bases disable cost ranking and preserve both labels", async () => {
  const modules = uiModules();
  try {
    const { ScenarioComparison } = await modules.load("app/scenario-comparison.tsx");
    const data = { ...emptyFeasibility(), scenarios: [scenario("Total", 30000, { costBasis: "Total investment" }), scenario("Extra", 10000)] };
    const html = renderToStaticMarkup(h(ScenarioComparison, { data, building: null, detailed: false }));
    assert.match(html, /value="investment" disabled=""/);
    assert.match(html, /Investment figures use different cost bases/);
    assert.match(html, /Total investment/); assert.match(html, /Additional investment/);
  } finally { modules.close(); }
});

test("dashboard has a specific next action in an empty project and respects detail preferences", async () => {
  const record = emptyAssessment(); record.building.name = "VvE Parkhof";
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,assessmentComplete:false,dirty:false});` });
  try {
    const { Dashboard } = await modules.load("app/project-dashboard.tsx");
    for (const detail of ["compact", "detailed"]) {
      const html = renderToStaticMarkup(h(Dashboard, { state: { detail, delivery: "manual", completed: [] } }));
      assert.match(html, /Renovation project/); assert.match(html, /VvE Parkhof/);
      assert.match(html, /Add Address, City in Building/);
      assert.doesNotMatch(html, /Add Name/);
      assert.match(html, /href="#assessment">Continue this task/);
      assert.equal(html.includes('class="project-background" open=""'), detail === "detailed");
      assert.doesNotMatch(html, /solar|Solar/);
    }
  } finally { modules.close(); }
});

test("turning suggestions off hides example questions while retaining the main chat composer", async () => {
  const modules = uiModules();
  try {
    const { VveChat } = await modules.load("app/chat.tsx");
    for (const showSuggestions of [true, false]) {
      const html = renderToStaticMarkup(h(VveChat, { hidden: false, showSuggestions }));
      assert.equal(html.includes('aria-label="Example questions"'), showSuggestions);
      assert.match(html, /id="chat-input"/); assert.match(html, /Attach files/);
    }
  } finally { modules.close(); }
});
