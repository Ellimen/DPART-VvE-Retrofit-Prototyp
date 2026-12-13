import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { maintenanceCostTotals, scenarioMaintenanceCosts } from "../lib/scenario-maintenance.ts";
import { uiModules } from "./helpers/render-ui.mjs";

function fixture() {
  const building = newAssessment();
  building.components = building.components.slice(0, 2);
  const work = (id, componentId, year, cost) => ({ id, componentId, year, cost, action: id, cycleYears: null, source: "SOURCE-PROOF" });
  building.maintenance = [work("Roof replacement", "roof", 2028, 50000), work("Roof inspection", "roof", 2026, 1000), work("Unknown roof estimate", "roof", 2030, null), { ...work("Past roof plan", "roof", 2025, 9999), cycleYears: 5 }, work("Undated roof work", "roof", null, 7000), work("Wall work", "walls", 2029, 20000), work("Whole-building work", "", 2028, 80000), work("Later roof work", "roof", 2050, 500)];
  return building;
}

test("component references total only explicit linked future work and keep unknowns separate", () => {
  const building = fixture(), before = structuredClone(building);
  const result = scenarioMaintenanceCosts(building, ["roof", "roof", "deleted"], 2026);
  assert.equal(result.knownCost, 51500);
  assert.equal(result.count, 4); assert.equal(result.pricedCount, 3); assert.equal(result.unknownCostCount, 1);
  assert.deepEqual(result.scheduled.map(row => row.year), [2026, 2028, 2030, 2050]);
  assert.deepEqual(result.past.map(row => row.id), ["Past roof plan"]);
  assert.deepEqual(result.undated.map(row => row.id), ["Undated roof work"]);
  assert.deepEqual(result.missingComponentIds, ["deleted"]);
  assert.equal(result.components.length, 1, "duplicate component links cannot double-count costs");
  assert.equal(scenarioMaintenanceCosts(building, ["roof", "walls"], 2026).knownCost, 71500);
  assert.equal(scenarioMaintenanceCosts(building, ["roof"], 2029).knownCost, 500);
  assert.deepEqual(building, before, "references never project repeats, infer completed work or edit the record");
});

test("unknown, absent and explicitly zero costs remain distinct", () => {
  assert.equal(maintenanceCostTotals([]).knownCost, null);
  assert.equal(maintenanceCostTotals([{ cost: null }]).knownCost, null);
  assert.equal(maintenanceCostTotals([{ cost: 0 }]).knownCost, 0);
  const empty = scenarioMaintenanceCosts(fixture(), [], 2026);
  assert.equal(empty.count, 0); assert.equal(empty.knownCost, null); assert.equal(empty.components.length, 0);
});

test("maintenance references show planned years and amounts with folded component details in both views", async () => {
  const modules = uiModules();
  try {
    const { ScenarioMaintenanceCosts, UnassignedMaintenanceCosts } = await modules.load("app/scenario-maintenance-costs.tsx");
    for (const detailed of [false, true]) {
      const html = renderToStaticMarkup(h(ScenarioMaintenanceCosts, { building: fixture(), componentIds: ["roof"], fromYear: 2026, detailed }));
      assert.match(html, /Already planned maintenance/); assert.match(html, /51,500/);
      assert.match(html, /from 2026 onwards/); assert.match(html, /1 without a recorded cost/);
      assert.match(html, /1 undated and excluded/); assert.match(html, /2028/); assert.match(html, /2050/);
      assert.match(html, /Roof replacement/); assert.equal(html.includes("Undated roof work"), detailed);
      assert.equal(html.includes("Past planned entries"), detailed);
      assert.equal(html.includes("Past roof plan"), detailed);
      assert.doesNotMatch(html, /A past planned year does not confirm that work was performed or paid/);
      assert.doesNotMatch(html, /Wall work|Whole-building work/);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
      assert.equal(html.includes("SOURCE-PROOF"), detailed);
      const unassigned = renderToStaticMarkup(h(UnassignedMaintenanceCosts, { building: fixture(), fromYear: 2026, detailed }));
      assert.match(unassigned, /Whole-building work/); assert.match(unassigned, /80,000/);
      assert.doesNotMatch(unassigned, /Roof replacement|Wall work/);
    }
    const none = renderToStaticMarkup(h(ScenarioMaintenanceCosts, { building: fixture(), componentIds: [], fromYear: 2026, detailed: false }));
    assert.match(none, /No recorded components linked/); assert.match(none, /href="#feasibility-2"/);
    assert.doesNotMatch(none, /51,500|80,000/);
  } finally { modules.close(); }
});

