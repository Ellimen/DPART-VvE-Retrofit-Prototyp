import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildingReviewHref, readBuildingReviewTarget, revealBuildingReviewTarget, reviewComponentId, reviewMaintenanceId } from "../lib/building-review-navigation.ts";
import { resolveView } from "../app/prototype.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

test("review links preserve component and maintenance IDs and resolve to 2.1.1", () => {
  for (const componentId of ["roof", "Roof / A&B?", "Façade", ""]) {
    const href = buildingReviewHref(componentId, "Past work / 2020? & roof");
    assert.equal(resolveView(href), "feasibility-1");
    assert.deepEqual(readBuildingReviewTarget(href), { componentId, maintenanceId: "Past work / 2020? & roof" });
  }
  assert.equal(readBuildingReviewTarget("#feasibility-1"), null);
  assert.equal(readBuildingReviewTarget("#feasibility-4?component=roof"), null);
  assert.equal(resolveView("#assessment"), "assessment");
  assert.equal(resolveView("#unknown?component=roof"), "dashboard");
});

test("revealing a maintenance entry opens its component and folded past-year section before focusing it", () => {
  const calls = [];
  const component = { tagName: "DETAILS", open: false, parentElement: null };
  const past = { tagName: "DETAILS", open: false, parentElement: component };
  const entry = { tagName: "LI", parentElement: past, focus: options => calls.push(["focus", options]), scrollIntoView: options => calls.push(["scroll", options]) };
  const nodes = { [reviewComponentId("roof")]: component, [reviewMaintenanceId("past")]: entry };
  const page = { getElementById: id => nodes[id] ?? null };
  assert.equal(revealBuildingReviewTarget({ componentId: "roof", maintenanceId: "past" }, page), true);
  assert.equal(component.open, true); assert.equal(past.open, true);
  assert.deepEqual(calls, [["focus", { preventScroll: true }], ["scroll", { block: "center", behavior: "smooth" }]]);
  assert.equal(revealBuildingReviewTarget({ componentId: "missing", maintenanceId: "past" }, page), false);
  assert.equal(calls.length, 2);
});

test("saved review components and maintenance entries expose stable focus targets", async () => {
  const record = newAssessment();
  record.maintenance.push({ ...record.maintenance[0], id: "whole", componentId: "", action: "General survey", year: 2020 });
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,dirty:false,reload(){}});` });
  try {
    const { BuildingSummary } = await modules.load("app/building-summary.tsx");
    const html = renderToStaticMarkup(h(BuildingSummary, { detail: "detailed", initialSection: "components", initialGroup: "all" }));
    assert.ok(html.includes('id="' + reviewComponentId("roof") + '"'));
    assert.ok(html.includes('id="' + reviewMaintenanceId(record.maintenance[0].id) + '"'));
    assert.ok(html.includes('id="' + reviewComponentId("") + '"'));
    assert.ok(html.includes('id="' + reviewMaintenanceId("whole") + '"'));
    assert.match(html, /class="maintenance-filter-heading"><span[^>]*>Show maintenance<\/span><p/);
  } finally { modules.close(); }
});
