import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { emptyFeasibility, newScenario, firstChangedStep, feasibilityMissing, feasibilityDataSchema } from "../lib/feasibility-model.ts";
import { decisionBriefText } from "../lib/feasibility-brief.ts";
import { decisionWord, wordMime } from "../lib/decision-word.ts";
import { unzipSync, strFromU8 } from "fflate";
import { DOMParser } from "@xmldom/xmldom";
import { uiModules } from "./helpers/render-ui.mjs";

const steps = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
function studyData() {
  return { ...emptyFeasibility(), reviewed: true, scenarios: [
    { ...newScenario("roof"), title: "Roof | option A", measures: "Insulate the roof.", componentIds: ["roof"], technicalStatus: "Feasible", technicalFinding: "Preliminary screening only.", costBasis: "Total investment", costLow: 40000, costHigh: 60000, savingsLow: 10000, savingsHigh: 15000, source: "PRIVATE-SOURCE-MUST-NOT-APPEAR", additionalBenefits: "Improved comfort.", decisionRemarks: "Coordinate access with residents." },
    { ...newScenario("alternative"), title: "Alternative", measures: "Consider another roof specification.", componentIds: ["roof"], technicalStatus: "Feasible", technicalFinding: "Needs further design.", costBasis: "Additional investment", costLow: 0, costHigh: null, estimateNote: "Upper range and energy benefits are not known." },
  ], selectedScenarioId: "roof", decisionReason: "Develop the recorded roof option further." };
}

test("the owners brief explains the first review and next decision without application codes", () => {
  const text = decisionBriefText(newAssessment(), studyData());
  const introduction = text.slice(0, text.indexOf("## Building\n"));
  assert.match(introduction, /What the owners are being asked to decide/);
  assert.match(introduction, /Where we are now:[\s\S]*first assessment stage/);
  assert.match(introduction, /Next decision:[\s\S]*decide not to continue/);
  assert.doesNotMatch(introduction, /Phase 2|2\.1(?:\.5)?|Current stage|FEASIBILITY/);
  assert.match(introduction, /construction start date and duration/);
  assert.match(introduction, /cost for each owner have not yet been fixed/);
  assert.doesNotMatch(text, /Draft for D2|Source:|PRIVATE-SOURCE-MUST-NOT-APPEAR/);
  assert.doesNotMatch(text, /Indicative investment by scenario|\| Scenario \| Investment basis/);
  assert.equal((text.match(/\| Item \| Estimate \|/g) ?? []).length, 2);
  assert.ok(text.includes("| Total estimated cost | 40,000–60,000 EUR |"));
  assert.ok(text.includes("| Energy saved each year | 10,000–15,000 kWh/year |"));
  assert.match(text, /Extra cost above planned maintenance \| Low: 0 EUR; high: Not estimated/);
  assert.match(text, /Improved comfort/); assert.match(text, /Coordinate access with residents/);
  const exactEstimates = studyData();
  Object.assign(exactEstimates.scenarios[0], { costLow: 98050, costHigh: 98050, savingsLow: 2582, savingsHigh: 2582 });
  const exactBrief = decisionBriefText(newAssessment(), exactEstimates);
  assert.ok(exactBrief.includes("| Total estimated cost | 98,050 EUR |"));
  assert.ok(exactBrief.includes("| Energy saved each year | 2,582 kWh/year |"));
  assert.doesNotMatch(exactBrief, /98,050[-–]98,050|2,582[-–]2,582/);
});

test("Word download is an editable document with the same estimates, remarks and project name", () => {
  const name = "De Hoek <A> & façade 🏘";
  const zip = unzipSync(decisionWord(newAssessment(), studyData(), name));
  const parts = {};
  for (const [file, bytes] of Object.entries(zip)) {
    const parser = new DOMParser({ onError(level, message) { assert.fail(level + " in " + file + " " + message); } });
    parts[file] = parser.parseFromString(strFromU8(bytes), "application/xml");
  }
  assert.ok(strFromU8(zip["[Content_Types].xml"]).includes(wordMime + ".main+xml"));
  assert.match(strFromU8(zip["_rels/.rels"]), /Target="word\/document.xml"/);
  assert.ok(parts["word/footer1.xml"]);
  const document = parts["word/document.xml"];
  assert.equal(document.getElementsByTagName("w:tbl").length, 2);
  const text = document.documentElement.textContent;
  assert.ok(text.includes(name));
  assert.ok(text.includes("40,000–60,000 EUR"));
  assert.ok(text.includes("10,000–15,000 kWh/year"));
  assert.ok(text.includes("Low: 0 EUR; high: Not estimated"));
  assert.match(text, /Coordinate access with residents/);
  assert.doesNotMatch(text, /PRIVATE-SOURCE-MUST-NOT-APPEAR/);
});

