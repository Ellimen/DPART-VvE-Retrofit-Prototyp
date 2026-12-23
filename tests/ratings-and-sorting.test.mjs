import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { conditionDescription, conditionTone, energyTone } from "../lib/ratings.ts";
import { maintenanceHeadline, sortSummaryComponents } from "../lib/building-summary.ts";
import { withEnergyLabel } from "../lib/energy-label.ts";
import { importCandidates } from "../lib/mjop-import.ts";
import { uiModules } from "./helpers/render-ui.mjs";

function fixture() {
  const record = newAssessment(), component = record.components[0], work = record.maintenance[0];
  record.components = [["roof", "Zeta", 4], ["wall", "alpha10", 2], ["window", "Alpha2", null], ["other", "Beta", 6], ["tie", "beta", 4]].map(([id, name, condition]) => ({ ...component, id, name, condition }));
  record.maintenance = [["roof", 2030], ["roof", 2020], ["wall", 2024], ["window", null], ["other", 2035], ["", 1900]].map(([componentId, year], i) => ({ ...work, id: "work-" + i, componentId, year }));
  return record;
}

test("condition and label traffic lights preserve meaning and keep unknown values neutral", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(conditionTone), ["green", "green", "amber", "amber", "red", "red"]);
  assert.equal(conditionDescription(4), "4 (Moderate)");
  for (const value of [null, "", 0, 7, NaN, "4.5"]) assert.equal(conditionTone(value), "unknown");
  for (const value of ["A++++", "A+++", "A++", "A+", "A", "B"]) assert.equal(energyTone(value), "green");
  for (const value of ["C", "D"]) assert.equal(energyTone(value), "amber");
  for (const value of ["E", "F", "G"]) assert.equal(energyTone(value), "red");
  for (const value of [null, "Unknown", "Multiple labels recorded", "A+++++", "B+"]) assert.equal(energyTone(value), "unknown");
});

test("all component sort modes keep unknowns last, ties stable and saved records unchanged", () => {
  const record = fixture(), before = structuredClone(record);
  const expected = {
    default: ["roof", "wall", "window", "other", "tie"],
    "date-asc": ["roof", "wall", "other", "window", "tie"],
    "date-desc": ["other", "roof", "wall", "window", "tie"],
    "condition-desc": ["other", "roof", "tie", "wall", "window"],
    "condition-asc": ["wall", "roof", "tie", "other", "window"],
    "name-asc": ["window", "wall", "other", "tie", "roof"],
    "name-desc": ["roof", "other", "tie", "wall", "window"],
  };
  for (const [order, ids] of Object.entries(expected)) {
    const sorted = sortSummaryComponents(record.components, record.maintenance, order);
    assert.deepEqual(sorted.map(r => r.id), ids, order);
    assert.notEqual(sorted, record.components);
  }
  const filtered = record.components.filter(r => ["wall", "window"].includes(r.id));
  assert.deepEqual(sortSummaryComponents(filtered, record.maintenance, "condition-desc").map(r => r.id), ["wall", "window"]);
  assert.deepEqual(record, before);
});

test("maintenance headlines distinguish upcoming work, past planned years and unknown dates", () => {
  const work = newAssessment().maintenance[0];
  assert.equal(maintenanceHeadline([{ ...work, year: 2030 }, { ...work, year: 2026 }, { ...work, year: 2020 }], 2026), "Next planned work: 2026 · 2 upcoming items");
  assert.equal(maintenanceHeadline([{ ...work, year: 2010 }, { ...work, year: 2020 }], 2026), "Latest past planned year: 2020");
  assert.equal(maintenanceHeadline([{ ...work, year: null }], 2026), "Maintenance recorded · year unknown");
  assert.equal(maintenanceHeadline([], 2026), "No maintenance recorded");
});

