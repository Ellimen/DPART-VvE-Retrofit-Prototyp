import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const steps = ["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"];
const state = { detail: "compact", completed: [], delivery: "auto" };
function fixtures(completed) {
  const building = newAssessment(); building.building.name = "Recorded building"; building.building.address = "Teststraat 1";
  const data = { ...emptyFeasibility(), reviewed: true, scenarios: [{
    ...newScenario("option-roof"), title: "Roof insulation", measures: "Insulate the shared roof.", componentIds: ["roof"],
    technicalStatus: "Needs specialist", technicalFinding: "Check the recorded roof build-up.", specialistCheck: "Verify moisture and load capacity.",
    estimateNote: "Quote pending.",
  }], selectedScenarioId: "option-roof", decisionReason: "Coordinate insulation with planned roof maintenance." };
  const record = { revision: 1, buildingRevision: 1, reviewedRevision: 1, updatedAt: "", completed, data };
  return uiModules({
    [resolve("app/assessment-state.tsx")]: `const data=${JSON.stringify(building)};export const useAssessment=()=>({record:data,draft:data,loading:false,saving:false,dirty:false,error:"",savedMessage:"",assessmentComplete:true,setDraft(){},save(){},discard(){},completeAssessment(){},reload(){}});`,
    [resolve("app/feasibility-state.tsx")]: `const record=${JSON.stringify(record)};export const useFeasibility=()=>({record,draft:record.data,completed:record.completed,dirty:false,loading:false,saving:false,error:"",message:"",setDraft(){},save(){},complete(){},discard(){},reload(){}});`,
  });
}
function fieldControl(html, label) {
  const start = html.indexOf('data-field="' + label + '"');
  assert.ok(start >= 0, "missing field: " + label);
  const control = html.slice(start).match(/<(?:input|select|textarea)\b[^>]*>/);
  assert.ok(control, "missing control: " + label);
  return control[0];
}

test("completed feasibility pages lock editable data while keeping reading, help and export available", async () => {
  const modules = fixtures(steps);
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx");
    const labels = ["Review notes and information to check", "Scenario name", "Technical status", "Investment — low (EUR)", "Reason for the proposed choice"];
    for (const [index, label] of labels.entries()) {
      const view = "feasibility-" + (index + 1), completedState = { ...state, completed: steps };
      const assistant = h(TaskAssistant, { view, state: completedState, paused: false, onTodo() {} });
      const html = renderToStaticMarkup(h(Feasibility, { view, state: completedState, assistant, onAskField() {} }));
      assert.match(fieldControl(html, label), / disabled=""/);
      assert.match(html, /class="primary action-danger"[^>]*>Reopen this step<\/button>/);
      assert.match(html, /class="secondary task-back" href="#workflow"/);
      assert.doesNotMatch(html, /class="breadcrumb"|class="step-navigation"|Previous ·|Next ·/);
      const status = html.match(/<div class="task-assistant-todo" data-complete="true"[\s\S]*?<div class="task-assistant-todo-text">([\s\S]*?)<\/div>/)?.[1];
      assert.ok(status?.includes(index === 4 ? "Your decision brief is ready" : "Use Reopen this step only if you want to change this task"));
      assert.equal((html.match(/Use Reopen/g) ?? []).length, index === 4 ? 0 : 1);
      assert.doesNotMatch(html, /task-readonly-note|No to-dos open for this step/);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
      if (index === 1) {
        assert.match(html, /<button[^>]*disabled=""[^>]*>Add scenario/);
        assert.match(html, /<input type="checkbox" disabled=""/);
        assert.doesNotMatch(html, /Ask AI to find matching components/);
        const search = html.match(/<input type="search"[^>]*>/)[0];
        assert.doesNotMatch(search, /disabled/);
      }
      if (index === 2) {
        const help = html.match(/<button[^>]*aria-label="Ask Mr VvE about Technical status"[^>]*>/)[0];
        assert.doesNotMatch(help, /disabled/);
      }
      if (index === 4) {
        const download = (html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find(button => button.endsWith("Download decision brief (PDF / Word)</button>"));
        assert.ok(download);
        const decisionNav = html.match(/<nav class="scenario-sidebar" aria-label="Scenario decision sections">[\s\S]*?<\/nav>/)[0];
        assert.equal((decisionNav.match(/<button /g) ?? []).length, 4);
        assert.equal((decisionNav.match(/aria-current="true"/g) ?? []).length, 1);
        assert.doesNotMatch(decisionNav, /disabled/);
        const panels = [...html.matchAll(/<section id="decision-panel-([^"]+)"[^>]*>/g)];
        assert.equal(panels.length, 4);
        for (const [tag, id] of panels) assert.equal(tag.includes('hidden=""'), id !== "choice");
        assert.equal((html.match(/Download decision brief \(PDF \/ Word\)<\/button>/g) ?? []).length, 2);
        assert.doesNotMatch(download, /disabled/);
      }
    }
    const overview = renderToStaticMarkup(h(Feasibility, { view: "feasibility", state }));
    assert.match(overview, /class="secondary task-back" href="#workflow"/);
    assert.doesNotMatch(overview, /class="breadcrumb"|class="step-navigation"/);
  } finally { modules.close(); }
});

