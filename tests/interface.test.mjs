import assert from "node:assert/strict";
import { test, after } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { listWindow } from "../lib/list-view.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { importCandidates, toggleImportCandidate, applyMjopImport } from "../lib/mjop-import.ts";
import { uiModules } from "./helpers/render-ui.mjs";
import { phases } from "../app/prototype.ts";
const modules = uiModules(); after(() => modules.close());
const { PdfProposals } = await modules.load("app/pdf-proposals.tsx");
const { RecordList } = await modules.load("app/record-list.tsx");
const { Workflow } = await modules.load("app/workspace.tsx");
const { AssessmentProvider } = await modules.load("app/assessment-state.tsx");
function preview(count = 25) {
  return { document: { filename: "report.pdf", pageCount: 2, sha256: "f".repeat(64) }, model: "test", createdAt: "2026-12-03T00:00:00Z", extraction: { facts: [], components: [], maintenance: Array.from({ length: count }, (_, i) => ({ componentKey: null, action: "Action " + (i + 1), year: 2030, cost: i, costBasis: "Unspecified", cycleYears: null, page: 1, quote: "Roof work" })), energy: [], notes: [], properties: [], warnings: ["Check the cost columns"] } };
}
function renderPreview(data, detail = "compact", checked) {
  const candidates = importCandidates(newAssessment(), data);
  return renderToStaticMarkup(h(PdfProposals, { preview: data, candidates, checked: checked ?? candidates.filter(r => r.selected).map(r => r.id), detail, pdfUrl: "blob:pdf", saving: false, onApply() {}, onDismiss() {}, onChecked() {} }));
}

test("search and pagination preserve every record and clamp pages after filtering or removal", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: "row-" + i, name: "Roof " + i }));
  const original = structuredClone(rows), collected = [];
  for (let page = 0; page < 4; page++) { const result = listWindow(rows, "", page, 8, r => r.name); collected.push(...result.items.map(r => r.id)); }
  assert.deepEqual(collected, rows.map(r => r.id));
  const filtered = listWindow(rows, "ROOF 24", 3, 8, r => r.name); assert.equal(filtered.page, 0); assert.equal(filtered.items[0].id, "row-24");
  assert.equal(listWindow([], "", 9, 8, r => r.name).start, 0);
  assert.equal(listWindow(rows.slice(0, 3), "", 3, 8, r => r.name).end, 3);
  assert.deepEqual(rows, original);
});

