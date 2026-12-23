import assert from "node:assert/strict";
import { after, test } from "node:test";
import { resolve } from "node:path";
import { createElement as h, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { importCandidates } from "../lib/mjop-import.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const modules = uiModules(); after(() => modules.close());
const { PdfProposals } = await modules.load("app/pdf-proposals.tsx");
const { OptionalFields } = await modules.load("app/optional-fields.tsx");
const { revealChat } = await modules.load("app/project-ui.tsx");
function elements(node, type) {
  if (Array.isArray(node)) return node.flatMap(item => elements(item, type));
  if (!isValidElement(node)) return [];
  return [...(node.type === type ? [node] : []), ...elements(node.props.children, type)];
}
function importFixture() {
  return { document: { filename: "report.pdf", pageCount: 2, sha256: "e".repeat(64) }, model: "test", createdAt: "2026-12-05T00:00:00Z", extraction: {
    facts: [1985, 1986].map(valueNumber => ({ field: "constructionYear", valueNumber, valueText: null, page: 1, quote: "Bouwjaar" })),
    components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: ["Verify the inspection date"],
  }, review: { skippedEntryCount: 3, skippedEntries: [{ section: 1, pages: [1], path: "facts[2]", field: "summary", stage: "schema", issues: [{ path: "facts[2].quote", code: "too_big", message: "Source quote is too long" }] }] } };
}

test("Quick view hides import notices while Detailed view retains their reasons and conflict information", () => {
  const preview = importFixture(), candidates = importCandidates(newAssessment(), preview);
  const props = { preview, candidates, checked: [], onChecked() {}, pdfUrl: "blob:pdf", saving: false, onApply() {}, onDismiss() {} };
  const quick = renderToStaticMarkup(h(PdfProposals, { ...props, detail: "compact" }));
  assert.doesNotMatch(quick, /skipped proposals|review-notice|proposal-conflicts|document checks?|Review alternatives|status sim/);
  assert.match(quick, /proposal-alternatives/); assert.match(quick, /Choose one/);
  const detailed = renderToStaticMarkup(h(PdfProposals, { ...props, detail: "detailed" }));
  assert.match(detailed, /3 skipped proposals/); assert.match(detailed, /Source quote is too long/);
  assert.match(detailed, /1 document check/); assert.match(detailed, /Review alternatives/);
});

test("Cancel import is available at both ends of the selection and never applies values", () => {
  const preview = importFixture(), before = structuredClone(preview), candidates = importCandidates(newAssessment(), preview);
  let cancelled = 0, applied = 0, tree;
  function Probe() { tree = PdfProposals({ preview, candidates, checked: [candidates[0].id], onChecked() {}, detail: "compact", pdfUrl: "", saving: false, onApply() { applied++; }, onDismiss() { cancelled++; } }); return tree; }
  const html = renderToStaticMarkup(h(Probe));
  const cancel = elements(tree, "button").filter(button => button.props.children === "Cancel import");
  assert.equal(cancel.length, 2);
  assert.ok(cancel.every(button => button.props.type === "button" && !button.props.disabled));
  cancel[0].props.onClick(); cancel[1].props.onClick();
  assert.equal(cancelled, 2); assert.equal(applied, 0); assert.deepEqual(preview, before);
  assert.ok(html.indexOf("Cancel import") < html.indexOf('class="proposal-list"'));
  assert.ok(html.lastIndexOf("Cancel import") > html.indexOf('class="proposal-list"'));
});

test("optional inputs stay closed without losing their current values", () => {
  const props = { title: "More component details", children: h("input", { defaultValue: "Recorded insulation", name: "insulation" }) };
  const quick = renderToStaticMarkup(h(OptionalFields, props));
  assert.match(quick, /<details class="optional-fields field-wide">/);
  assert.doesNotMatch(quick, / open/); assert.match(quick, /value="Recorded insulation"/);
});

test("parent navigation, timeline and assessment actions share one footer", async () => {
  const data = newAssessment(); data.building.address = "Teststraat 1"; data.building.floorAreaM2 = 1500;
  const isolated = uiModules({ [resolve("app/assessment-state.tsx")]: `const data=${JSON.stringify(data)};export function useAssessment(){return {record:data,draft:data,loading:false,saving:false,error:"",dirty:false,mjopAvailability:"no",setDraft(){},save(){},reload(){},discard(){},completeAssessment(){}};}` });
  try {
    const { BuildingAssessment } = await isolated.load("app/assessment.tsx");
    const html = renderToStaticMarkup(h(BuildingAssessment, { detail: "compact", assistant: h("div", { id: "chat-anchor" }, "Mr VvE") }));
    const heading = html.indexOf('class="view-heading"'), top = html.indexOf('id="building-record-tools"'), chat = html.indexOf('id="chat-anchor"'), form = html.indexOf('id="building-assessment-form"');
    assert.ok(heading >= 0 && heading < chat && chat < form && form < top);
    assert.match(html, /<footer class="task-footer"/);
    assert.match(html.slice(top), /aria-label="Project timeline"/);
    assert.match(html.slice(top), /form="building-assessment-form"/);
    assert.match(html, /class="secondary task-back" href="#workflow"/);
    assert.doesNotMatch(html, /class="step-navigation"|class="breadcrumb"/);
    assert.doesNotMatch(html, /building-record-tools-bottom/);
    assert.equal((html.match(/>Save building data<\/button>/g) ?? []).length, 1);
    assert.equal((html.match(/>Complete 1.3<\/button>/g) ?? []).length, 1);
    assert.doesNotMatch(html, /More building details/); assert.match(html, /value="1500"/);
    assert.ok(html.indexOf("Usable floor area") < html.indexOf('id="assessment-condition"'));
    assert.doesNotMatch(html, /Start with the building details/);
  } finally { isolated.close(); }
});

test("help scrolls the shared chat into view even while generation disables the input", () => {
  const previous = { document: globalThis.document, window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame };
  try {
    for (const [disabled, reduced] of [[true, false], [false, false], [true, true]]) {
      const frames = [], calls = [];
      const panel = { scrollIntoView: value => calls.push(["scroll", value]) };
      const input = { disabled, focus: value => calls.push(["input", value]) };
      const title = { focus: value => calls.push(["title", value]) };
      globalThis.document = { getElementById: id => ({ chat: { closest: () => panel }, "chat-input": input, "chat-title": title })[id] };
      globalThis.window = { matchMedia: () => ({ matches: reduced }) };
      globalThis.requestAnimationFrame = callback => frames.push(callback);
      revealChat(); frames.shift()(); frames.shift()();
      assert.deepEqual(calls[0], ["scroll", { block: "start", behavior: reduced ? "auto" : "smooth" }]);
      assert.deepEqual(calls[1], [disabled ? "title" : "input", { preventScroll: true }]);
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
});
