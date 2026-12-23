import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

test("the overview presents five actionable status cards, saved outputs and folded detailed explanations", async () => {
  const modules = uiModules();
  try {
    const { FeasibilityOverview } = await modules.load("app/feasibility-overview.tsx");
    const data = { ...emptyFeasibility(), reviewed: true, scenarios: [{ ...newScenario("roof"), title: "Roof insulation", measures: "Insulate the main roof." }], selectedScenarioId: "roof" };
    const completed = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
    for (const detailed of [false, true]) {
      const html = renderToStaticMarkup(h(FeasibilityOverview, { data, building: newAssessment(), assessmentComplete: true, completed, detailed, dirty: false }));
      assert.equal((html.match(/class="card feasibility-stage-card is-complete"/g) ?? []).length, 5);
      assert.equal((html.match(/class="flow-arrow feasibility-step-connector" aria-hidden="true"/g) ?? []).length, 4);
      const stages = [...html.matchAll(/<li class="card feasibility-stage-card[^>]*>([\s\S]*?)<\/li>/g)];
      for (const [index, [, stage]] of stages.entries()) {
        assert.ok(stage.includes('href="#feasibility-' + (index + 1) + '"'));
        assert.equal(stage.includes('feasibility-step-connector'), index < 4, "arrows connect consecutive steps only");
      }
      assert.match(html, /5 of 5 steps completed/); assert.match(html, /<progress max="5" value="5"/);
      assert.match(html, /Preferred: Roof insulation/); assert.match(html, /3 components · 1 maintenance items/);
      assert.match(html, /Ready for the scenario decision/);
      assert.equal((html.match(/What you need/g) ?? []).length, detailed ? 5 : 0);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
    }
    const partial = renderToStaticMarkup(h(FeasibilityOverview, { data, building: newAssessment(), assessmentComplete: true, completed: ["2.1.1"], detailed: false, dirty: false }));
    assert.match(partial, /href="#feasibility-2">Continue with 2.1.2/);
    assert.match(partial, /1 of 5 steps completed/);
    assert.equal((partial.match(/feasibility-stage-card is-current/g) ?? []).length, 1);
    assert.match(partial, /aria-current="step" href="#feasibility-2"/);
    assert.equal((partial.match(/class="status"><svg[\s\S]*?<\/svg>Completed<\/span>/g) ?? []).length, 1);
    assert.equal((partial.match(/>Next open task</g) ?? []).length, 1);
    const reopened = renderToStaticMarkup(h(FeasibilityOverview, { data, building: newAssessment(), assessmentComplete: false, completed, detailed: false, dirty: false }));
    assert.doesNotMatch(reopened, /Next open task|aria-current="step"|is-current|is-complete|Ready for the scenario decision/);
    assert.equal((reopened.match(/Waiting for 1.3/g) ?? []).length, 5);
    assert.match(reopened, /href="#assessment">Return to 1.3/);
    assert.match(reopened, /0 of 5 steps completed/);
  } finally { modules.close(); }
});

test("building summary navigation limits each category without separating a component from its work", async () => {
  const record = newAssessment();
  record.components.push({ ...record.components[0], id: "garden", name: "Garden", group: "grounds", notes: "Fence needs checking." });
  record.maintenance.push({ ...record.maintenance[0], id: "garden-work", componentId: "garden", action: "Repair garden fence", year: 2030 });
  record.maintenance.push({ ...record.maintenance[0], id: "whole", componentId: "", action: "Whole-building survey", year: 2030 });
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,dirty:false,reload(){}});` });
  try {
    const { BuildingSummary } = await modules.load("app/building-summary.tsx");
    const overview = renderToStaticMarkup(h(BuildingSummary));
    assert.match(overview, /aria-label="Saved building summary sections"/);
    assert.doesNotMatch(overview, /Repair garden fence|Replace roof covering|Whole-building survey/);
    const grounds = renderToStaticMarkup(h(BuildingSummary, { initialSection: "components", initialGroup: "grounds" }));
    assert.match(grounds, /Grounds/); assert.match(grounds, /Repair garden fence/); assert.match(grounds, /Fence needs checking/);
    assert.doesNotMatch(grounds, /Replace roof covering|Whole-building survey/);
    assert.equal((grounds.match(/<details class="summary-component"/g) ?? []).length, 1);
    assert.doesNotMatch(grounds, /<details[^>]*\sopen(?:[=>\s])/);
    const whole = renderToStaticMarkup(h(BuildingSummary, { initialSection: "components", initialGroup: "whole" }));
    assert.match(whole, /Whole-building survey/); assert.doesNotMatch(whole, /Repair garden fence|Replace roof covering/);
    const energy = renderToStaticMarkup(h(BuildingSummary, { initialSection: "energy" }));
    assert.match(energy, /Space heating/); assert.doesNotMatch(energy, /Repair garden fence|Replace roof covering/);
  } finally { modules.close(); }
});
