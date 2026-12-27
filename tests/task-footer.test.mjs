import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

function controls(html) {
  const match = html.match(/<footer class="task-footer"[^>]*>[\s\S]*?<\/footer>/);
  assert.ok(match, "the task has a footer");
  assert.equal((html.match(/<footer class="task-footer"/g) ?? []).length, 1);
  return match[0];
}

function action(html, label) {
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  const button = buttons.find(value => value.endsWith(label + "</button>"));
  assert.ok(button, "missing " + label);
  return button.slice(0, button.indexOf(">") + 1);
}

function fixture({ dirty = false, complete = false, loading = false } = {}) {
  const record = newAssessment(); record.building.address = "Teststraat 1";
  const data = { ...emptyFeasibility(), reviewed: true, scenarios: [
    { ...newScenario("roof"), title: "Roof", measures: "Roof insulation", componentIds: ["roof"] },
  ] };
  const study = { revision: 1, buildingRevision: 1, reviewedRevision: 1, data, completed: complete ? ["2.1.1", "2.1.2"] : ["2.1.1"] };
  return uiModules({
    [resolve("app/assessment-state.tsx")]: `const data=${JSON.stringify(record)};export const useAssessment=()=>({draft:data,record:data,loading:${loading},saving:false,dirty:${dirty},assessmentComplete:${complete},setDraft(){},save(){},discard(){},completeAssessment(){},reload(){}});`,
    [resolve("app/feasibility-state.tsx")]: `const record=${JSON.stringify(study)};export const useFeasibility=()=>({record,draft:record.data,completed:record.completed,loading:${loading},saving:false,dirty:${dirty},setDraft(){},save(){},discard(){},complete(){},reload(){}});`,
  });
}

test("the assessment footer keeps actions visible and uses real disabled states", async () => {
  for (const props of [{}, { dirty: true }, { complete: true }, { loading: true }]) {
    const modules = fixture(props);
    try {
      const { BuildingAssessment } = await modules.load("app/assessment.tsx");
      const html = renderToStaticMarkup(h(BuildingAssessment));
      const bar = controls(html);
      assert.match(bar, /^<footer[^>]*data-phase="1"/);
      assert.match(bar, /href="#workflow"/);
      assert.match(bar, /aria-label="Project timeline"/);
      const save = action(bar, "Save building data"), discard = action(bar, "Discard edits");
      assert.match(save, /form="building-assessment-form"/);
      assert.equal(save.includes('disabled=""'), !props.dirty);
      assert.equal(discard.includes('disabled=""'), !props.dirty);
      assert.equal(action(bar, props.complete ? "Reopen this step" : "Complete 1.3").includes('disabled=""'), !!(props.dirty || props.loading));
      if (!props.loading) {
        assert.ok(html.indexOf('id="building-assessment-form"') < html.indexOf('<footer class="task-footer"'));
        assert.ok(html.lastIndexOf("</form>", html.indexOf('<footer class="task-footer"')) >= html.indexOf('id="building-assessment-form"'));
      }
    } finally { modules.close(); }
  }
});

test("feasibility tasks keep a single workflow link and the same footer with the proper submit target", async () => {
  const modules = fixture({ dirty: true });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const state = { detail: "compact", completed: ["2.1.1"], delivery: "manual" };
    const bar = controls(renderToStaticMarkup(h(Feasibility, { state, view: "feasibility-2" })));
    assert.match(bar, /^<footer[^>]*data-phase="2"/);
    assert.match(bar, /href="#workflow"/);
    assert.doesNotMatch(bar, /2\.1 tasks|data-slot="study"/);
    assert.equal((bar.match(/class="secondary task-back"/g) ?? []).length, 1);
    assert.match(action(bar, "Save feasibility data"), /form="feasibility-editor"/);
    assert.doesNotMatch(action(bar, "Save feasibility data"), /disabled/);
    assert.doesNotMatch(action(bar, "Discard edits"), /disabled/);
    assert.match(action(bar, "Complete 2.1.2"), /disabled/);
    assert.doesNotMatch(controls(renderToStaticMarkup(h(Feasibility, { state, view: "feasibility" }))), /Save feasibility data|Discard edits|Complete 2\.1\.2/);
  } finally { modules.close(); }
});