test("legacy scenario records gain optional notes without reopening earlier steps or losing estimates", () => {
  const directory = mkdtempSync(join(tmpdir(), "vve-decision-notes-")), path = join(directory, "workspace.sqlite");
  const building = openAssessmentDatabase(path), assessment = newAssessment(); assessment.building.address = "Teststraat 1";
  const savedBuilding = building.save(assessment); building.setCompletion(savedBuilding.building.revision, true); building.close();
  let db = openFeasibilityDatabase(path);
  try {
    const data = studyData(); data.scenarios.forEach(row => { row.additionalBenefits = ""; row.decisionRemarks = ""; });
    let record = db.read(); record = db.save(record.revision, record.buildingRevision, data);
    for (const step of steps.slice(0, 4)) record = db.complete(record.revision, step, true);
    db.close(); const legacy = new DatabaseSync(path);
    legacy.exec("ALTER TABLE feasibility_scenarios DROP COLUMN additional_benefits; ALTER TABLE feasibility_scenarios DROP COLUMN decision_remarks"); legacy.close();
    db = openFeasibilityDatabase(path); record = db.read();
    assert.equal(record.data.scenarios[0].additionalBenefits, ""); assert.equal(record.data.scenarios[0].costHigh, 60000);
    const next = structuredClone(record.data); next.scenarios[0].additionalBenefits = "Improved comfort."; next.scenarios[0].decisionRemarks = "Coordinate access.";
    assert.equal(firstChangedStep(record.data, next), 4);
    assert.deepEqual(feasibilityMissing(next, "2.1.5"), []);
    record = db.save(record.revision, record.buildingRevision, next);
    assert.deepEqual(record.completed, steps.slice(0, 4));
    record = db.complete(record.revision, "2.1.5", true); db.close(); db = openFeasibilityDatabase(path);
    assert.equal(db.read().data.scenarios[0].decisionRemarks, "Coordinate access.");
    next.scenarios[0].decisionRemarks = "Changed after completion.";
    assert.throws(() => db.save(db.read().revision, db.read().buildingRevision, next), /Open 2\.1\.5 and choose Reopen this step/);
    const oldPayload = structuredClone(next); delete oldPayload.scenarios[0].additionalBenefits; delete oldPayload.scenarios[0].decisionRemarks;
    assert.equal(feasibilityDataSchema.parse(oldPayload).scenarios[0].additionalBenefits, "");
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("2.1.5 offers optional notes and renders an investment and energy table per scenario", async () => {
  const data = studyData(), building = newAssessment();
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(building)},dirty:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `const data=${JSON.stringify(data)};export const useFeasibility=()=>({record:{data},draft:data,completed:[],dirty:false,saving:false,loading:false,save(){},complete(){}});`,
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-5", state: { completed: [], detail: "compact", delivery: "manual" } }));
    assert.equal((html.match(/data-field="Additional benefits \(optional\)"/g) ?? []).length, 2);
    assert.equal((html.match(/data-field="Additional remarks \(optional\)"/g) ?? []).length, 2);
    const preview = html.slice(html.indexOf('class="decision-brief-preview"'));
    assert.equal((preview.match(/<table><thead>/g) ?? []).length, 2); assert.equal((preview.match(/<td>/g) ?? []).length, 8);
    assert.match(preview, /Roof \| option A/); assert.match(preview, /Improved comfort/);
    assert.doesNotMatch(preview, /PRIVATE-SOURCE-MUST-NOT-APPEAR|<pre class="decision-brief-preview"/);
  } finally { modules.close(); }
});
