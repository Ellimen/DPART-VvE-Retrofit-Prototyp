import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { newAssessment } from "../lib/assessment-model.ts";
import { applyMjopImport, importCandidates } from "../lib/mjop-import.ts";
import { parseMjopExtraction } from "../lib/mjop-schema.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";

const extraction = () => ({
  facts: [
    { field: "name", valueText: "VvE Example", valueNumber: null, page: 1, quote: "VvE Example" },
    { field: "constructionYear", valueText: null, valueNumber: 1990, page: 1, quote: "Bouwjaar 1990" },
    { field: "address", valueText: "Example street 1", valueNumber: null, page: 1, quote: "Example street 1" },
    { field: "maintenancePlan", valueText: "MJOP", valueNumber: null, page: 1, quote: "Meerjarenonderhoudsplan" },
  ],
  components: [
    { key: "roof", name: "Garage roof", kind: "Roof", location: "Garage", areaM2: 80, condition: 3, insulation: "Unknown", notes: "Check roof access", page: 2, quote: "Garage dak 80 m2 conditie 3" },
  ],
  maintenance: [{ componentKey: "roof", action: "Replace garage roof", year: 2030, cost: 10000, costBasis: "Excluding VAT", cycleYears: 20, page: 2, quote: "Garage dak vervangen 2030 10000 excl. btw" }],
  energy: [],
  notes: [{ componentKey: "roof", text: "Roof access through apartment 12", page: 2, quote: "Toegang dak via appartement 12" }],
  properties: [{ componentKey: "roof", name: "Courtyard width", valueText: null, valueNumber: 1.8, unit: "m", page: 2, quote: "Doorgang 1,8 m" }],
  warnings: ["No actual energy consumption is reported."],
});
const preview = () => ({ document: { filename: "example.pdf", sha256: "a".repeat(64), pageCount: 2 }, extraction: extraction(), model: "test-model", createdAt: "2026-12-02T00:00:00Z" });
const all = (a, p, fresh = false) => importCandidates(a, p, fresh).map((r) => r.id);

test("import proposes existing building values without selecting replacements", () => {
  const a = newAssessment(), p = preview(), candidates = importCandidates(a, p);
  assert.equal(candidates.find((r) => r.id === "facts-0").selected, false);
  assert.equal(candidates.find((r) => r.id === "facts-2").selected, true);
  assert.equal(candidates.find((r) => r.id === "components-0").selected, true);
  const merged = applyMjopImport(a, p, candidates.filter((r) => r.selected).map((r) => r.id));
  assert.equal(merged.building.name, a.building.name);
  assert.equal(merged.building.constructionYear, a.building.constructionYear);
  assert.equal(merged.building.address, "Example street 1");
  assert.equal(merged.energy[0].amount, 240);
  assert.equal(a.components.length, 3);
  assert.equal(merged.components.length, 4);
  const roof = merged.components.find((r) => r.name === "Garage roof");
  assert.equal(merged.maintenance.find((r) => r.action === "Replace garage roof").componentId, roof.id);
  assert.ok(merged.maintenance.at(-1).source.includes("Excluding VAT"));
  assert.ok(merged.components.at(-1).source.includes("example.pdf, PDF p. 2"));
});

test("explicitly selected conflicts replace values while absent values stay unchanged", () => {
  const a = newAssessment();
  const result = applyMjopImport(a, preview(), ["facts-0", "facts-1"]);
  assert.equal(result.building.name, "VvE Example");
  assert.equal(result.building.constructionYear, 1990);
  assert.equal(result.building.homes, 24);
  assert.equal(result.components.length, 3);
  assert.ok(result.notes.some((r) => r.text === "Building name: VvE Example" && r.source.includes("PDF p. 1")));
});

test("starting a new record clears unselected example values only in the new draft", () => {
  const a = newAssessment(), p = preview();
  const result = applyMjopImport(a, p, all(a, p, true), true);
  assert.equal(result.building.id, a.building.id);
  assert.equal(result.building.revision, a.building.revision);
  assert.equal(result.building.name, "VvE Example");
  assert.equal(result.building.homes, null);
  assert.equal(result.building.energyAdvice, "");
  assert.equal(result.energy.length, 0);
  assert.equal(result.components.length, 1);
  assert.equal(result.maintenance.length, 1);
  assert.equal(a.components.length, 3);
});

test("selected dependent records include their required new component", () => {
  const a = newAssessment(), p = preview();
  const result = applyMjopImport(a, p, ["maintenance-0", "notes-0", "properties-0"]);
  const component = result.components.find(row => row.name === "Garage roof");
  assert.ok(component);
  assert.equal(result.maintenance.at(-1).componentId, component.id);
  assert.equal(result.notes.at(-1).componentId, component.id);
  assert.equal(result.properties.at(-1).componentId, component.id);
});

test("matching components preserve populated values and repeated imports avoid duplicate rows", () => {
  const a = newAssessment(), p = preview();
  a.components.push({ id: "garage", name: "Garage roof", kind: "Roof", location: "Garage", areaM2: 99, condition: null, insulation: "Existing insulation", source: "Existing survey", status: "Documented", notes: "" });
  const first = applyMjopImport(a, p, all(a, p));
  const component = first.components.find((r) => r.id === "garage");
  assert.equal(component.areaM2, 99);
  assert.equal(component.condition, 3);
  assert.equal(component.insulation, "Existing insulation");
  assert.equal(component.status, "To check");
  assert.ok(component.source.includes("Existing survey"));
  const again = applyMjopImport(first, p, all(first, p));
  for (const list of ["components", "maintenance", "energy", "notes", "properties"]) assert.equal(again[list].length, first[list].length);
});

