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

test("components expand locally, with one heading popover explaining their origin", async () => {
  const modules = uiModules();
  try {
    const { ScenarioTechnicalRecords } = await modules.load("app/scenario-technical-records.tsx");
    const questions = [];
    const element = ScenarioTechnicalRecords({ scenario, components, detailed: true });
    const buttons = [];
    function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!isValidElement(node)) return;
      if (typeof node.type === "function" && node.type.name === "WorkflowHint") buttons.push(node);
      walk(node.props.children);
    }
    walk(element);
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0].props.symbol, "?");
    assert.match(buttons[0].props.note.text, /reviewed in 2\.1\.1/);
    assert.match(buttons[0].props.note.text, /linked to this scenario in 2\.1\.2/);
    const html = renderToStaticMarkup(element);
    assert.match(html, /Roof/); assert.match(html, /Exterior/); assert.match(html, /Installations/);
    assert.doesNotMatch(html, /Garden paving|Unrelated garden note|· 1\.3:/);
    assert.match(html, /1 linked component is no longer/);
    assert.match(html, /No insulation or installation details recorded/);
    assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
    assert.match(html, /More information: Component technical records/);
    assert.doesNotMatch(html, /Ask Mr VvE about technical records|aria-controls="step-chat"/);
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
      assert.match(html, /No insulation or installation details recorded/);
      assert.match(html, /data-rating="condition"/);
      assert.match(html, /Ask Mr VvE about Technical status/);
      assert.doesNotMatch(html, /Ask Mr VvE about technical records for/);
      assert.match(html, /More information: Component technical records/);
      assert.doesNotMatch(html, /· 1\.3:|Garden paving|Ask AI to find/);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
    }
  } finally { modules.close(); }
});

test("gas heating condition, maintenance, notes and properties remain readable even without technical text fields", async () => {
  const component = { ...components[3], name: "Gas heating", condition: 3, insulation: "", notes: "", status: "Documented" };
  const heatingScenario = { ...scenario, componentIds: [component.id] };
  const record = newAssessment(); record.components = [component, components[4]];
  record.maintenance = [
    { id: "boilers", componentId: component.id, action: "Replace shared gas boilers", year: 2030, cost: 42000, cycleYears: 15, source: "MJOP heating schedule" },
    { id: "garden-work", componentId: "garden", action: "Unrelated garden repair", year: 2028, cost: 1000, cycleYears: null, source: "" },
  ];
  record.notes = [
    { id: "temperatures", componentId: component.id, text: "Operating temperatures still need measuring.", source: "Heating inspection note" },
    { id: "garden-note", componentId: "garden", text: "Unrelated garden detail", source: "" },
  ];
  record.properties = [
    { id: "capacity", componentId: component.id, name: "Heat output", valueNumber: 70, valueText: null, unit: "kW", source: "Boiler data plate" },
    { id: "fuel", componentId: component.id, name: "Fuel", valueNumber: null, valueText: "Natural gas", unit: "", source: "" },
    { id: "garden-value", componentId: "garden", name: "Unrelated property", valueNumber: 50, valueText: null, unit: "m²", source: "" },
  ];
  const before = JSON.stringify({ record, heatingScenario });
  const data = { ...emptyFeasibility(), scenarios: [heatingScenario] };
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "export const useAssessment=()=>({record:" + JSON.stringify(record) + ",dirty:false,assessmentComplete:true});",
    [resolve("app/feasibility-state.tsx")]: "const data=" + JSON.stringify(data) + ";export const useFeasibility=()=>({record:{data},draft:data,completed:[],dirty:false,saving:false,loading:false,error:'',setDraft(){},save(){},complete(){},discard(){},reload(){}});",
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    for (const detail of ["compact", "detailed"]) {
      const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-3", state: { detail, delivery: "manual", completed: [] } }));
      assert.match(html, /Gas heating/);
      assert.match(html, /Condition 3/);
      assert.match(html, /Replace shared gas boilers/);
      assert.match(html, /2030/);
      assert.match(html, /Operating temperatures still need measuring/);
      assert.match(html, /<dt>Heat output<\/dt><dd>70 kW/);
      assert.match(html, /Natural gas/);
      assert.match(html, /No insulation or installation details recorded/);
      assert.doesNotMatch(html, /Unrelated garden|Unrelated property|technical-component-empty|Ask Mr VvE about technical records/);
      if (detail === "detailed") for (const source of ["MJOP heating schedule", "Heating inspection note", "Boiler data plate"]) assert.ok(html.includes(source), source);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
    }
    assert.equal(JSON.stringify({ record, heatingScenario }), before, "reading the component must not modify the building or scenario");
  } finally { modules.close(); }
});
