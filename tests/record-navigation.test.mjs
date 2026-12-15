import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { sortMaintenanceRecords } from "../lib/building-summary.ts";
import { matchesRecordQuery, searchBuildingRecords } from "../lib/record-search.ts";
import { uiModules } from "./helpers/render-ui.mjs";

function fixture() {
  const record = newAssessment();
  record.components = [
    { ...record.components[0], id: "roof", name: "Roof covering", kind: "Roof", location: "Batiment A", condition: 2, insulation: "", notes: "" },
    { ...record.components[0], id: "garden", name: "Garden paving", kind: "Other", group: "grounds", condition: 5, insulation: "", notes: "" },
  ];
  record.maintenance = [
    { ...record.maintenance[0], id: "past", componentId: "roof", action: "Seal gutters", year: 2020 },
    { ...record.maintenance[0], id: "future", componentId: "garden", action: "Repair fence", year: 2030 },
    { ...record.maintenance[0], id: "whole", componentId: "", action: "General survey", year: null },
  ];
  return record;
}

test("component and maintenance searches include linked records, whole-building work and multiple words", () => {
  const record = fixture(), before = structuredClone(record);
  assert.ok(matchesRecordQuery("Bâtiment A roof", "batiment roof"));
  let result = searchBuildingRecords(record.components, record.maintenance, "fence 2030");
  assert.deepEqual(result.components.map(row => row.id), ["garden"]);
  assert.deepEqual(result.maintenance.map(row => row.id), ["future"]);
  result = searchBuildingRecords(record.components, record.maintenance, "roof");
  assert.deepEqual(result.maintenance.map(row => row.id), ["past"]);
  result = searchBuildingRecords(record.components, record.maintenance, "whole building survey");
  assert.equal(result.components.length, 0); assert.deepEqual(result.maintenance.map(row => row.id), ["whole"]);
  assert.equal(searchBuildingRecords(record.components, record.maintenance, "missing").maintenance.length, 0);
  assert.deepEqual(record, before);
});

test("maintenance sorting covers years, linked component condition and titles, with unknowns last", () => {
  const record = fixture(), before = structuredClone(record);
  const ids = order => sortMaintenanceRecords(record.maintenance, record.components, order).map(row => row.id);
  assert.deepEqual(ids("default"), ["past", "future", "whole"]);
  assert.deepEqual(ids("date-asc"), ["past", "future", "whole"]);
  assert.deepEqual(ids("date-desc"), ["future", "past", "whole"]);
  assert.deepEqual(ids("condition-desc"), ["future", "past", "whole"]);
  assert.deepEqual(ids("condition-asc"), ["past", "future", "whole"]);
  assert.deepEqual(ids("name-asc"), ["whole", "future", "past"]);
  assert.deepEqual(ids("name-desc"), ["past", "future", "whole"]);
  assert.deepEqual(record, before);
});

test("both 1.3 record sections expose search and their own complete sort control", async () => {
  const record = fixture(), source = readFileSync("app/assessment.tsx", "utf8");
  for (const section of ["Components", "Maintenance"]) {
    const modules = uiModules({
      [resolve("app/assessment.tsx")]: source.replace('useState<Tab>("Building")', 'useState<Tab>("' + section + '")'),
      [resolve("app/assessment-state.tsx")]: `const data=${JSON.stringify(record)};export const useAssessment=()=>({record:data,draft:data,loading:false,saving:false,dirty:false,error:"",assessmentComplete:false,mjopAvailability:"no",setDraft(){},save(){},discard(){},completeAssessment(){},reload(){}});`,
    });
    try {
      const { BuildingAssessment } = await modules.load("app/assessment.tsx");
      const html = renderToStaticMarkup(h(BuildingAssessment));
      assert.match(html, new RegExp('placeholder="Search ' + section.toLowerCase() + '"'));
      const sort = html.match(/<label class="record-sort">[\s\S]*?<\/select><\/label>/)[0];
      for (const value of ["default", "condition-desc", "condition-asc", "name-asc", "name-desc"]) assert.ok(sort.includes('value="' + value + '"'));
      if (section === "Components") {
        assert.doesNotMatch(sort, /date-asc|date-desc|Maintenance year/);
        assert.doesNotMatch(html, /Next planned work|Latest past planned year|No maintenance recorded|component-work-summary/);
      } else {
        assert.ok(sort.includes('value="date-asc"')); assert.ok(sort.includes('value="date-desc"'));
      }
      if (section === "Maintenance") assert.doesNotMatch(html, /data-field="Category"/);
    } finally { modules.close(); }
  }
});

test("2.1.1 finds work across categories and opens the matching component and past entries", async () => {
  const record = fixture();
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,dirty:false,reload(){}});` });
  try {
    const { BuildingSummary } = await modules.load("app/building-summary.tsx");
    const html = renderToStaticMarkup(h(BuildingSummary, { detail: "detailed", initialSection: "components", initialQuery: "Seal", year: 2026 }));
    assert.match(html, /Search components and maintenance/);
    assert.match(html, /class="summary-component"[^>]*open=""/);
    assert.match(html, /Roof covering/); assert.match(html, /Seal gutters/);
    assert.doesNotMatch(html, /Garden paving|Repair fence|General survey/);
    const whole = renderToStaticMarkup(h(BuildingSummary, { detail: "detailed", initialSection: "components", initialQuery: "General survey", year: 2026 }));
    assert.match(whole, /Whole-building maintenance/); assert.match(whole, /General survey/);
    assert.doesNotMatch(whole, /Roof covering|Garden paving/);
  } finally { modules.close(); }
});
