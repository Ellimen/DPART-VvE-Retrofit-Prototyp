import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyAssessment, newAssessment, parseAssessment } from "../lib/assessment-model.ts";
import { assessmentReadiness } from "../lib/assessment-readiness.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { energyLabelState, withEnergyLabel } from "../lib/energy-label.ts";
import { nextWorkspaceStep, feasibilitySteps } from "../app/prototype.ts";
import { workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-focus-")); let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); });
after(() => { assert.equal(dirname(resolve(directory)), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });

async function dashboard(complete, completed = []) {
  const data = newAssessment(); data.building.isExample = false;
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export function AssessmentProvider({children}){return children;} export function useAssessment(){return {record:${JSON.stringify(data)},loading:false,assessmentComplete:${complete}};}` });
  try {
    const { Dashboard } = await modules.load("app/workspace.tsx");
    return renderToStaticMarkup(h(Dashboard, { state: { detail: "compact", delivery: "manual", completed } }));
  } finally { modules.close(); }
}

test("the dashboard cannot skip an unfinished 1.3, even with old feasibility progress", async () => {
  assert.equal(nextWorkspaceStep(false, ["2.1.1"]).id, "1.3");
  const html = await dashboard(false, ["2.1.1"]);
  assert.match(html, /1.3 · Assess the building/);
  assert.match(html, /href="#assessment"/);
  assert.doesNotMatch(html, /2.1.1|2.1 Study feasibility|Open 1.3 Assess the building/);
  assert.equal((html.match(/href="#assessment"/g) ?? []).length, 1);
});

test("after completing 1.3 the dashboard shows only the first unfinished feasibility step", async () => {
  assert.equal(nextWorkspaceStep(true, []).id, "2.1.1");
  const html = await dashboard(true, ["2.1.1"]);
  assert.match(html, /2.1.2 · Define renovation scenarios/);
  assert.doesNotMatch(html, /href="#assessment"|2.1.1|Current step/);
  assert.equal(nextWorkspaceStep(true, feasibilitySteps.map(step => step.id)), undefined);
  const done = await dashboard(true, feasibilitySteps.map(step => step.id));
  assert.match(done, /Prepare the owners’ scenario vote/);
  assert.match(done, /href="#workflow"/);
  assert.doesNotMatch(done, /No open steps in the current workspace/);
  assert.doesNotMatch(done, /Open the decision brief/);
});

test("an energy label starts empty and survives save, reload and explicit edits", () => {
  const original = emptyAssessment();
  assert.equal(energyLabelState(original).value, "");
  const entered = withEnergyLabel(original, "A++", "label");
  assert.equal(original.properties.length, 0);
  const db = openAssessmentDatabase();
  const saved = db.save(parseAssessment(entered));
  const read = db.read(); assert.equal(energyLabelState(read).value, "A++");
  const edited = withEnergyLabel(read, "B", "unused-new-id");
  assert.equal(edited.properties[0].id, "label"); assert.equal(edited.properties.length, 1);
  assert.equal(energyLabelState(db.save(parseAssessment(edited))).value, "B");
  assert.equal(saved.building.revision, 1); db.close();
});

test("existing label properties reuse their data and metadata instead of creating duplicates", () => {
  const record = emptyAssessment();
  record.properties = [{ id: "old-label", componentId: "", name: "Energielabel", valueText: "a+++", valueNumber: null, unit: "", source: "Certificate p.1" }];
  assert.equal(energyLabelState(record).display, "A+++");
  const edited = withEnergyLabel(record, "A++++", "new-id");
  assert.equal(edited.properties.length, 1); assert.equal(edited.properties[0].source, "Certificate p.1");
  assert.equal(edited.properties[0].id, "old-label");
  assert.equal(energyLabelState(withEnergyLabel(edited, "", "unused")).value, "");
});

test("multiple different labels are preserved and never turned into a guessed building-wide class", () => {
  const record = emptyAssessment();
  record.properties = ["A", "D"].map((valueText, i) => ({ id: "label-" + i, componentId: "", name: "Energy label", valueText, valueNumber: null, unit: "", source: "" }));
  assert.equal(energyLabelState(record).multiple, true);
  assert.equal(energyLabelState(record).display, "Multiple labels recorded");
  assert.throws(() => withEnergyLabel(record, "B", "new"), /individual labels/);
  assert.equal(record.properties.length, 2);
});

test("the recorded label is always supplied to chat, and is optional for completing 1.3", () => {
  const record = newAssessment(); record.building.address = "Teststraat 1";
  assert.ok(assessmentReadiness(record).every(check => check.done), "a missing energy label does not block completion");
  const db = openAssessmentDatabase(); db.save(parseAssessment(withEnergyLabel(record, "C", "label"))); db.close();
  const building = workspaceKnowledge("Welche Energieklasse habe ich?", "compact").find(item => item.id === "building");
  assert.equal(JSON.parse(building.text).recordedEnergyLabel, "C");
});

test("remaining checks name missing fields once and remove repeated helper paragraphs", async () => {
  const modules = uiModules();
  try {
    const { AssessmentCompletion } = await modules.load("app/assessment.tsx");
    const html = renderToStaticMarkup(h(AssessmentCompletion, { checks: assessmentReadiness(emptyAssessment()), complete: false, dirty: false, saving: false, onOpen() {} }));
    assert.equal((html.match(/Add name, address, city/g) ?? []).length, 1);
    assert.doesNotMatch(html, /Still needed:|Add the missing building details|Building name, address and city/);
    assert.match(html, /Open Building/);
  } finally { modules.close(); }
});
