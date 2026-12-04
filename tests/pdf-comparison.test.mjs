import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { importCandidates, applyMjopImport } from "../lib/mjop-import.ts";
import { uiModules } from "./helpers/render-ui.mjs";
const modules = uiModules(); after(() => modules.close());
const { PdfProposals } = await modules.load("app/pdf-proposals.tsx");
const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const p = (extraction) => ({ document: { filename: "report.pdf", pageCount: 2, sha256: "e".repeat(64) }, model: "test", createdAt: "2026-12-03T00:00:00Z", extraction });
const component = (key = "garage") => ({ key, name: "Garage roof", kind: "Roof", location: "Garage", areaM2: 80, condition: 3, insulation: "PDF insulation", notes: "PDF note", page: 1, quote: "Garage roof" });
const savedComponent = (id = "garage") => ({ id, name: "Garage roof", kind: "Roof", location: "Garage", areaM2: 99, condition: null, insulation: "Current insulation", source: "Original survey", status: "Documented", notes: "" });
const work = (componentKey = "garage") => ({ componentKey, action: "Replace roof", year: 2030, cost: 10000, costBasis: "Excluding VAT", cycleYears: 20, page: 1, quote: "Replace roof" });
const field = (candidate, label) => candidate.comparisons.find(r => r.label === label);
function render(data, current, detail = "compact") {
  const candidates = importCandidates(current, data);
  return renderToStaticMarkup(h(PdfProposals, { preview: data, candidates, checked: [], onChecked() {}, detail, pdfUrl: "blob:pdf", saving: false, onApply() {}, onDismiss() {} }));
}

test("component comparisons show actual values and distinguish preserved, filled and zero fields", () => {
  const a = newAssessment(); a.components.push(savedComponent());
  const e = empty(); e.components = [component()]; const preview = p(e), candidate = importCandidates(a, preview)[0];
  assert.match(candidate.existing, /99 m²/); assert.match(candidate.existing, /Current insulation/);
  assert.deepEqual(field(candidate, "Area"), { label: "Area", current: "99 m²", proposed: "80 m²", effect: "Keep current" });
  assert.equal(field(candidate, "Condition").effect, "Fill empty"); assert.equal(field(candidate, "Evidence status").effect, "Replace");
  assert.equal(field(candidate, "Source reference").effect, "Append source");
  const result = applyMjopImport(a, preview, [candidate.id]).components.find(r => r.id === "garage");
  assert.equal(result.areaM2, 99); assert.equal(result.condition, 3); assert.equal(result.insulation, "Current insulation"); assert.equal(result.status, "To check");
  assert.ok(result.source.includes("Original survey")); assert.ok(result.source.includes("report.pdf"));
  a.components.at(-1).areaM2 = 0;
  assert.equal(field(importCandidates(a, preview)[0], "Area").current, "0 m²"); assert.equal(field(importCandidates(a, preview)[0], "Area").effect, "Keep current");
});

test("maintenance comparisons use the component association and agree with the Apply result", () => {
  const a = newAssessment(); a.components.push(savedComponent());
  a.maintenance = [{ id: "other-work", componentId: "", action: "Replace roof", year: 2030, cost: 5, cycleYears: 2, source: "Other component" }, { id: "garage-work", componentId: "garage", action: "Replace roof", year: 2030, cost: 15000, cycleYears: 25, source: "Original cost" }];
  const e = empty(); e.components = [component()]; e.maintenance = [work()]; const preview = p(e);
  const candidate = importCandidates(a, preview).find(r => r.section === "Maintenance");
  assert.match(candidate.existing, /15000/); assert.equal(field(candidate, "Estimated cost").current, "15000 EUR"); assert.equal(field(candidate, "Estimated cost").proposed, "10000 EUR"); assert.equal(field(candidate, "Estimated cost").effect, "Keep current");
  assert.equal(candidate.selected, false);
  const result = applyMjopImport(a, preview, [candidate.id]); assert.deepEqual(result.maintenance, a.maintenance);
});

