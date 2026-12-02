import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { newAssessment } from "../lib/assessment-model.ts";
import { applyMjopImport, importCandidates } from "../lib/mjop-import.ts";
import { parseMjopExtraction } from "../lib/mjop-schema.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const fact = (valueText) => ({ field: "maintenancePlan", valueText, valueNumber: null, page: 1, quote: valueText });
const preview = (extraction) => ({ document: { filename: "report.pdf", sha256: "b".repeat(64), pageCount: 1 }, extraction, model: "test-model", createdAt: "2026-12-02T00:00:00Z" });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
async function upload(text) {
  const pdf = await PDFDocument.create(); pdf.addPage().drawText(text, { x: 30, y: 700, size: 12 });
  const body = new FormData(); body.append("file", new File([await pdf.save()], "building-document.pdf", { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body });
}

test("full maintenance-plan labels normalize without losing source evidence or mutating input", () => {
  for (const [label, expected] of [
    ["MJOP", "MJOP"], [" mjop ", "MJOP"], ["Meerjarenonderhoudsplan", "MJOP"],
    ["Meerjaren onderhoudsplan (MJOP)", "MJOP"], ["MJOP (Meerjarenonderhoudsplan)", "MJOP"],
    ["DMJOP", "DMJOP"], ["Duurzaam Meerjarenonderhoudsplan", "DMJOP"], ["duurzame meerjaren onderhoudsplan", "DMJOP"],
  ]) {
    const input = empty(); input.facts = [fact(label)];
    const result = parseMjopExtraction(input, 1);
    assert.equal(result.facts[0].valueText, expected);
    assert.equal(result.facts[0].quote, label);
    assert.equal(result.facts[0].page, 1);
    assert.equal(input.facts[0].valueText, label);
    assert.deepEqual(parseMjopExtraction(result, 1), result, "normalization is idempotent");
  }
});

test("other document/plan descriptions stay sourced properties without inventing a maintenance-plan type", () => {
  for (const label of ["Energieadviesrapport", "Bouwkundig inspectierapport", "Offerte", "Masterplan", "MJOP / DMJOP", "MJOP version 2024"]) {
    const input = empty(); input.facts = [fact(label)];
    const extraction = parseMjopExtraction(input, 1);
    assert.equal(extraction.facts.length, 0);
    assert.deepEqual(extraction.properties[0], { componentKey: null, name: "Document / plan description", valueText: label, valueNumber: null, unit: "", page: 1, quote: label });
    assert.deepEqual(parseMjopExtraction(extraction, 1), extraction);
    const p = preview(extraction), current = newAssessment();
    const selected = importCandidates(current, p, true).map((r) => r.id);
    const fresh = applyMjopImport(current, p, selected, true);
    assert.equal(fresh.building.maintenancePlan, "Unknown");
    assert.equal(fresh.properties[0].valueText, label);
    assert.ok(fresh.properties[0].source.includes("report.pdf, PDF p. 1"));
    const existing = applyMjopImport(current, p, selected);
    assert.equal(existing.building.maintenancePlan, current.building.maintenancePlan);
  }
  const unknown = empty(); unknown.facts = [fact("Unknown")];
  assert.equal(parseMjopExtraction(unknown, 1).facts.length, 0);
  assert.equal(parseMjopExtraction(unknown, 1).properties.length, 0);
  const invalid = empty(); invalid.facts = [{ ...fact("MJOP"), valueNumber: 5 }];
  assert.throws(() => parseMjopExtraction(invalid, 1), /valueText/);
});

test("energy reports, inspections, quotations and irrelevant PDFs do not require an MJOP type", async () => {
  for (const kind of ["Energieadviesrapport", "Bouwkundig inspectierapport", "Offerte", "Unrelated document"]) {
    const data = empty();
    if (kind !== "Unrelated document") data.facts = [fact(kind)]; // reproduce a misplaced document classification
    if (kind === "Energieadviesrapport") data.energy = [{ carrier: "Electricity", amount: 1234, unit: "kWh", periodStart: "2025-01-01", periodEnd: "2025-12-31", scope: "Communal installations", page: 1, quote: "Elektriciteit algemene installaties 1234 kWh in 2025" }];
    if (kind === "Bouwkundig inspectierapport") data.notes = [{ componentKey: null, text: "Cracks in facade", page: 1, quote: "Scheuren in de gevel" }];
    if (kind === "Offerte") data.maintenance = [{ componentKey: null, action: "Replace roof covering", year: null, cost: 12000, costBasis: "Excluding VAT", cycleYears: null, page: 1, quote: "Dakbedekking vervangen EUR 12000 exclusief btw" }];
    if (kind === "Unrelated document") data.warnings = ["No relevant building information was found."];
    const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
      if (url.endsWith("/api/show")) return Response.json(info);
      const body = JSON.parse(options.body);
      assert.match(body.messages[0].content, /Accept any kind of PDF/);
      assert.match(body.messages[0].content, /document does not have to be a maintenance plan/);
      return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
    } });
    const text = kind + "\nElektriciteit algemene installaties 1234 kWh in 2025\nScheuren in de gevel\nDakbedekking vervangen EUR 12000 exclusief btw";
    const response = await handlers.POST(await upload(text));
    assert.equal(response.status, 200, await response.clone().text());
    const result = await response.json();
    assert.equal(result.extraction.facts.length, 0);
    assert.equal(result.extraction.properties.length, kind === "Unrelated document" ? 0 : 1);
    if (kind === "Energieadviesrapport") assert.equal(result.extraction.energy[0].amount, 1234);
    if (kind === "Bouwkundig inspectierapport") assert.equal(result.extraction.notes[0].text, "Cracks in facade");
    if (kind === "Offerte") { assert.equal(result.extraction.maintenance[0].cost, 12000); assert.equal(result.extraction.maintenance[0].year, null); }
  }
});

test("general document descriptions still undergo source validation", async () => {
  const data = empty(); data.facts = [fact("Invented report title")];
  const handlers = createMjopImportHandlers({ fetcher: async (url) => url.endsWith("/api/show") ? Response.json(info) : Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } }) });
  const response = await handlers.POST(await upload("Energy report with a different title"));
  assert.equal(response.status, 422);
  const report = await response.json();
  assert.equal(report.diagnostics.stage, "evidence");
  assert.equal(report.diagnostics.issues[0].path, "properties[0].quote");
});


test("descriptions from different PDFs remain available without duplicating repeated imports", () => {
  const report = empty(); report.facts = [fact("Energieadviesrapport")];
  const quote = empty(); quote.facts = [fact("Offerte")];
  const firstPreview = preview(parseMjopExtraction(report, 1));
  const secondPreview = { ...preview(parseMjopExtraction(quote, 1)), document: { filename: "quote.pdf", sha256: "c".repeat(64), pageCount: 1 } };
  const first = applyMjopImport(newAssessment(), firstPreview, ["properties-0"], true);
  assert.equal(importCandidates(first, secondPreview).find((r) => r.id === "properties-0").selected, true);
  const second = applyMjopImport(first, secondPreview, ["properties-0"]);
  assert.deepEqual(second.properties.map((p) => p.valueText), ["Energieadviesrapport", "Offerte"]);
  assert.equal(applyMjopImport(second, secondPreview, ["properties-0"]).properties.length, 2);
});
