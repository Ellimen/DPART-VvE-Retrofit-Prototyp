import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment, parseAssessment } from "../lib/assessment-model.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { componentGroup, maintenanceGroup, newComponentInGroup, newMaintenanceInGroup, filterByGroup } from "../lib/assessment-groups.ts";
import { assessmentReadiness } from "../lib/assessment-readiness.ts";
import { assessmentTaskStatus, draftTaskSummary, noOpenTasks } from "../lib/task-context.ts";
import { createTaskGuidance } from "../lib/task-guidance.ts";
import { importCandidates, toggleImportCandidate } from "../lib/mjop-import.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-usability-"));
const modules = uiModules();
after(() => { modules.close(); assert.equal(dirname(resolve(directory)), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
const completeRecord = () => { const record = newAssessment(); record.building.address = "Teststraat 1"; return record; };
const request = data => new Request("http://localhost/api/guidance", { method: "POST", body: JSON.stringify({ view: "assessment", detail: "compact", completed: [], dirty: false, ...data }) });

test("explicit categories survive saving and reopening, and linked maintenance inherits them", () => {
  const path = join(directory, "categories.sqlite"); let db = openAssessmentDatabase(path);
  const record = completeRecord(); record.components[0].group = "grounds";
  record.maintenance[0].group = "interior";
  const saved = db.save(parseAssessment(record)); db.close(); db = openAssessmentDatabase(path);
  try {
    assert.deepEqual(db.read(), saved);
    assert.equal(componentGroup(db.read().components[0]), "grounds");
    assert.equal(maintenanceGroup(db.read().maintenance[0], db.read().components), "grounds");
    const standalone = { ...db.read().maintenance[0], componentId: "" };
    assert.equal(maintenanceGroup(standalone, []), "other");
    record.components[0].group = "not-a-category";
    assert.throws(() => parseAssessment(record), /category/);
  } finally { db.close(); }
});

test("existing databases acquire category columns without changing their building values or links", () => {
  const path = join(directory, "legacy.sqlite"); let db = openAssessmentDatabase(path);
  const saved = db.save(completeRecord()); db.close();
  const sql = new DatabaseSync(path);
  sql.exec("ALTER TABLE components DROP COLUMN category; ALTER TABLE maintenance DROP COLUMN category;"); sql.close();
  db = openAssessmentDatabase(path);
  try { assert.deepEqual(db.read(), saved); } finally { db.close(); }
});

test("new components inherit their category while new whole-building maintenance starts in Other", () => {
  for (const group of ["roof", "exterior", "interior", "installations", "structure", "grounds", "other"]) {
    const part = newComponentInGroup(group, "new-part"), work = newMaintenanceInGroup(group, "new-work");
    assert.equal(componentGroup(part), group);
    assert.equal(maintenanceGroup(work, []), "other");
    assert.equal(filterByGroup([part], group, componentGroup)[0].id, "new-part");
    assert.equal(filterByGroup([work], "other", row => maintenanceGroup(row, []))[0].id, "new-work");
  }
});

test("ready saved energy data cannot produce a new task, even when the model would invent one", async () => {
  process.env.VVE_DATABASE_PATH = join(directory, "ready.sqlite");
  const db = openAssessmentDatabase(); const record = completeRecord();
  record.building.assessmentSource = ""; record.components.forEach(row => row.source = ""); record.energy[0].source = "";
  db.save(record); db.setMjopAvailability("no"); db.close();
  const post = createTaskGuidance({ fetcher: async () => { throw Error("No model call is permitted for a ready step"); } });
  const response = await post(request());
  assert.equal(response.status, 200); assert.equal((await response.json()).todo, "All required information is saved. Choose Complete 1.3 to finish this task.");
  assert.equal(assessmentTaskStatus(assessmentReadiness(record), false, false), "All required information is saved. Choose Complete 1.3 to finish this task.");
});

test("a complete unsaved draft asks only to save, instead of repeating saved-data gaps", async () => {
  process.env.VVE_DATABASE_PATH = join(directory, "draft.sqlite");
  const db = openAssessmentDatabase(); try { db.setMjopAvailability("no"); } finally { db.close(); }
  const record = completeRecord();
  const post = createTaskGuidance({ fetcher: async () => { throw Error("Ready drafts do not require generation"); } });
  const response = await post(request({ dirty: true, draftSummary: draftTaskSummary(record) }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).todo, "Save building data in the bottom bar to keep your changes.");
});

test("large imported drafts retain valid completion context instead of cutting JSON mid-record", () => {
  const record = completeRecord();
  record.components = Array.from({ length: 100 }, (_, i) => ({ ...record.components[0], id: "component-" + i, name: "Long component name ".repeat(10), insulation: "x".repeat(4000), source: "y".repeat(4000) }));
  record.energy = Array.from({ length: 100 }, (_, i) => ({ ...record.energy[0], id: "energy-" + i, source: "z".repeat(4000) }));
  const text = draftTaskSummary(record), parsed = JSON.parse(text);
  assert.ok(text.length <= 12000);
  assert.deepEqual(parsed.completionChecks, JSON.parse(JSON.stringify(assessmentReadiness(record))));
  assert.equal(record.components.length, 100); assert.equal(record.energy.length, 100);
});

test("partial readings send only their real missing fields to the task generator", async () => {
  process.env.VVE_DATABASE_PATH = join(directory, "partial.sqlite");
  const db = openAssessmentDatabase(); const record = completeRecord(); record.energy[0].periodEnd = ""; db.save(record); db.setMjopAvailability("no"); db.close();
  let context;
  const post = createTaskGuidance({ fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    context = JSON.parse(JSON.parse(init.body).messages[1].content);
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ todo: "Add the period end to the existing reading in Energy." }) } });
  } });
  assert.equal((await post(request())).status, 200);
  assert.deepEqual(context.saved.completionChecks.find(check => check.id === "energy").missing, ["Period end"]);
  assert.deepEqual(context.saved.gaps, []);
});

