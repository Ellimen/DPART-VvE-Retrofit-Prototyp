import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument } from "pdf-lib";
import { extractText, getDocumentProxy } from "unpdf";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { decisionPdf } from "../lib/decision-pdf.ts";
import { uiModules } from "./helpers/render-ui.mjs";

test("PDF download preserves scenario estimates and owner-ready text across page breaks", async () => {
  const building = newAssessment(); building.building.name = "VvE Acaciastraat"; building.building.address = "Acaciastraat 40";
  const data = { ...emptyFeasibility(), reviewed: true, scenarios: [
    { ...newScenario("solar"), title: "Solar panels on the shared roof", measures: "Check roof strength and façade access.",
      technicalStatus: "Needs specialist", technicalFinding: "Verify roof load capacity.",
      costLow: 14000, costHigh: 20000, savingsLow: 6100, savingsHigh: 6100, benefitType: "Energy generation",
      source: "PRIVATE SOURCE", additionalBenefits: "Shared electricity.", decisionRemarks: "Allow safe roof access." },
    { ...newScenario("pump"), title: "Hybrid heat pump", measures: "Retain the gas boiler for peak demand.",
      technicalStatus: "Needs specialist", technicalFinding: "Check radiators and electrical supply.",
      costLow: 57000, costHigh: 87000, estimateNote: "Savings still need a calculation." },
  ], selectedScenarioIds: ["solar", "pump"], selectedScenarioId: "solar",
    decisionReason: "Develop both options (p3).", decisionQuestions: Array.from({length: 90}, (_, i) => (i + 1) + ". Who will verify the remaining specialist checks?").join("\n") };
  const bytes = await decisionPdf(building, data, "Acaciastraat — owners’ meeting");
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() >= 4);
  const text = (await extractText(await getDocumentProxy(bytes), { mergePages: true })).text;
  for (const value of ["14,000–20,000 EUR", "6,100 kWh/year", "57,000–87,000 EUR", "façade", "Options proposed for further investigation", "Shared electricity.", "90. Who will verify"]) assert.ok(text.includes(value), value);
  assert.doesNotMatch(text, /PRIVATE SOURCE|\(p3\)/);
  assert.match(text, /budgets remain separate/);
  const long = structuredClone(data); long.scenarios[0].costBasis = "Total investment";
  long.scenarios[0].additionalBenefits = "LongWord".repeat(300);
  assert.ok((await decisionPdf(building, long)).length > 1000);
});

test("PDF font limitations produce an actionable Word fallback instead of a corrupt download", async () => {
  const building = newAssessment(); building.building.name = "House 🏠";
  await assert.rejects(() => decisionPdf(building, emptyFeasibility()), /Download the Word version/);
});

test("completed decision guidance offers the download above the form and the dialog offers both file types", async () => {
  const modules = uiModules();
  try {
    const { TaskAssistantCard } = await modules.load("app/task-assistant.tsx");
    const { DecisionDownload } = await modules.load("app/decision-download.tsx");
    const props = { todo: "", busy: false, error: "", disabled: false, complete: true, onRefresh() {} };
    const html = renderToStaticMarkup(h(TaskAssistantCard, { ...props, stepId: "2.1.5" }));
    assert.match(html, /Your decision brief is ready/); assert.match(html, /Download decision brief \(PDF \/ Word\)/);
    assert.doesNotMatch(html, /No further action|Use Reopen/);
    const other = renderToStaticMarkup(h(TaskAssistantCard, { ...props, stepId: "2.1.3" }));
    assert.match(other, /Use Reopen this step/); assert.doesNotMatch(other, /Download decision brief/);
    const dialog = renderToStaticMarkup(h(DecisionDownload, { building: newAssessment(), data: emptyFeasibility(), ready: true, completed: true }));
    assert.match(dialog, /<dialog[^>]*aria-labelledby="decision-download-title"/);
    assert.match(dialog, />Download PDF<\/button>/); assert.match(dialog, />Download Word<\/button>/);
    assert.doesNotMatch(dialog, /<dialog[^>]* open/);
  } finally { modules.close(); }
});
