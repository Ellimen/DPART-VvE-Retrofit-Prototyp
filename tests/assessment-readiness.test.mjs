import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyAssessment, newAssessment } from "../lib/assessment-model.ts";
import { assessmentReadiness } from "../lib/assessment-readiness.ts";
import { taskSnapshot } from "../lib/task-context.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const modules = uiModules();
after(() => modules.close());
const check = (record, id) => assessmentReadiness(record).find(item => item.id === id);

test("an entered energy amount reports only its missing fields, then clears immediately in the draft", () => {
  const record = newAssessment();
  record.energy[0].periodEnd = "";
  record.energy[0].source = " ";
  let energy = check(record, "energy");
  assert.equal(energy.done, false);
  assert.deepEqual(energy.missing, ["Period end", "Source reference"]);
  assert.match(energy.help, /consumption is entered/);
  assert.deepEqual(energy.target, { section: "Energy", id: "assessment-energy-heating", rowId: "heating", field: "Period end" });
  const draft = structuredClone(record);
  draft.energy[0].periodEnd = "2025-12-31";
  draft.energy[0].source = "Annual statement 2025";
  assert.equal(check(draft, "energy").done, true);
  assert.equal(check(record, "energy").done, false, "saved and unsaved state remain distinct");
  assert.equal(taskSnapshot(draft).completionChecks.find(item => item.id === "energy").done, true);
});

test("completion never combines partial readings and navigates to the closest actual entry", () => {
  const record = newAssessment();
  record.energy = Array.from({ length: 15 }, (_, i) => ({ ...record.energy[0], id: "reading-" + i, amount: null, periodStart: "", periodEnd: "", source: "" }));
  record.energy[12].amount = 0;
  record.energy[12].periodStart = "2025-01-01";
  record.energy[12].periodEnd = "2025-12-31";
  record.energy[13].source = "Different statement";
  assert.equal(check(record, "energy").done, false);
  assert.deepEqual(check(record, "energy").missing, ["Source reference"]);
  assert.equal(check(record, "energy").target.rowId, "reading-12");
  record.energy[12].source = "Own statement";
  assert.equal(check(record, "energy").done, true, "zero is a recorded value");
});

test("maintenance availability has an explicit location and accepts a documented absence", () => {
  const record = emptyAssessment();
  let plan = check(record, "maintenance");
  assert.equal(plan.target.section, "Maintenance");
  assert.equal(plan.target.field, "Available maintenance plan");
  assert.match(plan.help, /MJOP is a multi-year maintenance plan/);
  record.building.maintenancePlan = "Not available";
  plan = check(record, "maintenance");
  assert.deepEqual(plan.missing, ["Plan source or availability note"]);
  record.building.maintenanceSource = "Board confirmed no plan is available.";
  assert.equal(check(record, "maintenance").done, true);
  assert.equal(record.building.maintenancePlan, "Not available");
});

test("advice or an energy label cannot replace a consumption record", () => {
  const record = newAssessment();
  record.energy = [];
  assert.equal(check(record, "energy").done, false);
  assert.equal(check(record, "energy").target.id, "assessment-energy-add");
  assert.match(check(record, "energy").help, /Energy advice is optional/);
});

test("the checklist explains remaining fields and exposes section actions without repeating consumption entry", async () => {
  const { AssessmentCompletion } = await modules.load("app/assessment.tsx");
  const record = newAssessment(); record.building.address = "Teststraat 1";
  record.energy[0].source = "";
  const html = renderToStaticMarkup(h(AssessmentCompletion, { checks: assessmentReadiness(record), complete: false, dirty: true, saving: false, onOpen() {} }));
  assert.match(html, /1 check remaining/);
  assert.match(html, /Still needed: Source reference/);
  assert.match(html, /consumption is entered/);
  assert.match(html, /Open Energy/);
  assert.match(html, /Checks reflect your current entries/);
  record.energy[0].source = "Annual statement";
  const ready = renderToStaticMarkup(h(AssessmentCompletion, { checks: assessmentReadiness(record), complete: false, dirty: false, saving: false, onOpen() {} }));
  assert.match(ready, /Ready to complete 1.3/);
  assert.doesNotMatch(ready, /Still needed:|Open Energy/);
});

test("opening a check can reveal a later page while keeping pagination bounded", async () => {
  const { RecordList } = await modules.load("app/record-list.tsx");
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: "reading-" + i }));
  const html = renderToStaticMarkup(h(RecordList, { rows, detailed: false, initialRowId: "reading-22", label: "Energy", describe: row => row.id, children: row => h("article", { key: row.id }, row.id) }));
  assert.match(html, /Page 3 of 3/);
  assert.match(html, /reading-22/);
  assert.doesNotMatch(html, />reading-0</);
  assert.equal((html.match(/<article>/g) ?? []).length, 5);
});
