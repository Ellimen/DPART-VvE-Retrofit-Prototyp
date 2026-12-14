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

const modelInfo = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
async function pdfBytes(pageCount = 2) {
  const pdf = await PDFDocument.create();
  const rows = Object.values(extraction()).flat().filter(row => typeof row === "object" && row.quote);
  for (let i = 0; i < pageCount; i++) pdf.addPage().drawText("MJOP example page " + (i + 1) + "\n" + rows.filter(row => row.page === i + 1).map(row => row.quote).join("\n"), { x: 30, y: 700, size: 12 });
  return pdf.save();
}
function upload(bytes, filename = "example.pdf", headers = {}) {
  const form = new FormData(); form.append("file", new File([bytes], filename, { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body: form, headers });
}
const response = data => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });

test("PDF analysis sends a schema and page text to local Ollama and returns a preview without saving", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ model: "test-model", fetcher: async (url, options) => {
    assert.ok(url.startsWith("http://127.0.0.1:11434/"));
    assert.equal(options.headers.Authorization, undefined);
    if (url.endsWith("/api/show")) return Response.json(modelInfo);
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(body.format.additionalProperties, false);
    assert.equal(body.stream, false);
    assert.equal(body.think, false);
    assert.match(body.messages[1].content, /VvE Example/);
    assert.ok(!options.body.includes("base64"));
    return response(extraction());
  } });
  const config = await (await handlers.GET()).json();
  assert.equal(config.configured, true); assert.equal(config.provider, "Ollama");
  const result = await handlers.POST(upload(await pdfBytes()));
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.document.pageCount, 2);
  assert.match(data.document.sha256, /^[a-f0-9]{64}$/);
  assert.equal(data.extraction.components[0].areaM2, 80);
  assert.equal(data.model, "test-model"); assert.equal(data.provider, "Ollama");
  assert.equal(calls, 1);
});

test("invalid documents, excessive size/pages and cross-site requests never call the model", async () => {
  const handlers = createMjopImportHandlers({ fetcher: async () => { throw new Error("must not call"); } });
  assert.equal((await handlers.POST(upload(new Uint8Array([1, 2]), "bad.txt"))).status, 400);
  assert.equal((await handlers.POST(upload(new Uint8Array([1, 2])))).status, 400);
  assert.equal((await handlers.POST(upload(new Uint8Array()))).status, 413);
  assert.equal((await handlers.POST(upload(new Uint8Array(10 * 1024 * 1024 + 1)))).status, 413);
  assert.equal((await handlers.POST(upload(await pdfBytes(81)))).status, 413);
  assert.equal((await handlers.POST(upload(await pdfBytes(), "example.pdf", { "sec-fetch-site": "cross-site" }))).status, 403);
});

test("an unavailable local model returns setup guidance without starting extraction", async () => {
  const handlers = createMjopImportHandlers({ fetcher: async url => {
    assert.ok(url.endsWith("/api/show"));
    return Response.json({ error: "private server detail" }, { status: 404 });
  } });
  const config = await (await handlers.GET()).json();
  assert.equal(config.configured, false); assert.match(config.message, /ollama pull/);
  const result = await handlers.POST(upload(await pdfBytes()));
  assert.equal(result.status, 503); assert.ok(!(await result.text()).includes("private server detail"));
});

test("invalid proposals are omitted while malformed or incomplete local responses fail", async () => {
  const bytes = await pdfBytes();
  for (const value of ["bad JSON", "bad schema", "bad page", "partial", "missing content"]) {
    const handlers = createMjopImportHandlers({ fetcher: async url => {
      if (url.endsWith("/api/show")) return Response.json(modelInfo);
      if (value === "bad JSON") return Response.json({ done: true, message: { content: "not JSON" } });
      if (value === "bad schema") return response({ arbitrary: "data" });
      if (value === "bad page") { const data = extraction(); data.facts[0].page = 3; return response(data); }
      if (value === "missing content") return Response.json({ done: true, message: {} });
      return Response.json({ done: true, done_reason: "length", message: { content: JSON.stringify(extraction()) } });
    } });
    const result = await handlers.POST(upload(bytes));
    if (value === "bad page") { assert.equal(result.status, 200); const data = await result.json(); assert.equal(data.review.skippedEntryCount, 1); assert.ok(!data.extraction.facts.some(r => r.field === "name")); }
    else assert.equal(result.status, 422, value);
  }
});

test("local service failures do not expose internal details and the next request can retry", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ fetcher: async url => {
    if (url.endsWith("/api/show")) return Response.json(modelInfo);
    calls++; return Response.json({ error: "private internal detail" }, { status: 401 });
  } });
  const bytes = await pdfBytes();
  const first = await handlers.POST(upload(bytes));
  assert.equal(first.status, 502); assert.ok(!(await first.text()).includes("private internal detail"));
  assert.equal((await handlers.POST(upload(bytes))).status, 502); assert.equal(calls, 2);
});

test("simultaneous imports are rejected instead of starting duplicate model requests", async () => {
  let release, started;
  const pending = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { started = resolve; });
  const handlers = createMjopImportHandlers({ fetcher: async url => {
    if (url.endsWith("/api/show")) return Response.json(modelInfo);
    started(); await pending; return response(extraction());
  } });
  const bytes = await pdfBytes(), first = handlers.POST(upload(bytes));
  await waiting;
  assert.equal((await handlers.POST(upload(bytes))).status, 429);
  release(); assert.equal((await first).status, 200);
});
