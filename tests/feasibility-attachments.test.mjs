import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { DatabaseSync } from "node:sqlite";
import { PDFDocument } from "pdf-lib";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { newScenario } from "../lib/feasibility-model.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { proposeFeasibilityChanges, saveFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { sourceNumbers } from "../lib/chat-change-evidence.ts";
import { uploadChatDocument } from "../lib/chat-documents.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines } from "../lib/chat-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const model = { model: "qwen3:14b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const options = [["S0 Gas boiler renewal", 98050], ["S1 Hybrid heating", 175200], ["S2 Roof hybrid and PV", 345122], ["S3 Envelope electric and PV", 604802]];
const rows = options.map(([name, amount]) => `${name}: Gross capital budget EUR ${amount}`);
const text = "Fictional study, 2027 prices including VAT.\n" + rows.join("\n");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=", "base64");
const reply = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });
const signal = () => new AbortController().signal;
const messages = (attachment, content = "use these scenarios") => [{ role: "user", content, attachments: [attachment] }];
const proof = (field, source, quote) => ({ field, source, quote });

async function fixture(run) {
  const directory = mkdtempSync(join(tmpdir(), "vve-study-attachments-")), previous = process.env.VVE_DATABASE_PATH;
  process.env.VVE_DATABASE_PATH = join(directory, "demo.sqlite");
  try {
    const db = openAssessmentDatabase();
    try { const data = newAssessment(); data.building.name = "Parkhof Bloei"; data.building.address = "Teststraat 1"; db.save(data); } finally { db.close(); }
    await run();
  } finally {
    if (previous === undefined) delete process.env.VVE_DATABASE_PATH; else process.env.VVE_DATABASE_PATH = previous;
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep)); rmSync(directory, { recursive: true, force: true });
  }
}
function study() { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } }
function seed() { const db = openFeasibilityDatabase(); try { const current = db.read(); return db.save(current.revision, current.buildingRevision, { ...current.data, scenarios: [{ ...newScenario("hybrid"), title: options[1][0], measures: "Hybrid shared heating" }] }); } finally { db.close(); } }
function archive(name, content) { const db = openKnowledge(); try { const id = "doc-" + Buffer.from(name).toString("hex").padEnd(64, "0").slice(0, 64); db.put(id, name, content, "document"); return { name, documentId: id, text: content.slice(0, 2000), truncated: content.length > 2000 }; } finally { db.close(); } }
async function upload(extension) {
  let bytes;
  if (extension === "pdf") { const pdf = await PDFDocument.create(); pdf.addPage().drawText(text, { x: 25, y: 700, size: 10 }); bytes = await pdf.save(); }
  else if (extension === "docx") bytes = zipSync({ "word/document.xml": strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text.split("\n").map(line => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`) });
  else if (extension === "xlsx") bytes = zipSync({
    "xl/workbook.xml": strToU8('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Scenarios" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((line, index) => `<row r="${index + 1}"><c r="A${index + 1}" t="inlineStr"><is><t>${line}</t></is></c></row>`).join("")}</sheetData></worksheet>`),
  });
  else bytes = png;
  const response = await uploadChatDocument(new Request("http://localhost/api/chat/attachments", { method: "POST", headers: { "X-Chat-Document-Name": "Scenarios." + extension }, body: bytes }), { fetcher: async (url, init) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:11434\/api\//);
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion", "vision"], model_info: { "qwen.context_length": 32768 } });
    assert.ok(JSON.parse(init.body).messages.at(-1).images.length); return Response.json({ done: true, done_reason: "stop", message: { content: text } });
  } });
  assert.equal(response.status, 200, await response.clone().text()); return response.json();
}
function additions(source) { return options.map(([title, amount], index) => ({ action: "addScenario", title, measures: "Use the documented renovation package for " + title, componentIds: [], initial: { costLow: amount, costHigh: amount, costBasis: "Total investment", estimateNote: "Fictional estimate; 2027 prices including VAT." }, evidence: [proof("scenario", source, rows[index]), proof("costLow", source, rows[index]), proof("costHigh", source, rows[index])] })); }

