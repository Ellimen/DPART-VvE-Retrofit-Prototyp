import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { uiModules } from "./helpers/render-ui.mjs";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";

const scenarios = ["Roof option", "Facade option"].map((title, i) => ({
  ...newScenario("option-" + i), title, measures: "Saved measures " + i,
  technicalFinding: "Saved finding " + i, specialistCheck: "Saved check " + i,
  costLow: 10000 + i, costHigh: 10000 + i, estimateNote: "Saved assumption " + i,
}));
function control(html, field) {
  const offset = html.indexOf('data-field="' + field + '"');
  assert.ok(offset >= 0, field);
  return html.slice(offset).match(/<(?:input|select|textarea)\b[^>]*>[\s\S]*?(?:<\/(?:select|textarea)>|(?=<\/div>))/)?.[0] ?? html.slice(offset).match(/<input[^>]*>/)?.[0];
}

test("all three tasks show only the selected scenario's fields and keep selection available after completion", async () => {
  const building = newAssessment(), data = { ...emptyFeasibility(), reviewed: true, scenarios };
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "const data="+JSON.stringify(building)+";export const useAssessment=()=>({record:data,draft:data,assessmentComplete:true,dirty:false});",
    [resolve("app/feasibility-state.tsx")]: "const data="+JSON.stringify(data)+";let active='option-1',completed=[];export const select=(id,done=[])=>{active=id;completed=done};export const useFeasibility=()=>({draft:data,activeScenarioId:active,completed,loading:false,saving:false,dirty:false,setDraft(){},setActiveScenarioId(id){active=id}});",
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const selection = await modules.load("app/feasibility-state.tsx");
    for (const [view, field, prefix] of [
      ["feasibility-2", "Measures and scope", "Saved measures "],
      ["feasibility-3", "Technical finding", "Saved finding "],
      ["feasibility-4", "Assumptions or why an estimate is unknown", "Saved assumption "],
    ]) for (const completed of [[], ["2.1.1", "2.1.2", "2.1.3", "2.1.4"]]) {
      for (const index of [1, 0]) {
        selection.select("option-" + index, completed);
        const html = renderToStaticMarkup(h(Feasibility, { view, state: { detail: "compact", completed, delivery: "manual" } }));
        const nav = html.match(/<nav class="scenario-sidebar"[\s\S]*?<\/nav>/)[0];
        assert.match(nav, /Roof option/); assert.match(nav, /Facade option/);
        assert.equal((nav.match(/aria-current="true"/g) ?? []).length, 1);
        assert.doesNotMatch(nav.match(/<button[^>]*class="scenario-choice"[^>]*>/g).join(""), /disabled/);
        assert.ok(control(html, field).includes(prefix + index));
        assert.ok(!control(html, field).includes(prefix + (1 - index)));
        assert.equal(control(html, field).includes('disabled=""'), completed.length > 0);
        assert.doesNotMatch(html, /<details class="feasibility-scenario"/);
      }
    }
    selection.select("removed-scenario");
    const fallback = renderToStaticMarkup(h(Feasibility, { view: "feasibility-3", state: { detail: "compact", completed: [], delivery: "manual" } }));
    assert.ok(control(fallback, "Technical finding").includes("Saved finding 0"));
  } finally { modules.close(); }
});

test("scenario navigation sends the selected ID and keeps add and empty states usable", async () => {
  const modules = uiModules();
  try {
    const { ScenarioWorkspace } = await modules.load("app/scenario-workspace.tsx");
    let selected = scenarios[0].id, adds = 0;
    const props = { scenarios, selectedId: selected, onSelect: id => { selected = id; }, describe: row => row.technicalStatus, onAdd: () => { adds++; }, children: row => h("p", null, row.measures) };
    function nodes(node) {
      if (!node || typeof node !== "object") return [];
      if (Array.isArray(node)) return node.flatMap(nodes);
      return [node, ...nodes(node.props?.children)];
    }
    const tree = ScenarioWorkspace(props);
    const buttons = nodes(tree).filter(node => node.type === "button");
    buttons.find(node => node.props.id === "scenario-choice-option-1").props.onClick();
    assert.equal(selected, "option-1");
    buttons.find(node => node.props.id === "scenario-add").props.onClick();
    assert.equal(adds, 1);
    const changed = renderToStaticMarkup(h(ScenarioWorkspace, { ...props, selectedId: selected }));
    assert.match(changed, /Saved measures 1/); assert.doesNotMatch(changed, /Saved measures 0/);
    const empty = renderToStaticMarkup(h(ScenarioWorkspace, { ...props, scenarios: [] }));
    assert.match(empty, /No scenarios defined yet/); assert.match(empty, /Add scenario/);
    assert.doesNotMatch(empty, /id="scenario-panel"/);
  } finally { modules.close(); }
});
