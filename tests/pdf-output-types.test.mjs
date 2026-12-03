import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { mjopModelSchema, parseMjopExtraction } from "../lib/mjop-schema.ts";
import { extractionIssues } from "../lib/mjop-common.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
const reply = (data) => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
const field = (name, valueText, valueNumber) => ({ field: name, valueText, valueNumber, page: 1, quote: "VvE Test" });
async function upload(pageCount = 1) {
  const pdf = await PDFDocument.create();
  for (let i = 1; i <= pageCount; i++) pdf.addPage().drawText("VvE Test\nBuilding report page " + i, { x: 30, y: 700, size: 12 });
  const body = new FormData(); body.append("file", new File([await pdf.save()], "building.pdf", { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body });
}

test("generation contract prevents text/number slot contradictions and empty placeholder facts", () => {
  for (const [name, textValue, numberValue] of [
    ["name", "VvE Test", null], ["address", "Example street 12", null], ["assessmentDate", "2026-12-02", null],
    ["summary", "Facade needs inspection", null], ["maintenancePlan", "Energieadviesrapport", null],
    ["constructionYear", null, 1985], ["homes", null, 24], ["floorAreaM2", null, 1420.5],
  ]) {
    const data = empty(); data.facts = [field(name, textValue, numberValue)];
    assert.equal(mjopModelSchema.safeParse(data).success, true, name);
    data.facts[0].valueText = textValue === null ? "1985" : null;
    data.facts[0].valueNumber = numberValue === null ? 1985 : null;
    assert.equal(mjopModelSchema.safeParse(data).success, false, name);
  }
  for (const [valueText, valueNumber] of [[null, null], ["", null], ["Text", 42]]) {
    const data = empty(); data.facts = [field("summary", valueText, valueNumber)];
    assert.equal(mjopModelSchema.safeParse(data).success, false);
  }
  const data = empty(); data.properties = [{ componentKey: null, name: "Custom", valueText: "Text", valueNumber: 42, unit: "", page: 1, quote: "VvE Test" }];
  assert.equal(mjopModelSchema.safeParse(data).success, false);
  data.properties[0].valueText = null;
  assert.equal(mjopModelSchema.safeParse(data).success, true);
});

test("fact diagnostics identify the field and value slot without exposing the returned value", () => {
  for (const [name, valueText, valueNumber, slot] of [
    ["assessmentDate", null, 1985, "valueText"], ["summary", "PRIVATE_SUMMARY", 73, "valueNumber"], ["homes", "PRIVATE_HOMES", null, "valueNumber"],
  ]) {
    const data = empty(); data.facts = [field(name, valueText, valueNumber)];
    let error;
    try { parseMjopExtraction(data, 1); } catch (value) { error = value; }
    assert.ok(error);
    const issues = extractionIssues(error);
    assert.equal(issues[0].field, name);
    assert.equal(issues[0].path, "facts[0]." + slot);
    assert.equal(issues[0].code, "fact_value_type");
    assert.ok(!JSON.stringify(issues).includes("PRIVATE"));
  }
});

test("a slot failure retries only the current section with rules and unchanged source text", async () => {
  const requests = [];
  const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
    if (url.endsWith("/api/show")) return Response.json(info);
    const body = JSON.parse(options.body); requests.push(body);
    assert.ok(body.format.properties.facts.items.anyOf);
    assert.ok(body.format.properties.properties.items.anyOf);
    if (requests.length === 1) return reply(empty());
    if (requests.length === 2) {
      const data = empty(); data.facts = [{ ...field("summary", null, 73), page: 3 }];
      data.notes = [{ componentKey: null, text: "PRIVATE_MODEL_OUTPUT", page: 3, quote: "VvE Test" }];
      return reply(data);
    }
    assert.equal(requests.length, 3, "a retry must be bounded");
    assert.match(body.messages[1].content, /previous response for this SAME PDF section failed validation/);
    assert.ok(!options.body.includes("PRIVATE_MODEL_OUTPUT"));
    const data = empty(); data.facts = [{ ...field("name", "VvE Test", null), page: 3 }];
    return reply(data);
  } });
  const response = await handlers.POST(await upload(3));
  assert.equal(response.status, 200, await response.clone().text());
  const result = await response.json();
  assert.equal(result.extraction.facts[0].field, "name");
  assert.equal(result.extraction.notes.length, 0, "failed-attempt data must not leak into proposals");
  assert.ok(result.extraction.warnings.some((w) => /section 2 required a second model response/.test(w)));
  assert.equal(requests[1].messages[1].content.split("\nReturn JSON following")[0], requests[2].messages[1].content.split("\nReturn JSON following")[0]);
  assert.equal(requests.length, 3);
});

test("persistent fact failures stop after two attempts and omit the rejected fact with a review report", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ fetcher: async (url) => {
    if (url.endsWith("/api/show")) return Response.json(info);
    calls++;
    const data = empty(); data.facts = [field("assessmentDate", null, 1985)]; return reply(data);
  } });
  const response = await handlers.POST(await upload());
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.review.skippedEntryCount, 1);
  assert.equal(report.review.skippedEntries[0].field, "assessmentDate");
  assert.equal(report.extraction.facts.length, 0);
  assert.equal(calls, 2);
});

test("source failures and output limits are not retried away", async () => {
  for (const reason of ["evidence", "limit", "record-limit"]) {
    let calls = 0;
    const handlers = createMjopImportHandlers({ fetcher: async (url) => {
      if (url.endsWith("/api/show")) return Response.json(info);
      calls++;
      if (reason === "limit") return Response.json({ done: true, done_reason: "length", message: { content: "{}" } });
      const data = empty(); data.facts = [field("name", "VvE Test", null)];
      if (reason === "evidence") data.facts[0].quote = "Invented quote";
      if (reason === "record-limit") data.notes = Array.from({ length: 101 }, (_, i) => ({ componentKey: null, text: "Finding " + i, page: 1, quote: "VvE Test" }));
      return reply(data);
    } });
    const response = await handlers.POST(await upload());
    assert.equal(response.status, reason === "evidence" ? 200 : 422);
    const report = await response.json();
    if (reason === "evidence") { assert.equal(report.extraction.facts.length, 0); assert.equal(report.review.skippedEntryCount, 1); assert.equal(calls, 1); continue; }
    assert.equal(report.diagnostics.attempt, 1);
    assert.equal(report.diagnostics.maxAttempts, 1);
    assert.equal(calls, 1);
  }
});

test("a retry with invented evidence is skipped and never appears among usable proposals", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ fetcher: async (url) => {
    if (url.endsWith("/api/show")) return Response.json(info);
    calls++;
    const data = empty(); data.facts = calls === 1 ? [field("summary", null, 73)] : [{ ...field("name", "VvE Test", null), quote: "Invented quote" }];
    return reply(data);
  } });
  const response = await handlers.POST(await upload());
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.review.skippedEntries[0].stage, "evidence");
  assert.equal(report.extraction.facts.length, 0);
  assert.equal(calls, 2);
});