test("category and component-link fields expose Grounds and the origin of the component list", async () => {
  const { CategoryField, ComponentSelect } = await modules.load("app/assessment.tsx");
  const category = renderToStaticMarkup(h(CategoryField, { value: "grounds", automatic: "other", onChange() {}, onAsk() {} }));
  assert.match(category, /value="grounds" selected=""/); assert.match(category, /Gardens, paving, fences/);
  const link = renderToStaticMarkup(h(ComponentSelect, { value: "roof", components: newAssessment().components, onChange() {}, onAsk() {} }));
  assert.match(link, /Applies to which component/); assert.match(link, /Main roof/);
  assert.match(link, /From this building&#x27;s components/); assert.match(link, /Ask Mr VvE/);
});

test("the parent Back action shares the fixed footer below the separate chat and assessment forms", async () => {
  const record = completeRecord();
  const isolated = uiModules({ [resolve("app/assessment-state.tsx")]: `const data=${JSON.stringify(record)};export function useAssessment(){return {record:data,draft:data,loading:false,saving:false,error:"",dirty:false,mjopAvailability:"no",setDraft(){},save(){},reload(){},discard(){},completeAssessment(){}};}` });
  try {
    const { BuildingAssessment } = await isolated.load("app/assessment.tsx");
    const { VveChat } = await isolated.load("app/chat.tsx");
    const { TaskAssistantCard } = await isolated.load("app/task-assistant.tsx");
    const html = renderToStaticMarkup(h(BuildingAssessment, { assistant: checks => h(TaskAssistantCard, { todo: noOpenTasks, settled: true, busy: false, error: "", disabled: false, onRefresh() {} }, checks, h(VveChat, { inline: true, hidden: false, expanded: false })) }));
    const toolbar = html.indexOf('id="building-record-tools"'), chat = html.indexOf('id="chat"'), form = html.indexOf('id="building-assessment-form"');
    assert.ok(toolbar >= 0 && chat < form && form < toolbar);
    assert.ok(html.lastIndexOf("</form>", toolbar) > form, "save controls stay outside the form and submit it by ID");
    assert.match(html.slice(toolbar), /aria-label="Project timeline"/);
    assert.ok(html.indexOf("</form>") < form, "the chat form ends before the assessment form begins");
    assert.doesNotMatch(html, /Review in 2.1.1|task-assistant-question|Ready to complete/);
    assert.match(html, /form="building-assessment-form"/);
    assert.match(html, /class="secondary task-back" href="#workflow"/);
    assert.doesNotMatch(html, /step-navigation|Previous.*1\.2|class="breadcrumb"/);
  } finally { isolated.close(); }
});

test("conflicting property values stay adjacent and exclusive; Quick view omits review prose and sources", async () => {
  const { PdfProposals } = await modules.load("app/pdf-proposals.tsx");
  const preview = { document: { filename: "report.pdf", pageCount: 2, sha256: "f".repeat(64) }, model: "test", createdAt: "2026-12-05T00:00:00Z", extraction: { facts: [
    { field: "assessmentDate", valueText: "2018-12-05", valueNumber: null, page: 1, quote: "Date one" },
    { field: "name", valueText: "Other name", valueNumber: null, page: 1, quote: "Name" },
    { field: "assessmentDate", valueText: "2018-11-29", valueNumber: null, page: 2, quote: "Date two" },
  ], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] } };
  const candidates = importCandidates(completeRecord(), preview);
  const props = { preview, candidates, checked: [], onChecked() {}, pdfUrl: "blob:pdf", saving: false, onApply() {}, onDismiss() {} };
  const quick = renderToStaticMarkup(h(PdfProposals, { ...props, detail: "compact" }));
  assert.ok(quick.indexOf("2018-12-05") < quick.indexOf("2018-11-29") && quick.indexOf("2018-11-29") < quick.indexOf("Other name"));
  assert.match(quick, /proposal-alternatives/); assert.doesNotMatch(quick, /If selected|Compare fields|proposal-evidence|list-pager/);
  assert.deepEqual(toggleImportCandidate(["facts-0"], candidates, "facts-2", true), ["facts-2"]);
  const detailed = renderToStaticMarkup(h(PdfProposals, { ...props, detail: "detailed" }));
  assert.match(detailed, /Compare fields/); assert.match(detailed, /Value and sources/);
});

test("the dynamic chat and root layout opt out of DOM-changing page translation", async () => {
  const { VveChat } = await modules.load("app/chat.tsx");
  const chat = renderToStaticMarkup(h(VveChat, { inline: true, hidden: false, expanded: false }));
  assert.match(chat, /id="chat" translate="no"/); assert.match(chat, /id="chat-log"[^>]*hidden=""/);
  const layoutPath = resolve("app/layout.tsx"), code = readFileSync(layoutPath, "utf8").replace(/^import ".+\.css";\r?\n/gm, "");
  const isolated = uiModules({ [layoutPath]: code });
  try {
    const { default: RootLayout } = await isolated.load("app/layout.tsx");
    const html = renderToStaticMarkup(h(RootLayout, null, h("p", null, "Workspace")));
    assert.match(html, /<html lang="en" translate="no" class="notranslate"/);
  } finally { isolated.close(); }
});
