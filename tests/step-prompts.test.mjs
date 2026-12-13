import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility } from "../lib/feasibility-model.ts";
import { overviewTaskStatus, noOpenTasks } from "../lib/task-context.ts";
import { stepPrompts } from "../lib/step-prompts.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const all = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];

test("overview guidance follows progress, respects drafts and does not invent an owners' vote", () => {
  const building = newAssessment(), study = emptyFeasibility();
  const initial = { assessmentComplete: false, completed: [] };
  assert.match(overviewTaskStatus("workflow", initial, study, building), /Next: 1.3/);
  assert.match(overviewTaskStatus("feasibility", initial, study, building), /Complete 1.3/);
  assert.match(overviewTaskStatus("workflow", { ...initial, assessmentComplete: true }, study, building), /2.1.1/);
  assert.match(overviewTaskStatus("feasibility", { assessmentComplete: true, completed: all.slice(0, 1) }, study, building), /2.1.2/);
  const done = { assessmentComplete: true, completed: all };
  assert.match(overviewTaskStatus("workflow", done, study, building), /Next: D2.*no vote has been recorded/);
  assert.equal(overviewTaskStatus("feasibility", done, study, building), noOpenTasks);
  assert.match(overviewTaskStatus("workflow", { ...done, buildingDirty: true }, study, building), /unsaved building edits/);
  assert.match(overviewTaskStatus("feasibility", { ...done, studyDirty: true }, study, building), /Save feasibility data/);
});

test("prompts match each task, available decision context and the workflow's next step", () => {
  const state = { assessmentComplete: true, completed: [] };
  for (const view of ["workflow", "assessment", "feasibility", ...[1, 2, 3, 4, 5].map(i => "feasibility-" + i)]) {
    const prompts = stepPrompts(view, state);
    assert.equal(prompts.length, 2);
    assert.equal(new Set(prompts.map(item => item.label)).size, prompts.length);
  }
  assert.match(stepPrompts("feasibility", state)[0].prompt, /saved building.*1.3.*for review/);
  assert.match(stepPrompts("feasibility-3", state)[0].prompt, /preliminary.*do not certify feasibility/);
  assert.match(stepPrompts("feasibility-5", state)[0].prompt, /without choosing or saving one/);
  assert.match(stepPrompts("feasibility-5", { ...state, hasPreferredScenario: true })[0].prompt, /already selected preferred scenario.*field change for review/);
  assert.match(stepPrompts("workflow", { ...state, assessmentComplete: false })[1].prompt, /missing.*1.3/);
  assert.match(stepPrompts("workflow", { ...state, completed: all })[1].prompt, /upcoming D2 owners' vote/);
});

test("Yes shows task prompts in every guidance panel; No hides prompts without hiding guidance", async () => {
  const building = newAssessment(), study = emptyFeasibility();
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const AssessmentProvider=({children})=>children;export const useAssessment=()=>({record:${JSON.stringify(building)},draft:${JSON.stringify(building)},dirty:false,loading:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `export const FeasibilityProvider=({children})=>children;export const useFeasibility=()=>({draft:${JSON.stringify(study)},completed:[],dirty:false,loading:false});`,
  });
  try {
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx");
    const { Workflow } = await modules.load("app/workspace.tsx");
    for (const view of ["workflow", "assessment", "feasibility", ...[1, 2, 3, 4, 5].map(i => "feasibility-" + i)]) {
      const render = (delivery, paused = false) => renderToStaticMarkup(h(TaskAssistant, { view, paused, state: { delivery, detail: "compact", completed: [] }, onTodo() {}, onAsk() {} }));
      const yes = render("auto"), no = render("manual");
      assert.match(yes, /Suggested prompts for this task/);
      assert.doesNotMatch(no, /Suggested prompts for this task/);
      for (const html of [yes, no]) assert.match(html, /Mr VvE.*Step guidance/);
      const todo = html => html.match(/<div class="task-assistant-todo"[^>]*>([\s\S]*?)<\/div>/)[1];
      assert.equal(todo(yes), todo(no), "the setting does not alter required task guidance");
      const paused = render("auto", true).match(/class="step-prompt-suggestions"[\s\S]*?<\/div>/)[0];
      assert.equal((paused.match(/disabled=""/g) ?? []).length, 2);
    }
    const workflow = renderToStaticMarkup(h(Workflow, { completed: [], assistant: h(TaskAssistant, { view: "workflow", state: { delivery: "auto", detail: "compact", completed: [] }, paused: false, onTodo() {}, onAsk() {} }) }));
    assert.ok(workflow.indexOf('aria-label="Mr VvE step assistant"') < workflow.indexOf('class="phase-grid focused-phase-grid"'));
  } finally { modules.close(); }
});

test("clicking a prompt forwards its full request to the shared step-chat action", async () => {
  const modules = uiModules();
  try {
    const { PromptSuggestions } = await modules.load("app/prompt-suggestions.tsx");
    let question;
    const prompts = stepPrompts("feasibility-2", { assessmentComplete: true, completed: [] });
    const element = PromptSuggestions({ prompts, disabled: false, onAsk: text => { question = text; } });
    element.props.children[0].props.onClick();
    assert.equal(question, prompts[0].prompt);
    assert.notEqual(question, prompts[0].label);
    const { Workspace } = await modules.load("app/workspace.tsx");
    const settings = renderToStaticMarkup(h(Workspace));
    assert.match(settings, /<legend>Show AI prompt suggestions<\/legend>/);
    assert.match(settings, /name="delivery"[^>]*checked=""\/> Yes/);
    assert.match(settings, /name="delivery"[^>]*\/> No/);
    assert.doesNotMatch(settings, /Additional AI suggestions|Show automatically|Show only when requested/);
  } finally { modules.close(); }
});
