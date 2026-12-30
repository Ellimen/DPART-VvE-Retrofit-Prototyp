import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyAssessment, newAssessment } from "../lib/assessment-model.ts";
import { assessmentReadiness } from "../lib/assessment-readiness.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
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
  assert.deepEqual(energy.missing, ["Period end"]);
  assert.match(energy.help, /consumption is entered/);
  assert.deepEqual(energy.target, { section: "Energy", id: "assessment-energy-heating", rowId: "heating", field: "Period end" });
  const draft = structuredClone(record);
  draft.energy[0].periodEnd = "2025-12-31";
  draft.energy[0].source = "Annual statement 2025";
  assert.equal(check(draft, "energy").done, true);
  assert.equal(check(record, "energy").done, false, "saved and unsaved state remain distinct");
  assert.equal(taskSnapshot(draft).completionChecks.find(item => item.id === "energy").done, true);
});

test("completion never combines partial readings and navigates to the closest unfinished entry", () => {
  const record = newAssessment();
  record.energy = Array.from({ length: 15 }, (_, i) => ({ ...record.energy[0], id: "reading-" + i, amount: null, periodStart: "", periodEnd: "", source: "" }));
  record.energy[12].amount = 0;
  record.energy[12].periodStart = "2025-01-01";
  record.energy[12].periodEnd = "";
  record.energy[13].periodEnd = "2025-12-31";
  assert.equal(check(record, "energy").done, false);
  assert.deepEqual(check(record, "energy").missing, ["Period end"]);
  assert.equal(check(record, "energy").target.rowId, "reading-12");
  record.energy[12].periodEnd = "2025-12-31";
  assert.equal(check(record, "energy").done, false, "one completed reading cannot hide the other incomplete readings");
  assert.equal(check(record, "energy").target.rowId, "reading-13");
  for (const row of record.energy) {
    row.amount = 0;
    row.periodStart = "2025-01-01";
    row.periodEnd = "2025-12-31";
  }
  assert.equal(check(record, "energy").done, true, "zero is a recorded value for each reading");
});

test("gas and electricity each require their own period, regardless of which is entered first", () => {
  for (const first of ["gas", "electricity"]) {
    const record = newAssessment();
    record.energy = [
      { ...record.energy[0], id: "gas", carrier: "Gas", amount: 15000, unit: "m³", periodStart: "", periodEnd: "" },
      { ...record.energy[0], id: "electricity", carrier: "Electricity", amount: 4500, unit: "kWh", periodStart: "", periodEnd: "" },
    ];
    const completed = record.energy.find(row => row.id === first);
    completed.periodStart = "2025-01-01";
    completed.periodEnd = "2025-12-31";
    const other = record.energy.find(row => row.id !== first);
    let energy = check(record, "energy");
    assert.equal(energy.done, false);
    assert.deepEqual(energy.missing, ["Period start", "Period end"]);
    assert.equal(energy.target.rowId, other.id);
    assert.equal(taskSnapshot(record).completionChecks.find(item => item.id === "energy").done, false);
    other.periodStart = "2025-01-01";
    energy = check(record, "energy");
    assert.equal(energy.done, false);
    assert.deepEqual(energy.missing, ["Period end"]);
    assert.equal(energy.target.rowId, other.id);
    other.periodEnd = "2025-12-31";
    assert.equal(check(record, "energy").done, true);
  }
});

test("server completion stays blocked until every saved energy record has its full period", () => {
  const db = openAssessmentDatabase(":memory:");
  try {
    const record = newAssessment();
    record.building.address = "Teststraat 1";
    record.energy.push({ ...record.energy[0], id: "electricity", carrier: "Electricity", amount: 4500, unit: "kWh", periodStart: "", periodEnd: "" });
    let saved = db.save(record);
    assert.throws(() => db.setCompletion(saved.building.revision, true), /required building information/);
    assert.equal(db.completion(), false);
    saved.energy[1].periodStart = "2025-01-01";
    saved = db.save(saved);
    assert.throws(() => db.setCompletion(saved.building.revision, true), /required building information/);
    saved.energy[1].periodEnd = "2025-12-31";
    saved = db.save(saved);
    assert.equal(db.setCompletion(saved.building.revision, true), true);
  } finally { db.close(); }
});