test("schema rejects unsupported fields, invented page numbers, wrong types and references", () => {
  const changes = [
    (e) => { e.facts[0].field = "revision"; },
    (e) => { e.facts[0].page = 3; },
    (e) => { e.facts[0].valueNumber = 3; },
    (e) => { e.facts[1].valueNumber = 1990.5; },
    (e) => { e.components.push(e.components[0]); },
    (e) => { e.components[0].condition = 8; },
    (e) => { e.maintenance[0].componentKey = "missing"; },
    (e) => { e.properties[0].valueText = "also text"; },
  ];
  for (const change of changes) { const data = extraction(); change(data); assert.throws(() => parseMjopExtraction(data, 2)); }
});

async function pdfBytes(pageCount = 2) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) pdf.addPage().drawText("MJOP example page " + (i + 1));
  return pdf.save();
}
function upload(bytes, filename = "example.pdf", headers = {}) {
  const form = new FormData(); form.append("file", new File([bytes], filename, { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body: form, headers });
}
function response(data, status = "completed") {
  return Response.json({ status, output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(data) }] }] });
}

test("PDF analysis sends a schema and inline PDF, and returns a validated preview without saving", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ provider: "openai", apiKey: "test-secret", model: "test-model", fetcher: async (url, options) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer test-secret");
    const body = JSON.parse(options.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.text.format.schema.additionalProperties, false);
    assert.ok(body.input[0].content[0].file_data.startsWith("data:application/pdf;base64,"));
    return response(extraction());
  } });
  const config = await (await handlers.GET()).json();
  assert.equal(config.configured, true);
  assert.ok(!JSON.stringify(config).includes("test-secret"));
  const result = await handlers.POST(upload(await pdfBytes()));
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.document.pageCount, 2);
  assert.match(data.document.sha256, /^[a-f0-9]{64}$/);
  assert.equal(data.extraction.components[0].areaM2, 80);
  assert.equal(data.model, "test-model");
  assert.equal(calls, 1);
});

test("invalid documents, excessive size/pages and cross-site requests never call the model", async () => {
  const handlers = createMjopImportHandlers({ provider: "openai", apiKey: "test", fetcher: async () => { throw new Error("must not call"); } });
  assert.equal((await handlers.POST(upload(new Uint8Array([1, 2]), "bad.txt"))).status, 400);
  assert.equal((await handlers.POST(upload(new Uint8Array([1, 2])))).status, 400);
  assert.equal((await handlers.POST(upload(new Uint8Array()))).status, 413);
  assert.equal((await handlers.POST(upload(new Uint8Array(10 * 1024 * 1024 + 1)))).status, 413);
  assert.equal((await handlers.POST(upload(await pdfBytes(81)))).status, 413);
  assert.equal((await handlers.POST(upload(await pdfBytes(), "example.pdf", { "sec-fetch-site": "cross-site" }))).status, 403);
});

test("missing API credentials are reported without accepting a paid request", async () => {
  const handlers = createMjopImportHandlers({ provider: "openai", apiKey: "", fetcher: async () => { throw new Error("must not call"); } });
  assert.equal((await (await handlers.GET()).json()).configured, false);
  assert.equal((await handlers.POST(upload(await pdfBytes()))).status, 503);
});

test("invalid proposal is omitted while malformed or incomplete cloud responses fail", async () => {
  const bytes = await pdfBytes();
  for (const value of ["bad JSON", "bad schema", "bad page", "partial", "refusal"]) {
    const handlers = createMjopImportHandlers({ provider: "openai", apiKey: "test", fetcher: async () => {
      if (value === "bad JSON") return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "not JSON" }] }] });
      if (value === "bad schema") return response({ arbitrary: "data" });
      if (value === "bad page") { const data = extraction(); data.facts[0].page = 3; return response(data); }
      if (value === "refusal") return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "refusal" }] }] });
      return response(extraction(), "incomplete");
    } });
    const result = await handlers.POST(upload(bytes));
    if (value === "bad page") { assert.equal(result.status, 200); const data = await result.json(); assert.equal(data.review.skippedEntryCount, 1); assert.ok(!data.extraction.facts.some(r => r.field === "name")); }
    else assert.equal(result.status, 422, value);
  }
});

test("provider failures do not expose secrets and the next request can retry", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ provider: "openai", apiKey: "test-secret", fetcher: async () => { calls++; return Response.json({ error: "private test-secret" }, { status: 401 }); } });
  const bytes = await pdfBytes();
  const first = await handlers.POST(upload(bytes));
  assert.equal(first.status, 502);
  assert.ok(!(await first.text()).includes("test-secret"));
  assert.equal((await handlers.POST(upload(bytes))).status, 502);
  assert.equal(calls, 2);
});

test("simultaneous imports are rejected instead of starting duplicate model requests", async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  const handlers = createMjopImportHandlers({ provider: "openai", apiKey: "test", fetcher: async () => { started(); await pending; return response(extraction()); } });
  const bytes = await pdfBytes();
  const first = handlers.POST(upload(bytes));
  await waiting;
  const second = await handlers.POST(upload(bytes));
  assert.equal(second.status, 429);
  release();
  assert.equal((await first).status, 200);
});
