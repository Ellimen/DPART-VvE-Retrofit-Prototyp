import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { newScenario, emptyFeasibility } from "../lib/feasibility-model.ts";
import { groupedTechnicalRecords, technicalRecordsQuestion, technicalStatusQuestion } from "../lib/scenario-technical-records.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const base = newAssessment().components[0];
const components = [
  { ...base, id: "roof-main", name: "Main roof covering", location: "Main roof", group: "roof", insulation: "80 mm insulation; U-value not recorded.", notes: "Check moisture before roof works." },
  { ...base, id: "roof-garage", name: "Garage roof covering", location: "Garage", group: "roof", insulation: "", notes: "" },
  { ...base, id: "windows", name: "Window frames", location: "North facade", group: "exterior", insulation: "", notes: "Frame condition requires inspection." },
  { ...base, id: "heating", name: "Central boilers", location: "Plant room", group: "installations", kind: "Heating", insulation: "Two installed boilers.", notes: "Check operating temperatures." },
  { ...base, id: "garden", name: "Garden paving", group: "grounds", notes: "Unrelated garden note." },
];
const scenario = { ...newScenario("option"), title: "Roof and heating", measures: "Insulate roofs and assess shared heating.", componentIds: ["roof-main", "roof-garage", "windows", "heating", "removed", "roof-main"] };

test("technical records group only linked components, deduplicate links and retain missing-record information", () => {
  const before = JSON.stringify({ scenario, components });
  const result = groupedTechnicalRecords(scenario.componentIds, components);
  assert.equal(result.count, 4);
  assert.deepEqual(result.groups.map(group => [group.id, group.components.length]), [["roof", 2], ["exterior", 1], ["installations", 1]]);
  assert.deepEqual(result.missing, ["removed"]);
  assert.equal(JSON.stringify({ scenario, components }), before);
});

test("record help includes the actual component and scenario context without unrelated records", () => {
  const question = technicalRecordsQuestion(scenario, components[0]);
  const context = JSON.parse(question.split("\n").at(-1));
  assert.equal(context.scenario.title, scenario.title);
  assert.equal(context.component.recordedNotes, components[0].notes);
  assert.equal(context.component.insulationOrInstallation, components[0].insulation);
  assert.doesNotMatch(question, /Unrelated garden note/);
  assert.match(question, /Do not infer missing specifications/);
  const status = technicalStatusQuestion(scenario);
  for (const choice of ["Not checked", "Feasible", "Needs specialist", "Not feasible"]) assert.ok(status.includes(choice));
  assert.match(status, /not a request to change/);
});

test("question marks send the matching record to step help, and nested groups start folded", async () => {
  const modules = uiModules();
  try {
    const { ScenarioTechnicalRecords } = await modules.load("app/scenario-technical-records.tsx");
    const questions = [];
    const element = ScenarioTechnicalRecords({ scenario, components, detailed: true, onAsk: question => questions.push(question) });
    const buttons = [];
    function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!isValidElement(node)) return;
      if (typeof node.type === "function" && node.type.name === "FieldHelp") buttons.push(node);
      walk(node.props.children);
    }
    walk(element);
    assert.equal(buttons.length, 5);
    buttons.find(button => button.props.label === "component technical records").props.onClick();
    buttons.find(button => button.props.label.includes("Main roof covering")).props.onClick();
    assert.match(questions[0], /What are component technical records/);
    assert.ok(questions[1].includes(components[0].notes));
    assert.ok(buttons.every(button => button.props.controls === "step-chat"));
    const html = renderToStaticMarkup(element);
    assert.match(html, /Roof/); assert.match(html, /Exterior/); assert.match(html, /Installations/);
    assert.doesNotMatch(html, /Garden paving|Unrelated garden note|· 1\.3:/);
    assert.match(html, /1 linked component is no longer/);
    assert.match(html, /No technical information has been recorded/);
    assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
    assert.match(html, /aria-controls="step-chat"/);
  } finally { modules.close(); }
});

test("the actual technical-check page retains manual help and folded categories in both detail modes", async () => {
  const assessment = newAssessment(); assessment.components = components;
  const data = { ...emptyFeasibility(), scenarios: [scenario] };
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(assessment)},dirty:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `const data=${JSON.stringify(data)};export const useFeasibility=()=>({record:{data},draft:data,completed:[],dirty:false,saving:false,loading:false,error:"",message:"",setDraft(){},save(){},complete(){},discard(){},reload(){}});`,
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    for (const detail of ["compact", "detailed"]) {
      const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-3", state: { detail, delivery: "manual", completed: [] }, onAskField() {} }));
      assert.match(html, /Component technical records/);
      if (detail === "compact") assert.doesNotMatch(html, /No technical details recorded|No technical information has been recorded/);
      else assert.match(html, /No technical details recorded/);
      assert.match(html, /Ask Mr VvE about Technical status/);
      assert.match(html, /Ask Mr VvE about technical records for Main roof covering/);
      assert.doesNotMatch(html, /· 1\.3:|Garden paving|Ask AI to find/);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
    }
  } finally { modules.close(); }
});