test("the actual 2.1.4 editor displays linked maintenance before the extra investment inputs", async () => {
  const building = fixture(), data = { ...emptyFeasibility(), scenarios: [{ ...newScenario("roof-option"), title: "Roof insulation", measures: "Insulate the roof.", componentIds: ["roof"], costLow: 12000, costHigh: 18000 }] };
  const before = structuredClone(data);
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(building)},dirty:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `export const useFeasibility=()=>({draft:${JSON.stringify(data)},completed:[],dirty:false,saving:false,loading:false,save(){},complete(){}});`,
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-4", state: { completed: [], detail: "compact", delivery: "auto" } }));
    assert.ok(html.indexOf("Already planned maintenance") < html.indexOf("Additional investment"));
    assert.match(html, /value="12000"/); assert.match(html, /value="18000"/);
    assert.match(html, /unassigned-maintenance-costs/);
    assert.match(html, /class="secondary upcoming-work-filter" aria-pressed="true"/);
    assert.deepEqual(data, before);
  } finally { modules.close(); }
});

test("the upcoming filter overrides either view without changing future totals or source visibility", async () => {
  const building = fixture();
  building.maintenance.push(
    { ...building.maintenance[0], id: "old-general", action: "Past general plan", componentId: "", year: 2020 },
    { ...building.maintenance[0], id: "undated-general", action: "Undated general plan", componentId: "", year: null },
  );
  const before = structuredClone(building);
  const modules = uiModules();
  try {
    const { ScenarioMaintenanceCosts, UnassignedMaintenanceCosts } = await modules.load("app/scenario-maintenance-costs.tsx");
    for (const detailed of [false, true]) for (const upcomingOnly of [false, true]) {
      const props = { building, detailed, upcomingOnly, fromYear: 2026 };
      const html = renderToStaticMarkup(h(ScenarioMaintenanceCosts, { ...props, componentIds: ["roof"] }));
      assert.match(html, /51,500/);
      assert.match(html, /Roof inspection/); assert.match(html, /Roof replacement/);
      assert.equal(html.includes("Past roof plan"), !upcomingOnly);
      assert.equal(html.includes("Undated roof work"), !upcomingOnly);
      assert.equal(html.includes("SOURCE-PROOF"), detailed);
      const unassigned = renderToStaticMarkup(h(UnassignedMaintenanceCosts, props));
      assert.match(unassigned, /80,000/);
      assert.equal(unassigned.includes("Past general plan"), !upcomingOnly);
      assert.equal(unassigned.includes("Undated general plan"), !upcomingOnly);
      assert.match(unassigned, new RegExp(`unassigned maintenance \\(${upcomingOnly ? 1 : 3}\\)`));
    }
    assert.deepEqual(building, before);
    const undatedOnly = { ...building, maintenance: building.maintenance.filter(row => row.componentId || row.year === null) };
    const filtered = renderToStaticMarkup(h(ScenarioMaintenanceCosts, { building: undatedOnly, componentIds: ["roof"], detailed: false, upcomingOnly: true, fromYear: 2026 }));
    assert.doesNotMatch(filtered, /href="#unassigned-maintenance-costs"/);
    assert.deepEqual(building, before);
  } finally { modules.close(); }
});