test("PDF review shows every proposal, keeps quick mode concise and retains the selected count", () => {
  const data = preview(), quick = renderPreview(data), detailed = renderPreview(data, "detailed");
  assert.equal((quick.match(/class="import-candidate/g) ?? []).length, 25);
  assert.equal((detailed.match(/class="import-candidate/g) ?? []).length, 25);
  assert.match(quick, /25 of 25 selected/); assert.doesNotMatch(quick, /list-pager|Page \d+ of/);
  assert.ok(!quick.includes('class="proposal-evidence" open'));
  assert.doesNotMatch(detailed, /class="proposal-evidence" open/);
  assert.doesNotMatch(quick, /document check|skipped proposals|review-notice/); assert.match(detailed, /1 document check/); assert.ok(!quick.includes('class="review-notice" open'));
  assert.ok(!quick.includes("Start a new building"));
  assert.match(quick, /Apply 25 selected/); assert.match(quick, /Save building data afterwards/);
});

test("selection survives category/page changes and applies only explicit replacements to the existing draft", () => {
  const data = preview(); data.extraction.facts = [{ field: "name", valueText: "Imported name", valueNumber: null, page: 1, quote: "Imported name" }];
  const current = newAssessment(), candidates = importCandidates(current, data);
  let selected = ["maintenance-0", "maintenance-24"];
  listWindow(candidates.filter(r => r.section === "Maintenance"), "", 3, 8, r => r.title);
  selected = toggleImportCandidate(selected, candidates, "facts-0", true);
  const draft = applyMjopImport(current, data, selected);
  assert.equal(draft.building.name, "Imported name"); assert.equal(draft.building.city, current.building.city);
  assert.equal(draft.maintenance.length, current.maintenance.length + 2);
  assert.equal(draft.components.length, current.components.length); assert.equal(current.building.name, "VvE Den Hof");
});

test("Detailed review retains conflict and skipped notices, with no alternatives preselected", () => {
  const data = preview(0); data.extraction.facts = [1985, 1986].map(valueNumber => ({ field: "constructionYear", valueText: null, valueNumber, page: 1, quote: "Bouwjaar" }));
  data.review = { skippedEntryCount: 12, skippedEntries: Array.from({ length: 12 }, () => ({ section: 1, pages: [1,2], path: "facts[2]", field: "summary", stage: "schema", issues: [{ path: "facts[2].quote", code: "too_big", message: "The source quote exceeds 240 characters." }] })) };
  const html = renderPreview(data, "detailed");
  const quick = renderPreview(data);
  assert.doesNotMatch(quick, /skipped proposals|Review alternatives|proposal-conflicts|document checks/);
  assert.match(html, /12 skipped proposals/); assert.match(html, /1 building field has/); assert.match(html, /Review alternatives/); assert.match(html, /0 of 2 selected/);
  assert.equal((html.match(/source quote exceeds/g) ?? []).length, 12, "skipped details remain in one continuous list");
  assert.ok(!html.includes('type="checkbox" checked'));
});

test("large saved-record lists show every record in either detail setting", () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: String(i), name: "Roof " + i }));
  for (const [detailed, count] of [[false, 100], [true, 100]]) {
    const html = renderToStaticMarkup(h(RecordList, { rows, detailed, label: "Components", describe: r => r.name, children: r => h("article", { key: r.id }, r.name) }));
    assert.equal((html.match(/<article>/g) ?? []).length, count); assert.doesNotMatch(html, /list-pager|Page \d+ of/); assert.match(html, /Search Components/);
  }
});

test("workflow phases expose both numbered labels and icons alongside colour hooks", () => {
  const html = renderToStaticMarkup(h(AssessmentProvider, null, h(Workflow, { completed: [] })));
  for (let phase = 1; phase <= 4; phase++) { assert.match(html, new RegExp('data-phase="' + phase + '"')); assert.match(html, new RegExp('Phase ' + phase)); }
  assert.equal((html.match(/class="phase-label"/g) ?? []).length, 4);
  assert.match(html, /Onboarding/); assert.match(html, /Transaction/);
  assert.equal((html.match(/class="workflow-task-link"/g) ?? []).length, 1);
  assert.match(html, /class="workflow-study-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="workflow-study-steps"/);
  for (const id of ["1.1", "1.2", "D1"]) assert.ok(html.includes('aria-label="' + id + ' completed"'));
  assert.equal((html.match(/class="workflow-completed"/g) ?? []).length, 3);
  assert.ok(!html.includes("Add or edit building data"));
  assert.ok(html.includes('class="workflow-task-link" href="#assessment"'));
  assert.doesNotMatch(html, /href="#feasibility"/);
  assert.doesNotMatch(html, /<ol class="workflow-substeps"/);
  const phaseBodies = [...html.matchAll(/<article class="phase(?: active)?"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.equal(phaseBodies.length, phases.length);
  for (const [index, [, body]] of phaseBodies.entries()) {
    assert.equal((body.match(/flow-arrow workflow-step-connector/g) ?? []).length, phases[index].steps.length - 1);
    let previous = -1;
    for (const step of phases[index].steps) {
      const position = body.indexOf('class="step-id">' + step.id + '</span>');
      assert.ok(position > previous, step.id + " retains its workflow order"); previous = position;
    }
  }
  assert.equal((html.match(/flow-arrow phase-connector/g) ?? []).length, phases.length - 1);
  assert.match(html, /Owners&#x27; vote/);
  assert.match(html, /Formal approval vote/);
  assert.match(html, /Budget decision \/ approval vote if needed/);
  assert.doesNotMatch(html, /workflow-legend|Votes and optional steps/);
  const voteMarkers = [...html.matchAll(/<span class="workflow-kind marker (decision|mixed|approval)">([\s\S]*?)<\/span>/g)];
  assert.equal(voteMarkers.length, 4);
  for (const [, , label] of voteMarkers) {
    assert.match(label, /<svg[^>]*aria-hidden="true"/);
    assert.match(label, /m8 3 10 5-4 8-10-5 4-8Z/, "the original ballot icon appears on the task");
  }
  assert.doesNotMatch(html, /Intermediate decision/);
  assert.deepEqual(phases[1].steps.map(step => step.id), ["2.1", "D2", "2.2", "2.3", "D3", "2.4"]);
  assert.deepEqual(phases[2].steps.map(step => step.id), ["3.1", "3.2", "3.3", "3.4"]);
  assert.doesNotMatch(html, /data-workflow-step="C[12]"/);
  for (const id of ["2.2", "3.4"]) {
    const body = html.match(new RegExp('<li data-workflow-step="' + id.replace('.', '\\.') + '"[^>]*>([\\s\\S]*?)</li>'))[1];
    assert.match(body, /class="workflow-kind marker conditional">If applicable<\/span>/);
    assert.match(body, /If applicable/);
  }
});


test("assessment and saved review honour Quick view with real building data and expose the existing-record save flow", async () => {
  const data = newAssessment();
  const mock = `const data = ${JSON.stringify(data)}; export function useAssessment() { return { draft:data, record:data, loading:false, saving:false, error:"", savedMessage:"", dirty:false, setDraft(){}, save(){}, reload(){}, discard(){} }; }`;
  const isolated = uiModules({ [resolve("app/assessment-state.tsx")]: mock });
  try {
    const { BuildingAssessment, BuildingReview } = await isolated.load("app/assessment.tsx");
    const quick = renderToStaticMarkup(h(BuildingAssessment, { detail: "compact" }));
    const detailed = renderToStaticMarkup(h(BuildingAssessment, { detail: "detailed" }));
    assert.match(quick, /data-phase="1"/); assert.match(quick, /id="building-record-tools"/); assert.match(quick, /Save building data/);
    assert.ok(!quick.includes('class="building-group" open'));
    assert.equal((detailed.match(/class="building-group" open=""/g) ?? []).length, 0);
    for (const html of [quick, detailed]) {
      assert.doesNotMatch(html, /More building details/);
      assert.doesNotMatch(html, /<details[^>]*\sopen(?:[=>\s])/);
      assert.match(html, /import-disclosure-arrow/);
    }
    for (const html of [quick, detailed]) assert.match(html, /<details class="card mjop-import" aria-labelledby="mjop-import-title">/);
    assert.doesNotMatch(quick, /Choose a PDF, review the extracted information/);
    assert.match(detailed, /Choose a PDF, review the extracted information/);
    for (const html of [quick, detailed]) { assert.ok(!html.includes("Set up the local model")); assert.ok(!html.includes("ollama pull")); assert.ok(!html.includes("Start a new building")); }
    const review = renderToStaticMarkup(h(BuildingReview, { detail: "compact", initialSection: "components", initialGroup: "all" }));
    assert.match(review, /Information to check/); assert.ok(!review.includes('class="reading-group" open'));
    assert.match(review, /Components and their maintenance/); assert.match(review, /Replace roof covering/); assert.match(review, /<details class="summary-source">/);
    assert.doesNotMatch(review, /<details class="summary-source"[^>]* open/);
  } finally { isolated.close(); }
});
