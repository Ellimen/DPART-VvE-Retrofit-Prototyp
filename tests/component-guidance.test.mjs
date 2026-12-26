import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { uiModules } from "./helpers/render-ui.mjs";
const directory = mkdtempSync(join(tmpdir(), "vve-components-"));
process.env.VVE_DATABASE_PATH = join(directory, "fixture.sqlite");
after(() => { assert.equal(dirname(directory), tmpdir()); rmSync(directory, { recursive: true, force: true }); });

test("short unrelated follow-ups still receive every actual selectable component, ahead of document excerpts", () => {
  const db = openAssessmentDatabase();
  const data = newAssessment();
  data.components = [{ ...data.components[0], id: "tiles", name: "Clay roof tiles", location: "Main roof" }, { ...data.components[0], id: "general", kind: "Other", name: "General", location: "Entire property" }];
  data.maintenance = []; data.notes = []; data.properties = [];
  try { db.save(data); } finally { db.close(); }
  const sources = workspaceKnowledge("Which one?", "compact");
  const inventory = JSON.parse(sources.find(row => row.id === "component-inventory").text);
  assert.equal(inventory.complete, true); assert.equal(inventory.total, 2);
  assert.deepEqual(inventory.components.map(row => row.name), ["Clay roof tiles", "General"]);
  assert.doesNotMatch(JSON.stringify(inventory), /Heating system|HVAC|Boiler/);
  assert.equal(sources[1].id, "component-inventory");
});

test("large inventories stay valid JSON and explicitly report incomplete coverage", () => {
  const db = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.revision = db.read().building.revision; data.maintenance = []; data.notes = []; data.properties = []; data.components = Array.from({ length: 60 }, (_, i) => ({ ...data.components[0], id: "component-" + i, name: "Roof " + "x".repeat(170), location: "y".repeat(170) })); db.save(data); } finally { db.close(); }
  const source = workspaceKnowledge("Do I have a heating component?", "compact").find(row => row.id === "component-inventory");
  assert.ok(source.text.length <= 9000);
  const inventory = JSON.parse(source.text); assert.equal(inventory.total, 60); assert.equal(inventory.complete, false);
});

test("the 2.1 parent is checked only when every substep and 1.3 are complete", async () => {
  const data = newAssessment();
  for (const assessmentComplete of [true, false]) {
    const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const AssessmentProvider=({children})=>children;export const useAssessment=()=>({record:${JSON.stringify(data)},assessmentComplete:${assessmentComplete}});` });
    try {
      const { Workflow } = await modules.load("app/workspace.tsx");
      const all = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
      for (const completed of [all, all.slice(0, 4), []]) {
        const html = renderToStaticMarkup(h(Workflow, { completed }));
        const parent = html.match(/<li data-workflow-step="2\.1"[^>]*>/)[0];
        assert.equal(parent.includes('data-completed="true"'), assessmentComplete && completed.length === 5);
        const checks = [...html.matchAll(/<span class="workflow-completed"[^>]*>([\s\S]*?)<\/span>/g)].map(match => match[1]);
        assert.equal(checks.length, 3 + Number(assessmentComplete) + Number(assessmentComplete && completed.length === 5) + (assessmentComplete && completed.length < 5 ? completed.length : 0));
        assert.equal(new Set(checks).size, 1, "all completed steps use the same SVG check icon");
        const next = [...html.matchAll(/<li data-workflow-step="([^"]+)" aria-current="step" class="[^"]*workflow-next"/g)].map(match => match[1]);
        assert.deepEqual(next, [!assessmentComplete ? "1.3" : completed.length === 5 ? "D2" : all.find(id => !completed.includes(id))], "only the next unfinished process entry is highlighted");
        assert.equal((html.match(/class="workflow-current-label">Next open task/g) ?? []).length, 1);
        const expanded = assessmentComplete && completed.length < 5;
        assert.equal(/class="workflow-study-toggle"[^>]*aria-expanded="true"/.test(html), expanded);
        assert.equal((html.match(/class="workflow-substep-link"/g) ?? []).length, expanded ? 5 : 0);
        const manuallyOpened = renderToStaticMarkup(h(Workflow, { completed, openStudy: true }));
        assert.match(manuallyOpened, /class="workflow-study-toggle"[^>]*aria-expanded="true"/);
        for (const [index, id] of all.entries()) {
          assert.ok(manuallyOpened.includes('class="workflow-substep-link" href="#feasibility-' + (index + 1) + '"'));
          assert.equal(manuallyOpened.includes('aria-label="' + id + ' completed"'), assessmentComplete && completed.includes(id));
        }
      }
    } finally { modules.close(); }
  }
});