test("Ollama receives full uploaded PDF, Word, Excel and image content and prepares all four scenarios with costs", async () => {
  for (const extension of ["pdf", "docx", "xlsx", "png"]) await fixture(async () => {
    const attachment = await upload(extension), before = study();
    const preview = await proposeFeasibilityChanges(model, messages(attachment), "feasibility-2", signal(), { fetcher: async (url, init) => {
      assert.equal(url, model.baseUrl + "/api/chat");
      const request = JSON.parse(init.body), context = JSON.parse(request.messages[1].content);
      const source = context.sources.find(row => row.id === attachment.documentId);
      for (const row of rows) assert.ok(source.text.includes(row), "all scenario/cost rows reach the planner");
      assert.equal(source.complete, true); assert.equal(source.image, extension === "png");
      assert.match(request.messages[0].content, /Word documents, Excel worksheets and images/);
      const passage = source.text.match(/\[(p\d+)\]/)[1];
      return reply(additions(source.id).map(op => ({ ...op, evidence: op.evidence.map(proof => ({ field: proof.field, passage })) })));
    } });
    assert.equal(preview.changes.length, 4); assert.deepEqual(study(), before);
    assert.match(preview.changes[1].after, /175200/); assert.match(preview.changes[1].after, /Total investment/);
    assert.match(preview.changes[1].source, new RegExp(extension));
    const saved = saveFeasibilityChanges(preview.id, [0, 1, 2, 3]);
    assert.equal(saved.data.scenarios.length, 4);
    assert.deepEqual(saved.data.scenarios.map(row => row.costLow), options.map(([, amount]) => amount));
    assert.ok(saved.data.scenarios.every(row => row.costBasis === "Total investment" && row.costLow === row.costHigh && row.technicalStatus === "Not checked"));
    assert.match(saved.data.scenarios[0].source, new RegExp("Scenarios\\." + extension));
    if (extension === "png") assert.match(saved.data.scenarios[0].estimateNote, /Automatically read image/);
    assert.deepEqual(saved.completed, []);
  });
});

test("2.1.4 copies attachment figures into existing scenarios, including old documents outside recent messages", async () => fixture(async () => {
  seed(); const attachment = archive("Budget.docx", "Preface\n" + "Unrelated background. ".repeat(900) + "\n" + rows[1] + "\nEnd");
  assert.ok(!attachment.text.includes("175200"));
  const ops = ["costLow", "costHigh"].map(field => ({ action: "setScenario", id: "hybrid", field, value: 175200, evidence: [proof(field, attachment.documentId, rows[1])] }));
  const preview = await proposeFeasibilityChanges(model, [{ role: "user", content: "Use the costs from the earlier uploaded budget." }], "feasibility-4", signal(), { evidence: { documentIds: [attachment.documentId] }, fetcher: async (_, init) => {
    assert.ok(JSON.parse(JSON.parse(init.body).messages[1].content).sources.some(source => source.text.includes(rows[1]))); return reply(ops);
  } });
  const otherStep = await proposeFeasibilityChanges(model, [{ role: "user", content: "Copy the costs from Budget.docx to this scenario." }], "feasibility-4", signal(), { evidence: { retrieved: [{ id: attachment.documentId + "-full-text", title: attachment.name, text: rows[1], kind: "document" }] }, fetcher: async (_, init) => {
    assert.ok(JSON.parse(JSON.parse(init.body).messages[1].content).sources.some(source => source.id === attachment.documentId && source.text.includes(rows[1]))); return reply(ops);
  } });
  assert.equal(otherStep.changes.length, 2, "project document evidence also works in a different step conversation");
  const saved = saveFeasibilityChanges(preview.id, [0, 1]);
  assert.equal(saved.data.scenarios[0].costLow, 175200); assert.equal(saved.data.scenarios[0].costBasis, "Total investment");
  assert.match(saved.data.scenarios[0].source, /Budget\.docx/);
}));