test("the review keeps one coloured condition unit and future work visible in its summary and expanded body", async () => {
  const record = fixture();
  record.maintenance[0].action = "FUTURE ROOF REPAIR";
  record.maintenance.push({ ...record.maintenance[0], id: "second-future", year: 2032, action: "FUTURE GUTTER INSPECTION" });
  record.components[0].notes = "CHECK ROOF MOISTURE";
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,dirty:false,reload(){}});` });
  try {
    const { BuildingSummary } = await modules.load("app/building-summary.tsx");
    const html = renderToStaticMarkup(h(BuildingSummary, { initialSection: "components", initialGroup: "all", initialSort: "date-desc", year: 2026 }));
    assert.match(html, /Sort components/); assert.match(html, /value="date-desc" selected=""/);
    const toolbar = html.match(/<div class="summary-component-header">([\s\S]*?)<\/select>/)[1];
    assert.match(toolbar, /Components and their maintenance/);
    assert.match(toolbar, /class="sr-only">Sort components/);
    const cards = html.split(/<details class="summary-component"[^>]*>/).slice(1);
    assert.equal(cards.length, 2, "Quick view defaults to components with dated upcoming work");
    assert.match(cards[0], /<strong>Beta<\/strong>/);
    const roof = cards.find(card => card.includes("FUTURE ROOF REPAIR"));
    const header = roof.slice(0, roof.indexOf("</summary>"));
    assert.match(header, /rating-tone-amber/); assert.match(header, /Condition 4 \(Moderate\)/);
    assert.doesNotMatch(header, /Condition 4 · Moderate/);
    assert.match(header, /rating-inline/);
    const meta = header.slice(header.indexOf('class="muted summary-component-meta"'), header.indexOf("<small>"));
    assert.match(meta, /Roof/); assert.match(meta, /Apartment building/); assert.match(meta, /Condition 4 \(Moderate\)/);
    assert.doesNotMatch(header, /summary-component-ratings/);
    assert.match(header, /Upcoming:/);
    assert.match(header, /2030<\/span><span>FUTURE ROOF REPAIR/);
    assert.match(header, /2032<\/span><span>FUTURE GUTTER INSPECTION/);
    assert.doesNotMatch(header, /Replace roof covering/);
    const body = roof.slice(roof.indexOf('class="summary-component-body"'));
    assert.ok(body.indexOf("FUTURE ROOF REPAIR") < body.indexOf("CHECK ROOF MOISTURE"));
    assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
  } finally { modules.close(); }
});

test("condition controls, energy controls and dashboard labels share the same colours", async () => {
  const record = withEnergyLabel(newAssessment(), "D", "energy-label");
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const AssessmentProvider=({children})=>children;export const useAssessment=()=>({record:${JSON.stringify(record)},assessmentComplete:true});` });
  try {
    const { ConditionScoreField } = await modules.load("app/assessment.tsx");
    const { EnergyLabelField } = await modules.load("app/energy-label-field.tsx");
    const { Dashboard } = await modules.load("app/workspace.tsx");
    const condition = renderToStaticMarkup(h(ConditionScoreField, { value: 4, onChange() {} }));
    assert.match(condition, /select class="rating-select rating-tone-amber"/);
    assert.match(condition, />4 \(Moderate\)<\/option>/);
    const energy = renderToStaticMarkup(h(EnergyLabelField, { assessment: record, onChange() {}, onReviewIndividual() {} }));
    assert.match(energy, /select class="rating-select rating-tone-amber"/);
    const dashboard = renderToStaticMarkup(h(Dashboard, { state: { completed: [], detail: "compact", delivery: "auto" } }));
    assert.match(dashboard, /rating-badge rating-tone-amber" data-rating="energy"/);
    const { EnergyLabelBadge } = await modules.load("app/rating-badges.tsx");
    assert.match(renderToStaticMarkup(h(EnergyLabelBadge, { value: 0 })), /rating-tone-unknown/);
    assert.match(renderToStaticMarkup(h(EnergyLabelBadge, { value: 0 })), />0<\/span>/);
  } finally { modules.close(); }
});

test("PDF review carries typed rating metadata and colours only the rating within existing prose", async () => {
  const record = newAssessment();
  const preview = { document: { filename: "report.pdf", pageCount: 1, sha256: "f".repeat(64) }, model: "test", createdAt: "2026-12-05", extraction: {
    facts: [], components: [{ key: "roof", name: record.components[0].name, kind: "Roof", location: record.components[0].location, areaM2: 80, condition: 6, insulation: "", notes: "", page: 1, quote: "Roof condition 6" }], maintenance: [], energy: [], notes: [], properties: [{ componentKey: null, name: "Energy label", valueText: "B", valueNumber: null, unit: "", page: 1, quote: "Label B" }], warnings: [],
  } };
  const before = structuredClone(preview), candidates = importCandidates(record, preview);
  assert.deepEqual(candidates[0].rating, { kind: "condition", before: 4, after: 6 });
  assert.equal(candidates[1].comparisons.find(r => r.label === "Value").rating, "energy");
  const modules = uiModules();
  try {
    const { PdfProposals } = await modules.load("app/pdf-proposals.tsx");
    const html = renderToStaticMarkup(h(PdfProposals, { preview, candidates, checked: [], onChecked() {}, detail: "detailed", pdfUrl: "", saving: false, onApply() {}, onDismiss() {} }));
    assert.match(html, /rating-tone-red/); assert.match(html, /Condition 6 \(Very poor\)/); assert.match(html, /80 m²/);
    const { RatedText } = await modules.load("app/rating-badges.tsx");
    const label = renderToStaticMarkup(h(RatedText, { text: "Name: Energy label; Value: B; Unit: ", rating: candidates[1].rating, side: "after" }));
    assert.match(label, /rating-tone-green/); assert.match(label, /Name: Energy label; Value:/); assert.match(label, /Unit:/);
    const scoped = renderToStaticMarkup(h(RatedText, { text: "Name: Energy label apartment B; Value: B; Unit: ", rating: candidates[1].rating, side: "after" }));
    assert.match(scoped, /^Name: Energy label apartment B; Value: <span class="rating-badge/);
    const otherScale = renderToStaticMarkup(h(RatedText, { text: "Location: Condition 10 area · Condition 6", rating: candidates[0].rating, side: "after" }));
    assert.match(otherScale, /^Location: Condition 10 area/);
    assert.match(otherScale, /Condition 6 \(Very poor\)/);
  } finally { modules.close(); }
  assert.deepEqual(preview, before);
});