test("reopened steps expose editable fields and green Complete actions", async () => {
  const labels = ["Review notes and information to check", "Scenario name", "Technical status", "Investment — low (EUR)", "Reason for the proposed choice"];
  for (const [index, label] of labels.entries()) {
    const modules = fixtures(steps.slice(0, index));
    try {
      const { Feasibility } = await modules.load("app/feasibility.tsx");
      const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-" + (index + 1), state }));
      assert.doesNotMatch(fieldControl(html, label), /disabled/);
      assert.match(html, new RegExp('class="primary action-save"[^>]*>Complete ' + steps[index]));
      assert.doesNotMatch(html, /This step is completed/);
    } finally { modules.close(); }
  }
});

test("completed building assessment disables record edits while navigation and field help remain available", async () => {
  const modules = fixtures(steps);
  try {
    const { BuildingAssessment } = await modules.load("app/assessment.tsx");
    const { TaskAssistant } = await modules.load("app/task-assistant.tsx");
    const assistant = h(TaskAssistant, { view: "assessment", state: { ...state, completed: steps }, paused: false, onTodo() {} });
    const html = renderToStaticMarkup(h(BuildingAssessment, { assistant, onAskField() {} }));
    const status = html.match(/<div class="task-assistant-todo" data-complete="true"[\s\S]*?<div class="task-assistant-todo-text">([\s\S]*?)<\/div>/)?.[1];
    assert.ok(status?.includes("Use Reopen this step only if you want to change this task"));
    assert.equal((html.match(/Use Reopen/g) ?? []).length, 1);
    assert.doesNotMatch(html, /task-readonly-note|No to-dos open for this step/);
    assert.match(fieldControl(html, "Name"), /disabled/);
    assert.match(fieldControl(html, "Usable floor area (m²)"), /disabled/);
    assert.match(fieldControl(html, "Energy label (optional)"), /disabled/);
    assert.match(html, /class="primary action-danger"[^>]*>Reopen this step<\/button>/);
    assert.match(html, /class="secondary task-back" href="#workflow"/);
    const help = html.match(/<button[^>]*aria-label="Ask Mr VvE about Energy label \(optional\)"[^>]*>/)[0];
    assert.doesNotMatch(help, /disabled/);
    const navigation = html.match(/<nav class="assessment-tabs"[\s\S]*?<\/nav>/)[0];
    assert.match(navigation, /<span>Components<\/span>/); assert.doesNotMatch(navigation, /disabled/);
    assert.doesNotMatch(html, /Import building information from PDF|class="breadcrumb"|class="step-navigation"/);
  } finally { modules.close(); }
});
