import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { DOMParser } from "@xmldom/xmldom";
import { extractText, getDocumentProxy } from "unpdf";
import { newAssessment } from "../lib/assessment-model.ts";
import { withEnergyLabel } from "../lib/energy-label.ts";
import { newScenario, emptyFeasibility, scenarioSelectionPatch } from "../lib/feasibility-model.ts";
import { briefAddress, decisionBriefBlocks, decisionBriefText, ownerTechnicalStatus } from "../lib/feasibility-brief.ts";
import { decisionWord } from "../lib/decision-word.ts";
import { decisionPdf } from "../lib/decision-pdf.ts";

function fixture() {
  const building = withEnergyLabel(newAssessment(), "C", "label");
  Object.assign(building.building, { name: "VvE Acaciastraat", address: "Acaciastraat 40, 5616 LL Eindhoven, Netherlands", city: "Eindhoven", heritageStatus: "Unknown" });
  const data = { ...emptyFeasibility(), reviewed: true, scenarios: [
    { ...newScenario("solar"), title: "Solar panels on the shared roof", measures: "Install 16 panels of 450 Wp (7.2 kWp total).", technicalStatus: "Needs specialist", technicalFinding: "The MJOP does not state the roof load capacity. Existing U-value: 1.3 W/m²K (estimated).", specialistCheck: "Check roof strength before installation.", costBasis: "Additional investment", costLow: 14000, costHigh: 20000, savingsLow: 6100, savingsHigh: 6100, benefitType: "Energy generation" },
    { ...newScenario("pump"), title: "Shared hybrid heat pump", measures: "Retain the gas boiler for peak demand.", technicalStatus: "Feasible", technicalFinding: "The recorded assessment supports further development.", specialistCheck: "Obtain the detailed design.", costBasis: "Total investment", costLow: 57000, costHigh: 87000, estimateNote: "Energy savings still need checking." },
  ], ...scenarioSelectionPatch(["solar", "pump"]), decisionReason: "Develop both options after reviewing their costs and remaining checks.", decisionQuestions: "1. Who will carry out the remaining checks?" };
  return { building, data };
}

test("the meeting paper is understandable without application codes and displays the actual recorded energy label", () => {
  const { building, data } = fixture(), text = decisionBriefText(building, data);
  assert.match(text, /first assessment stage/); assert.match(text, /At the next owners meeting/);
  assert.match(text, /Recorded energy label:\*\* C/);
  assert.doesNotMatch(text, /Phase 2|step 2\.1|2\.1\.5|\bD2\b|Current stage|Historic \/ protected|Technical screening|MJOP|FEASIBILITY STUDY/);
  assert.match(text, /long-term maintenance plan/);
  assert.match(text, /\*\*Technical status: Expert check needed\*\*/);
  assert.match(text, /\*\*Technical status: Assessed as technically possible\*\*/);
  assert.match(text, /kWh\/year means/); assert.match(text, /Wp and kWp describe the rated power/);
  assert.match(text, /1\.3 W\/m²K \(estimated\)/);
  assert.equal((text.match(/Eindhoven/g) ?? []).length, 1);
  assert.match(text, /Extra cost above planned maintenance/); assert.match(text, /Total estimated cost/);
});

test("unknown and differing labels stay explicit rather than becoming an inferred class", () => {
  const { building, data } = fixture();
  building.properties = [];
  assert.match(decisionBriefText(building, data), /Recorded energy label:\*\* Not recorded in the building information/);
  building.properties = ["C", "D"].map((valueText, i) => ({ id: "label-" + i, componentId: "", name: "Energy label", valueText, valueNumber: null, unit: "", source: "" }));
  assert.match(decisionBriefText(building, data), /Several different labels are recorded/);
  assert.doesNotMatch(decisionBriefText(building, data), /Recorded energy label:\*\* [CD](?:\n|$)/);
  assert.equal(briefAddress({ ...building.building, address: "Eindhovenlaan 2", city: "Eindhoven" }), "Eindhovenlaan 2, Eindhoven");
  assert.equal(briefAddress({ ...building.building, address: "", city: "Eindhoven" }), "Eindhoven");
});

test("each recorded technical state has its own explicit reader-facing status", () => {
  const { building, data } = fixture();
  for (const [status, label] of Object.entries(ownerTechnicalStatus)) {
    data.scenarios[0].technicalStatus = status;
    const block = decisionBriefBlocks(building, data).find(block => block.kind === "status");
    assert.equal(block.label, "Technical status:"); assert.equal(block.text, label);
  }
  assert.equal(ownerTechnicalStatus["Not checked"], "Not checked yet");
  assert.equal(ownerTechnicalStatus["Not feasible"], "Assessed as not technically possible");
});

test("PDF and Word share the plain phase explanation, highlighted statuses, label and unchanged figures", async () => {
  const { building, data } = fixture();
  const pdf = await decisionPdf(building, data, "Acaciastraat2");
  const pdfText = (await extractText(await getDocumentProxy(pdf), { mergePages: true })).text;
  const xml = strFromU8(unzipSync(decisionWord(building, data, "Acaciastraat2"))["word/document.xml"]);
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const wordText = document.documentElement.textContent;
  for (const text of [pdfText, wordText]) {
    for (const value of ["Recorded energy label:", "Technical status: Expert check needed", "Technical status: Assessed as technically possible", "14,000–20,000 EUR", "6,100 kWh/year", "57,000–87,000 EUR", "first assessment stage", "Acaciastraat2"]) assert.ok(text.includes(value), value);
    assert.doesNotMatch(text, /2\.1(?:\.5)?|FEASIBILITY STUDY|Historic \/ protected|MJOP/);
  }
  const paragraphs = [...document.getElementsByTagName("w:p")].filter(node => node.textContent.startsWith("Technical status:"));
  assert.equal(paragraphs.length, 2);
  assert.ok(paragraphs.every(node => node.getElementsByTagName("w:b").length && node.getElementsByTagName("w:shd").length));
});

test("legacy placeholders are identified as missing text without changing saved data or adding duplicate punctuation", () => {
  const { building, data } = fixture();
  data.decisionReason = "sdf"; data.decisionQuestions = "sdf";
  const before = structuredClone(data), text = decisionBriefText(building, data);
  assert.doesNotMatch(text, /\bsdf\b|installation\.\./);
  assert.match(text, /A clear reason for the proposed choice still needs to be written/);
  assert.match(text, /questions for the meeting still need to be prepared/);
  assert.deepEqual(data, before);
});