test("timeline items retain their individual phase at transitions and distinguish completion from the current task", async () => {
  const modules = uiModules();
  try {
    const { TaskTimeline } = await modules.load("app/task-timeline.tsx");
    const html = renderToStaticMarkup(h(TaskTimeline, { view: "assessment", assessmentComplete: true, completed: [] }));
    assert.match(html, /data-phase="1" data-task="D1"/);
    assert.match(html, /data-phase="1" data-task="1.3" aria-current="step"/);
    assert.match(html, /data-phase="2" data-task="2.1.1"/);
    assert.match(html, /data-task="1\.3"[\s\S]*?aria-label="Completed"/);
    assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
    assert.match(html, /data-status="current"[^>]*><div class="timeline-current"[^>]*><span class="timeline-label">Current task/);
    assert.doesNotMatch(html, /Next open task|Next open step/);
    const revisited = renderToStaticMarkup(h(TaskTimeline, { view: "feasibility-1", assessmentComplete: true, completed: ["2.1.1", "2.1.2"] }));
    assert.match(revisited, /data-task="2.1.1"[^>]*data-status="current"/);
    assert.match(revisited, />Current task/);
    assert.doesNotMatch(revisited, /Next open task/);
    for (const [assessmentComplete, completed, target] of [
      [false, [], "#assessment"],
      [true, [], "#feasibility-1"],
      [true, ["2.1.1", "2.1.2"], "#feasibility-3"],
      [true, ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"], "#workflow?step=D2"],
    ]) {
      for (const view of ["workflow", "feasibility"]) {
        const workflow = renderToStaticMarkup(h(TaskTimeline, { view, assessmentComplete, completed }));
        assert.ok(workflow.includes('data-status="next-open"><a href="' + target + '"'));
        assert.match(workflow, />Next open task/);
        assert.doesNotMatch(workflow, />Current task|Next open step/);
      }
    }
    const next = renderToStaticMarkup(h(TaskTimeline, { view: "feasibility", assessmentComplete: true, completed: [] }));
    assert.match(next, /data-phase="1" data-task="1.3"/);
    assert.match(next, /data-phase="2" data-task="2.1.1" aria-current="step"/);
    assert.match(next, /data-phase="2" data-task="2.1.2"/);
  } finally { modules.close(); }
});

test("the workflow hint is a labelled i button without any visible inline explanation", async () => {
  const modules = uiModules();
  try {
    const { WorkflowHint } = await modules.load("app/task-timeline.tsx");
    const html = renderToStaticMarkup(h(WorkflowHint, { note: { title: "Funding", text: "Get the quotes first." }, phase: 3 }));
    assert.match(html, /class="workflow-info-button"[^>]+aria-label="More information: Funding"[^>]+aria-expanded="false"/);
    assert.match(html, /<span aria-hidden="true">i<\/span><\/button>/);
    assert.match(html, /class="sr-only"[^>]+>Get the quotes first\.<\/span>/);
    assert.doesNotMatch(html, /class="workflow-info-popover"/);
  } finally { modules.close(); }
});

test("floating hints stay within the viewport and flip above the icon near the bottom", async () => {
  const modules = uiModules();
  try {
    const { hintPosition } = await modules.load("app/task-timeline.tsx");
    const size = { width: 300, height: 100 }, viewport = { width: 800, height: 600 };
    assert.deepEqual(hintPosition({ top: 50, bottom: 76, right: 750 }, size, viewport), { left: 450, top: 82 });
    assert.deepEqual(hintPosition({ top: 540, bottom: 566, right: 795 }, size, viewport), { left: 488, top: 434 });
    assert.deepEqual(hintPosition({ top: 50, bottom: 76, right: 40 }, size, viewport), { left: 12, top: 82 });
    const mobile = hintPosition({ top: 260, bottom: 286, right: 160 }, { width: 296, height: 400 }, { width: 320, height: 520 });
    assert.ok(mobile.left >= 12 && mobile.left + 296 <= 308);
    assert.ok(mobile.top >= 12 && mobile.top + 400 <= 508);
  } finally { modules.close(); }
});

test("the footer reserves scroll space and disabled buttons remain neutral on hover in either theme", () => {
  const css = readFileSync(resolve("app/project-workspace.css"), "utf8");
  assert.match(css, /\.task-footer\s*\{[^}]*position:fixed;\s*inset:auto 0 0;/);
  assert.match(css, /\.shell:has\(\.task-footer\)\s*\{[^}]*padding-bottom:calc\(var\(--task-footer-height/);
  assert.match(css, /scroll-padding-bottom:calc\(var\(--task-footer-height/);
  assert.match(css, /button\[class\]:disabled:hover\s*\{[^}]*cursor:not-allowed;[^}]*border:1px dashed/);
  assert.match(css, /:root\[data-theme="dark"\] button\[class\]:disabled:hover\s*\{[^}]*border:1px dashed/);
});


test("all three footer regions and named action slots remain in place when controls are absent", async () => {
  const modules = uiModules();
  try {
    const { TaskFooter } = await modules.load("app/task-timeline.tsx");
    for (const view of ["workflow", "assessment", "feasibility-3"]) {
      const completed = ["2.1.1", "2.1.2"];
      const button = view === "workflow" ? null : h("button", { "data-slot": "complete" }, "Complete");
      const html = controls(renderToStaticMarkup(h(TaskFooter, { view, assessmentComplete: true, completed }, button)));
      assert.match(html, /class="task-footer-links"[\s\S]*class="task-footer-timeline"[\s\S]*class="task-footer-actions"/);
      for (const slot of ["previous", "current", "next"]) assert.match(html, new RegExp('data-slot="' + slot + '"'));
      assert.equal(html.includes('data-slot="workflow"'), view !== "workflow");
      assert.doesNotMatch(html, /data-slot="study"|2\.1 tasks/);
      assert.equal(html.includes('data-slot="complete"'), view !== "workflow");
    }
    const css = readFileSync(resolve("app/project-workspace.css"), "utf8");
    for (const areas of ["links timeline actions", "workflow", "discard save complete", "previous current next"]) {
      assert.ok(css.includes('grid-template-areas:"' + areas + '"'), areas + " retain fixed grid tracks");
    }
    assert.match(css, /\.workflow-substeps > li\.workflow-substep\.workflow-next\s*\{[^}]*border-color:var\(--workflow-current\)/);
    assert.match(css, /\.phase \.workflow-kind\.marker\s*\{[^}]*border:0;[^}]*background:none;/);
  } finally { modules.close(); }
});

test("old overview bookmarks resolve to the expanded inline feasibility list", async () => {
  const { resolveView, workflowTargetFromHash } = await import("../app/prototype.ts");
  assert.equal(resolveView("#feasibility"), "workflow");
  assert.equal(workflowTargetFromHash("#feasibility"), "2.1");
  assert.equal(resolveView("#workflow?step=2.1"), "workflow");
  assert.equal(workflowTargetFromHash("#workflow?step=2.1"), "2.1");
  assert.equal(resolveView("#feasibility-4"), "feasibility-4");
  assert.equal(workflowTargetFromHash("#feasibility-4"), "");
});


test("task headers group the phase, step number and title, with guidance above feasibility requirements", async () => {
  const modules = fixture({});
  try {
    const { BuildingAssessment } = await modules.load("app/assessment.tsx");
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const { TaskAssistantCard } = await modules.load("app/task-assistant.tsx");
    const state = { detail: "compact", completed: ["2.1.1"], delivery: "manual" };
    const assistant = h(TaskAssistantCard, { todo: "Review and save the required data.", busy: false, error: "", disabled: false, settled: true, onRefresh() {} });
    const assessment = renderToStaticMarkup(h(BuildingAssessment, { assistant }));
    assert.match(assessment, /class="task-breadcrumb"[\s\S]*Phase 1[\s\S]*<h1[^>]*>1\.3 Assess the building<\/h1>/);
    for (let index = 1; index <= 5; index++) {
      const html = renderToStaticMarkup(h(Feasibility, { state, view: "feasibility-" + index, assistant }));
      const heading = html.match(/class="task-breadcrumb"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
      assert.ok(heading?.includes("Phase 2"));
      assert.ok(heading?.includes("2.1 Study feasibility"));
      assert.ok(heading?.includes(">2.1." + index + " "));
      const todo = html.indexOf('class="task-assistant-todo"');
      const requirements = html.indexOf("Purpose and requirements of this step");
      assert.ok(todo > -1 && requirements > todo);
      assert.match(html, /<strong>Current to-do<\/strong>/);
    }
    const completed = renderToStaticMarkup(h(TaskAssistantCard, { todo: "", complete: true, busy: false, error: "", disabled: false, settled: true, onRefresh() {} }));
    assert.match(completed, /class="task-assistant-todo" data-complete="true"/);
    assert.match(completed, /<strong>Step completed<\/strong>/);
    assert.doesNotMatch(completed, /Current to-do/);
  } finally { modules.close(); }
});