test("unverifiable prices, uncertain image readings and money entered as kWh are rejected without writes", async () => fixture(async () => {
  seed(); const attachment = archive("Budget.png", rows[1] + "\nAnnual energy cost EUR 1200\nUnreadable estimate 9999 [uncertain]\nGas volume 32400 m3");
  const cases = [
    { field: "costLow", value: 8888, quote: rows[1] },
    { field: "costLow", value: 175200, quote: "Invented quotation EUR 175200" },
    { field: "costLow", value: 9999, quote: "Unreadable estimate 9999 [uncertain]" },
    { field: "savingsLow", value: 1200, quote: "Annual energy cost EUR 1200" },
  ];
  const before = study();
  for (const row of cases) await assert.rejects(() => proposeFeasibilityChanges(model, messages(attachment, "Copy the figures"), "feasibility-4", signal(), { fetcher: async () => reply([{ action: "setScenario", id: "hybrid", field: row.field, value: row.value, evidence: [proof(row.field, attachment.documentId, row.quote)] }]) }));
  await assert.rejects(() => proposeFeasibilityChanges(model, messages(attachment, "Copy the energy baseline"), "feasibility-4", signal(), { fetcher: async () => reply([{ action: "setStudy", field: "baselineKwh", value: 32400, evidence: [proof("baselineKwh", attachment.documentId, "Gas volume 32400 m3")] }]) }));
  assert.deepEqual(study(), before);
  assert.ok(sourceNumbers("EUR 175.200,50; EUR 175,200.50; EUR 175 200; EUR 0").includes(175200.5));
  assert.ok(sourceNumbers("EUR 175.200,50; EUR 175,200.50; EUR 175 200; EUR 0").includes(175200));
}));

test("the real step-chat passes attachment evidence to the Ollama planner and emits a review card", async () => fixture(async () => {
  const attachment = archive("Scenarios.xlsx", text);
  const handlers = createChatHandlers({ retrieve: () => [], fetcher: async (url, init) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:11434\/api\//);
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    const task = JSON.parse(JSON.parse(init.body).messages[1].content); assert.ok(task.sources.some(source => source.id === attachment.documentId));
    return reply(additions(attachment.documentId));
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: messages(attachment), prepareChanges: true, context: { view: "feasibility-2", mode: "step", detail: "compact" } }) }));
  assert.equal(response.status, 200); const events = []; for await (const event of jsonLines(response.body)) events.push(event);
  assert.match(events.find(event => event.type === "done").changeId, /^study-change-/);
  assert.doesNotMatch(events.find(event => event.type === "done").notice ?? "", /could not be prepared/);
  assert.equal(study().data.scenarios.length, 0);
}));

test("total investment basis persists across reopen and is visible in the 2.1.4 editor and comparison", async () => fixture(async () => {
  seed(); const db = openFeasibilityDatabase(); let saved;
  try { const current = db.read(); current.data.scenarios[0] = { ...current.data.scenarios[0], costBasis: "Total investment", costLow: 175200, costHigh: 175200 }; saved = db.save(current.revision, current.buildingRevision, current.data); } finally { db.close(); }
  assert.equal(study().data.scenarios[0].costBasis, "Total investment");
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(newAssessment())},dirty:false,assessmentComplete:true});`, [resolve("app/feasibility-state.tsx")]: `export const useFeasibility=()=>({draft:${JSON.stringify(saved.data)},completed:[],dirty:false,loading:false,saving:false});` });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-4", state: { completed: [], detail: "compact", delivery: "auto" } }));
    assert.match(html, /Total investment/); assert.match(html, /Investment basis/); assert.match(html, /value="175200"/);
  } finally { modules.close(); }
}));

test("existing saved scenarios migrate with their original additional-investment basis and figures", async () => fixture(async () => {
  seed(); const sql = new DatabaseSync(process.env.VVE_DATABASE_PATH);
  try { sql.exec("UPDATE feasibility_scenarios SET cost_low=12000,cost_high=15000"); sql.exec("ALTER TABLE feasibility_scenarios DROP COLUMN cost_basis"); } finally { sql.close(); }
  const reopened = study().data.scenarios[0];
  assert.equal(reopened.costBasis, "Additional investment"); assert.equal(reopened.costLow, 12000); assert.equal(reopened.costHigh, 15000);
}));
