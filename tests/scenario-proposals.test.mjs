import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { unzipSync, strFromU8 } from "fflate";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { emptyFeasibility, newScenario, scenarioSelectionIds, scenarioSelectionPatch, feasibilityDataSchema, feasibilityMissing, firstChangedStep, feasibilityContext } from "../lib/feasibility-model.ts";
import { decisionBriefText } from "../lib/feasibility-brief.ts";
import { decisionWord } from "../lib/decision-word.ts";
import { proposeFeasibilityChanges, saveFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { taskTarget } from "../lib/task-target.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-multiple-options-")); let index = 0;
const steps = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite");
  const db = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.address = "Teststraat 1"; const saved = db.save(data); db.setCompletion(saved.building.revision, true); }
  finally { db.close(); }
});
after(() => rmSync(directory, { recursive: true, force: true }));
function ready() {
  return { ...emptyFeasibility(), reviewed: true, scenarios: ["Solar panels", "Hybrid heat pump"].map((title, i) => ({
    ...newScenario("option-" + i), title, measures: "Shared installation", technicalStatus: "Needs specialist", technicalFinding: "Preliminary finding", specialistCheck: "Check roof load and connections", costLow: 20000 * (i + 1), costHigh: 30000 * (i + 1), estimateNote: "Energy estimates are not known.",
  })), selectedScenarioId: "option-0", decisionReason: "Develop these options further after specialist checks." };
}
function read() { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } }
const model = { model: "qwen3:30b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const options = changes => ({ fetcher: async () => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } }) });

test("legacy single choices and explicit multiple or empty selections have unambiguous validation and completion", () => {
  const data = ready();
  assert.deepEqual(scenarioSelectionIds(feasibilityDataSchema.parse(data)), ["option-0"]);
  Object.assign(data, scenarioSelectionPatch(["option-1", "option-0"]));
  assert.deepEqual(feasibilityMissing(data, "2.1.5"), []);
  assert.deepEqual(feasibilityContext(data).selectedScenarioIds, ["option-1", "option-0"]);
  assert.deepEqual(feasibilityContext(data).preferredScenarios, ["Hybrid heat pump", "Solar panels"]);
  for (const ids of [["missing"], ["option-0", "option-0"]]) assert.equal(feasibilityDataSchema.safeParse({ ...data, ...scenarioSelectionPatch(ids) }).success, false);
  data.scenarios[0].technicalStatus = "Not feasible";
  assert.match(feasibilityMissing(data, "2.1.5")[0], /Remove scenarios marked Not feasible/);
  assert.equal(taskTarget("feasibility-5", null, data).field, "Scenarios to develop further");
  Object.assign(data, scenarioSelectionPatch(["option-1"]));
  assert.deepEqual(feasibilityMissing(data, "2.1.5"), []);
  Object.assign(data, scenarioSelectionPatch([]));
  assert.match(feasibilityMissing(data, "2.1.5")[0], /one or more/);
  assert.equal(feasibilityDataSchema.parse({ ...data, selectedScenarioId: "option-0" }).selectedScenarioId, "", "explicitly clearing the list must not revive the legacy choice");
  data.scenarios = Array.from({ length: 20 }, (_, i) => ({ ...newScenario("option-" + i + "x".repeat(85)), title: "Option " + i + " title".repeat(30) }));
  Object.assign(data, scenarioSelectionPatch(data.scenarios.map(row => row.id)));
  const context = feasibilityContext(data);
  assert.deepEqual(context.selectedScenarioIds, data.scenarios.map(row => row.id));
  assert.equal(context.preferredScenarios.length, 20);
  assert.ok(JSON.stringify(context).length <= 6000, "all selected options remain visible within a bounded chat context");
});

test("multiple choices persist across reload, export together and invalidate only the decision step", () => {
  let db = openFeasibilityDatabase();
  try {
    let record = db.read(); record = db.save(record.revision, record.buildingRevision, ready());
    for (const step of steps) record = db.complete(record.revision, step, true);
    record = db.complete(record.revision, "2.1.5", false);
    const data = { ...record.data, ...scenarioSelectionPatch(["option-0", "option-1"]) };
    assert.equal(firstChangedStep(record.data, data), 4);
    record = db.save(record.revision, record.buildingRevision, data);
    assert.deepEqual(record.completed, steps.slice(0, 4));
    record = db.complete(record.revision, "2.1.5", true);
    db.close(); db = openFeasibilityDatabase(); record = db.read();
    assert.deepEqual(scenarioSelectionIds(record.data), ["option-0", "option-1"]);
    assert.deepEqual(record.completed, steps);
    const building = newAssessment(), text = decisionBriefText(building, record.data);
    const choice = text.split("## Options proposed for further investigation")[1].split("## Questions")[0];
    assert.match(choice, /Solar panels[\s\S]*Hybrid heat pump/);
    assert.match(choice, /budgets remain separate/);
    const word = strFromU8(unzipSync(decisionWord(building, record.data))["word/document.xml"]);
    const wordChoice = word.split("Options proposed for further investigation")[1].split("Questions for the owners meeting")[0];
    assert.match(wordChoice, /Solar panels[\s\S]*Hybrid heat pump/);
    assert.deepEqual(record.data.scenarios.map(row => row.costLow), [20000, 40000], "selection must not sum or alter the estimates");
  } finally { db.close(); }
});

test("existing databases gain source metadata and multiple-choice storage without changing old selections or completion", () => {
  let db = openFeasibilityDatabase();
  try {
    let record = db.read(); record = db.save(record.revision, record.buildingRevision, ready());
    for (const step of steps) record = db.complete(record.revision, step, true);
    db.close();
    const legacy = new DatabaseSync(process.env.VVE_DATABASE_PATH);
    legacy.exec("ALTER TABLE feasibility_projects DROP COLUMN selected_scenario_ids; ALTER TABLE feasibility_scenarios DROP COLUMN estimate_provenance"); legacy.close();
    db = openFeasibilityDatabase(); record = db.read();
    assert.deepEqual(scenarioSelectionIds(record.data), ["option-0"]);
    assert.deepEqual(record.completed, steps);
    assert.deepEqual(record.data.scenarios[0].estimateProvenance, []);
    assert.equal(record.data.scenarios[0].costLow, 20000);
    db.close(); db = openFeasibilityDatabase();
    assert.deepEqual(db.read().data, record.data, "repeated opening must keep migrations safe");
  } finally { db.close(); }
});

test("document estimates accepted while creating a scenario retain exact field sources into the cost comparison", async () => {
  const quote = "Solar panels: total investment EUR 20,000. Check the roof load before installation.";
  const op = { action: "addScenario", title: "Solar panels", measures: "Install solar panels on the shared roof.", componentIds: ["roof"], initial: { costBasis: "Total investment", costLow: 20000, costHigh: 20000 }, evidence: ["scenario", "costBasis", "costLow", "costHigh"].map(field => ({ field, source: "attachment-0", quote })) };
  const messages = [{ role: "user", content: "Create the solar scenario from the attached document.", attachments: [{ name: "Scenario ideas.pdf", text: quote, truncated: false }] }];
  const preview = await proposeFeasibilityChanges(model, messages, "feasibility-2", new AbortController().signal, options([op]));
  assert.equal(read().data.scenarios.length, 0, "drafting must not save the import");
  const saved = saveFeasibilityChanges(preview.id, [0]);
  const row = saved.data.scenarios[0];
  assert.equal(row.costLow, 20000); assert.equal(row.costBasis, "Total investment");
  assert.equal(row.estimateProvenance.find(entry => entry.field === "costLow").quote, quote);
  assert.equal(row.estimateProvenance.find(entry => entry.field === "costLow").source, "Scenario ideas.pdf");
  assert.equal(row.estimateProvenance.find(entry => entry.field === "costLow").acceptedInStep, "2.1.2");
    assert.equal(row.estimateProvenance.find(entry => entry.field === "costLow").costBasis, "Total investment");
  assert.deepEqual(read().data.scenarios[0].estimateProvenance, row.estimateProvenance);
  const modules = uiModules();
  try {
    const { ScenarioEstimateOrigin } = await modules.load("app/scenario-estimate-origin.tsx");
    const html = renderToStaticMarkup(h(ScenarioEstimateOrigin, { scenario: row }));
    assert.match(html, /Scenario ideas.pdf/); assert.match(html, /Investment - low/); assert.ok(html.includes(quote));
    const edited = { ...row, source: "", costLow: 21000, costHigh: 22000, costBasis: "Additional investment" };
    const changed = renderToStaticMarkup(h(ScenarioEstimateOrigin, { scenario: edited }));
    assert.match(changed, /edited after import/); assert.ok(!changed.includes(quote), "an old quote must not be attributed to changed values");
    const rebased = renderToStaticMarkup(h(ScenarioEstimateOrigin, { scenario: { ...row, source: "", costBasis: "Additional investment" } }));
    assert.ok(!rebased.includes(quote), "a total-budget quote must not attest to an unchanged number relabelled as additional investment");
  } finally { modules.close(); }
});

test("reviewed chat changes can set and clear multiple choices without modifying scenario budgets", async () => {
  const db = openFeasibilityDatabase(); try { const record = db.read(); db.save(record.revision, record.buildingRevision, ready()); } finally { db.close(); }
  for (const ids of [["option-0", "option-1"], []]) {
    const preview = await proposeFeasibilityChanges(model, [{ role: "user", content: ids.length ? "Select both scenarios for further development." : "Clear my preferred scenario selection." }], "feasibility-5", new AbortController().signal, options([{ action: "setStudy", field: "selectedScenarioIds", value: ids }]));
    if (ids.length) assert.match(preview.changes[0].after, /Solar panels.*Hybrid heat pump/);
    const saved = saveFeasibilityChanges(preview.id, [0]);
    assert.deepEqual(scenarioSelectionIds(saved.data), ids);
    assert.deepEqual(saved.data.scenarios.map(row => row.costLow), [20000, 40000]);
  }
});

test("the decision checklist exposes each selection and technical exclusion, and old source notes remain readable", async () => {
  const data = ready(); Object.assign(data, scenarioSelectionPatch(["option-0", "option-1"]));
  data.scenarios.push({ ...newScenario("excluded"), title: "Excluded option", technicalStatus: "Not feasible" });
  const modules = uiModules();
  try {
    const { ScenarioDecisionChoice } = await modules.load("app/scenario-decision.tsx");
    const html = renderToStaticMarkup(h(ScenarioDecisionChoice, { data, onChange() {} }));
    assert.equal((html.match(/checked=""/g) ?? []).length, 2);
    assert.equal((html.match(/disabled=""/g) ?? []).length, 1);
    assert.match(html, /one or more/); assert.match(html, /does not combine/);
    const { ScenarioEstimateOrigin } = await modules.load("app/scenario-estimate-origin.tsx");
    const old = renderToStaticMarkup(h(ScenarioEstimateOrigin, { scenario: { ...data.scenarios[0], source: "Older report.pdf: preliminary budget" } }));
    assert.match(old, /Older report.pdf/); assert.match(old, /saved scenario source note/);
  } finally { modules.close(); }
});