test("sources and an MJOP never block completion of otherwise complete building details", () => {
  const record = newAssessment(); record.building.address = "Teststraat 1";
  record.building.maintenancePlan = "Unknown"; record.building.maintenanceSource = "";
  record.building.assessmentSource = ""; record.components.forEach(row => row.source = "");
  record.energy.forEach(row => row.source = "");
  assert.equal(assessmentReadiness(record).some(item => item.id === "maintenance"), false);
  assert.ok(assessmentReadiness(record).every(item => item.done));
});

test("advice or an energy label cannot replace a consumption record", () => {
  const record = newAssessment();
  record.energy = [];
  assert.equal(check(record, "energy").done, false);
  assert.equal(check(record, "energy").target.id, "assessment-energy-add");
  assert.match(check(record, "energy").help, /energy advice.*optional/i);
});

test("the checklist explains remaining fields and exposes section actions without repeating consumption entry", async () => {
  const { AssessmentCompletion } = await modules.load("app/assessment.tsx");
  const record = newAssessment(); record.building.address = "Teststraat 1";
  record.energy[0].source = ""; record.energy[0].periodEnd = "";
  const html = renderToStaticMarkup(h(AssessmentCompletion, { checks: assessmentReadiness(record), complete: false, dirty: true, saving: false, onOpen() {} }));
  assert.match(html, /1 check remaining/);
  assert.match(html, /Add period end/);
  assert.doesNotMatch(html, /Still needed:|consumption is entered/);
  assert.match(html, /Open Energy/);
  assert.doesNotMatch(html, /Checks reflect your current entries/);
  record.energy[0].periodEnd = "2025-12-31";
  const ready = renderToStaticMarkup(h(AssessmentCompletion, { checks: assessmentReadiness(record), complete: false, dirty: false, saving: false, onOpen() {} }));
  assert.equal(ready, "", "completed checks do not repeat the guidance status");
  assert.doesNotMatch(ready, /Still needed:|Open Energy/);
});

test("opening a check can reach any entry in a continuous list", async () => {
  const { RecordList } = await modules.load("app/record-list.tsx");
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: "reading-" + i }));
  const html = renderToStaticMarkup(h(RecordList, { rows, detailed: false, initialRowId: "reading-22", label: "Energy", describe: row => row.id, children: row => h("article", { key: row.id }, row.id) }));
  assert.doesNotMatch(html, /Page \d+ of|list-pager/);
  assert.match(html, /reading-22/);
  assert.match(html, />reading-0</);
  assert.equal((html.match(/<article>/g) ?? []).length, 25);
});

test("an empty assessment summary remains optional in saved completion while the date is still required",()=>{
  const directory=mkdtempSync(join(tmpdir(),"vve-summary-"));
  const db=openAssessmentDatabase(join(directory,"summary.sqlite"));
  try {
    const record=newAssessment();record.building.address="Teststraat 1";record.building.summary="";
    assert.ok(assessmentReadiness(record).every(item=>item.done));
    let saved=db.save(record);
    db.setCompletion(saved.building.revision,true);
    assert.equal(db.completion(),true);
    assert.equal(db.read().building.summary,"");
    db.setCompletion(saved.building.revision,false);
    saved.building.assessmentDate="";
    saved=db.save(saved);
    assert.deepEqual(assessmentReadiness(saved).find(item=>item.id==="condition").missing,["Assessment date"]);
    assert.throws(()=>db.setCompletion(saved.building.revision,true),/required building information/);
  }finally{db.close();assert.ok(resolve(directory).startsWith(resolve(tmpdir())+sep));rmSync(directory,{recursive:true,force:true});}
});
