import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { parseDocumentDate } from "../lib/document-dates.ts";
import { mjopModelSchema, parseMjopExtraction } from "../lib/mjop-schema.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { applyMjopImport, importCandidates } from "../lib/mjop-import.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const assessment = (value) => ({ field: "assessmentDate", valueText: value, valueNumber: null, page: 1, quote: "Opnamedatum " + value });
const energy = (start, end) => ({ carrier: "Electricity", amount: 1234, unit: "kWh", periodStart: start, periodEnd: end, scope: "Communal installations", page: 1, quote: "Energieperiode " + start + " - " + end });
const preview = (extraction, marker = "d") => ({ document: { filename: marker + ".pdf", sha256: marker.repeat(64), pageCount: 1 }, extraction, model: "test-model", createdAt: "2026-12-02T00:00:00Z" });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
async function upload(text) {
  const pdf = await PDFDocument.create(); pdf.addPage().drawText(text, { x: 30, y: 700, size: 12 });
  const body = new FormData(); body.append("file", new File([await pdf.save()], "building-report.pdf", { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body });
}

test("complete unambiguous dates normalize across numeric and named-month formats without timezone shifts", () => {
  for (const [source, expected] of [
    ["2024-12-13", "2024-12-13"], ["2024/12/13", "2024-12-13"], ["2024.2.29", "2024-02-29"],
    ["13-12-2024", "2024-12-13"], ["13 / 12 / 2024", "2024-12-13"], ["13.12.2024", "2024-12-13"],
    ["12/13/2024", "2024-12-13"], ["01/01/2024", "2024-01-01"],
    ["13 december 2024", "2024-12-13"], ["13. Dezember 2024", "2024-12-13"],
    ["13 maart 2024", "2024-03-13"], ["13. März 2024", "2024-03-13"], ["December 13, 2024", "2024-12-13"],
    ["2024-12-13T23:30:00-03:00", "2024-12-13"], ["2024-12-13T00:00:00.000Z", "2024-12-13"],
    ["29 februari 2000", "2000-02-29"],
  ]) assert.equal(parseDocumentDate(source).iso, expected, source);
});

test("partial, ambiguous and impossible dates never acquire invented calendar components", () => {
  for (const [source, reason] of [
    ["2024", "partial"], ["2024-12", "partial"], ["12/2024", "partial"], ["december 2024", "partial"],
    ["03/04/2024", "ambiguous"], ["04-03-2024", "ambiguous"],
    ["31-02-2024", "invalid"], ["2024-04-31", "invalid"], ["29 februari 1900", "invalid"],
    ["13-12-24", "unrecognized"], ["13 constructor 2024", "unrecognized"], ["Unknown", "unrecognized"],
  ]) assert.deepEqual(parseDocumentDate(source), { iso: null, reason }, source);
});

test("assessment and energy dates normalize with unchanged evidence and input, and remain idempotent", () => {
  const data = empty(); data.facts = [assessment("13-12-2024")]; data.energy = [energy("13.12.2024", "31.12.2024")];
  const result = parseMjopExtraction(data, 1);
  assert.equal(result.facts[0].valueText, "2024-12-13");
  assert.equal(result.facts[0].quote, "Opnamedatum 13-12-2024");
  assert.equal(result.energy[0].periodStart, "2024-12-13"); assert.equal(result.energy[0].periodEnd, "2024-12-31");
  assert.equal(result.energy[0].quote, data.energy[0].quote);
  assert.equal(data.facts[0].valueText, "13-12-2024"); assert.equal(data.energy[0].periodStart, "13.12.2024");
  assert.deepEqual(parseMjopExtraction(result, 1), result);
  const reversed = empty(); reversed.energy = [energy("31.12.2024", "13.12.2024")];
  assert.throws(() => parseMjopExtraction(reversed, 1), /on or after/);
});

test("uncertain dates preserve original values as review properties while other facts and consumption remain usable", () => {
  const data = empty();
  data.facts = [assessment("03/04/2024"), { field: "name", valueText: "VvE Example", valueNumber: null, page: 1, quote: "VvE Example" }];
  data.energy = [energy("2024", "december 2024")];
  const result = parseMjopExtraction(data, 1);
  assert.equal(result.facts.length, 1); assert.equal(result.facts[0].field, "name");
  assert.equal(result.energy[0].amount, 1234); assert.equal(result.energy[0].periodStart, ""); assert.equal(result.energy[0].periodEnd, "");
  assert.equal(result.properties.length, 3);
  assert.equal(result.properties[0].valueText, "03/04/2024"); assert.equal(result.properties[0].quote, data.facts[0].quote);
  assert.ok(result.warnings.some((w) => /No complete date was inferred/.test(w)));
  assert.deepEqual(parseMjopExtraction(result, 1), result);
  const p = preview(result), current = newAssessment();
  const savedDraft = applyMjopImport(current, p, importCandidates(current, p, true).map((r) => r.id), true);
  assert.equal(savedDraft.building.assessmentDate, ""); assert.equal(savedDraft.building.name, "VvE Example");
  assert.equal(savedDraft.energy[0].amount, 1234); assert.equal(savedDraft.properties.length, 3);
});

test("real PDF text with localized, partial or invalid dates returns a reviewable extraction without a retry", async () => {
  for (const date of ["13-12-2024", "13 december 2024", "2024", "03/04/2024", "2026-02-31"]) {
    let calls = 0;
    const data = empty(); data.facts = [assessment(date)];
    const handlers = createMjopImportHandlers({ fetcher: async (url) => {
      if (url.endsWith("/api/show")) return Response.json(info);
      calls++; return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
    } });
    const response = await handlers.POST(await upload("Building inspection report\nOpnamedatum " + date));
    assert.equal(response.status, 200, await response.clone().text());
    const result = await response.json();
    if (date === "13-12-2024" || date === "13 december 2024") assert.equal(result.extraction.facts[0].valueText, "2024-12-13");
    else { assert.equal(result.extraction.facts.length, 0); assert.equal(result.extraction.properties[0].valueText, date); }
    assert.equal(calls, 1);
  }
});

test("date fallback retains source checks and descriptions from different PDFs", async () => {
  const data = empty(); data.facts = [assessment("2024")]; data.facts[0].quote = "Invented date quote";
  const handlers = createMjopImportHandlers({ fetcher: async (url) => url.endsWith("/api/show") ? Response.json(info) : Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } }) });
  const response = await handlers.POST(await upload("Building inspection report Opnamedatum 2024"));
  assert.equal(response.status, 200); const skipped = await response.json(); assert.equal(skipped.review.skippedEntries[0].stage, "evidence"); assert.equal(skipped.extraction.properties.length, 0);
  const first = empty(), second = empty(); first.facts = [assessment("03/04/2024")]; second.facts = [assessment("04/03/2024")];
  const firstPreview = preview(parseMjopExtraction(first, 1)), secondPreview = preview(parseMjopExtraction(second, 1), "e");
  const initial = applyMjopImport(newAssessment(), firstPreview, ["properties-0"], true);
  assert.equal(importCandidates(initial, secondPreview).find((r) => r.id === "properties-0").selected, true);
  const result = applyMjopImport(initial, secondPreview, ["properties-0"]);
  assert.equal(result.properties.length, 2);
  assert.equal(applyMjopImport(result, secondPreview, ["properties-0"]).properties.length, 2);
});

test("generation contract requires full ISO dates while runtime retains alternate and uncertain source wording", () => {
  for (const value of ["2024-12-13", "13-12-2024", "2024", "2024-13-01"]) {
    const data = empty(); data.facts = [assessment(value)];
    assert.equal(mjopModelSchema.safeParse(data).success, value === "2024-12-13");
    assert.doesNotThrow(() => parseMjopExtraction(data, 1));
  }
  const data = empty(); data.energy = [energy("", "2024-12-31")]; assert.equal(mjopModelSchema.safeParse(data).success, true);
  data.energy[0].periodEnd = "31-12-2024"; assert.equal(mjopModelSchema.safeParse(data).success, false);
});