test("new and unchecked components change dependent comparisons to the actual Apply destination", () => {
  const a = newAssessment(); a.maintenance = [{ id: "whole", componentId: "", action: "Replace roof", year: 2030, cost: 50, cycleYears: 1, source: "Whole building" }];
  const e = empty(); e.components = [component()]; e.maintenance = [work()]; const preview = p(e);
  for (const includeComponent of [false, true]) {
    const selected = includeComponent ? ["components-0", "maintenance-0"] : ["maintenance-0"];
    const candidate = importCandidates(a, preview, false, selected).find(r => r.section === "Maintenance");
    const result = applyMjopImport(a, preview, selected);
    assert.equal(field(candidate, "Estimated cost").effect, includeComponent ? "Add value" : "Keep current");
    assert.equal(field(candidate, "Applies to").proposed, includeComponent ? "Garage roof" : "Whole building");
    assert.equal(result.maintenance.length, includeComponent ? 2 : 1);
  }
});

test("notes and properties compare only against the same component, preserving same-named records elsewhere", () => {
  const a = newAssessment(); a.components.push(savedComponent());
  a.notes = [{ id: "other-note", componentId: "", text: "Roof access", source: "Whole building" }];
  a.properties = [{ id: "other-width", componentId: "", name: "Width", valueText: null, valueNumber: 8, unit: "m", source: "Whole building" }];
  const e = empty(); e.components = [component()]; e.notes = [{ componentKey: "garage", text: "Roof access", page: 1, quote: "Roof access" }]; e.properties = [{ componentKey: "garage", name: "Width", valueText: null, valueNumber: 2, unit: "m", page: 1, quote: "Width 2m" }]; const preview = p(e);
  let candidates = importCandidates(a, preview);
  assert.equal(candidates.find(r => r.section === "Notes").selected, true); assert.equal(candidates.find(r => r.section === "Extra properties").selected, true);
  const result = applyMjopImport(a, preview, ["notes-0", "properties-0"]);
  assert.equal(result.notes.length, 2); assert.equal(result.notes.at(-1).componentId, "garage"); assert.equal(result.properties.length, 2);
  candidates = importCandidates(result, preview);
  assert.equal(field(candidates.find(r => r.section === "Extra properties"), "Value").current, "2");
  assert.equal(candidates.find(r => r.section === "Notes").selected, false);
});

test("energy comparisons preserve already imported records and clearly label new measurements", () => {
  const a = newAssessment(), e = empty(); e.energy = [{ carrier: "Electricity", scope: "Communal installations", amount: 0, unit: "kWh", periodStart: "2026-01-01", periodEnd: "2026-12-31", page: 1, quote: "Electricity 0 kWh" }]; const preview = p(e);
  let candidate = importCandidates(a, preview)[0]; assert.match(candidate.outcome, /Adds a new/); assert.equal(field(candidate, "Consumption").proposed, "0");
  const result = applyMjopImport(a, preview, [candidate.id]); result.energy.at(-1).amount = 42;
  candidate = importCandidates(result, preview)[0]; assert.equal(field(candidate, "Consumption").current, "42"); assert.equal(field(candidate, "Consumption").effect, "Keep current"); assert.equal(candidate.selected, false);
});

test("Quick view shows current and proposed values while field comparisons stay in Detailed view", () => {
  const a = newAssessment(); a.components.push(savedComponent());
  const e = empty(); e.components = [component()];
  let html = render(p(e), a); assert.match(html, /Current: Garage roof/); assert.match(html, /99 m²/); assert.doesNotMatch(html, /If selected:|Compare fields|Value and sources|Show full value and sources/); assert.ok(!html.includes('class="proposal-comparison" open'));
  html = render(p(e), a, "detailed"); assert.doesNotMatch(html, /class="proposal-comparison" open/); assert.match(html, /<th scope="col">Current/); assert.match(html, /<th scope="col">From PDF/);
  e.components = []; e.maintenance = [work(null)]; a.maintenance = [{ id: "current", componentId: "", action: "Replace roof", year: 2030, cost: 12345, cycleYears: 10, source: "Current quotation" }];
  html = render(p(e), a); assert.match(html, /Current: Replace roof/); assert.match(html, /12345/); assert.doesNotMatch(html, /If selected:|Compare fields/);
});
