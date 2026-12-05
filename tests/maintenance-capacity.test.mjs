import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { GET, PUT } from "../app/api/assessment/route.ts";
import { emptyAssessment, newAssessment, parseAssessment } from "../lib/assessment-model.ts";
import { importRecordLimits, maxAssessmentRequestBytes } from "../lib/record-limits.ts";
import { applyMjopImport, importCandidates } from "../lib/mjop-import.ts";
import { mergeLocalExtractions } from "../lib/mjop-local.ts";
import { parseMjopExtraction } from "../lib/mjop-schema.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";
import { reviewExtractionRows } from "../lib/pdf-row-review.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const plan = (i, page = 1) => ({ componentKey: null, action: "Roof maintenance task " + i, year: 2030, cost: 100, costBasis: "Unspecified", cycleYears: null, page, quote: `Roof maintenance task ${i} 2030 EUR 100` });
const preview = extraction => ({ document: { filename: "large-plan.pdf", sha256: "b".repeat(64), pageCount: 4 }, extraction, model: "test", createdAt: "2026-12-05T00:00:00Z" });
const request = data => new Request("http://localhost/api/assessment", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

async function withDatabase(run) {
  const directory = mkdtempSync(join(tmpdir(), "vve-large-plan-"));
  const previous = process.env.VVE_DATABASE_PATH;
  process.env.VVE_DATABASE_PATH = join(directory, "assessment.sqlite");
  try { await run(); }
  finally {
    if (previous === undefined) delete process.env.VVE_DATABASE_PATH;
    else process.env.VVE_DATABASE_PATH = previous;
    rmSync(directory, { recursive: true, force: true });
  }
}

test("109 maintenance proposals pass PDF section extraction, review, apply, save and reopen", async () => withDatabase(async () => {
  const pdf = await PDFDocument.create();
  for (let first = 0; first < 109; first += 28) {
    const text = Array.from({ length: Math.min(28, 109 - first) }, (_, i) => plan(first + i).quote).join("\n");
    pdf.addPage().drawText(text, { x: 30, y: 740, size: 10 });
  }
  let batches = 0;
  const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen3.context_length": 40960 } });
    batches++;
    const body = JSON.parse(options.body), message = body.messages[1].content;
    const pages = JSON.parse(message.slice(message.indexOf("\n") + 1, message.indexOf("\nReturn JSON following")));
    const data = empty();
    data.maintenance = pages.flatMap(p => [...p.text.matchAll(/Roof maintenance task (\d+) 2030 EUR 100/g)].map(match => plan(Number(match[1]), p.page)));
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
  } });
  const body = new FormData();
  body.append("file", new File([await pdf.save()], "large-plan.pdf", { type: "application/pdf" }));
  const response = await handlers.POST(new Request("http://localhost/api/mjop-import", { method: "POST", body }));
  assert.equal(response.status, 200, await response.clone().text());
  const imported = await response.json();
  assert.ok(batches > 1);
  assert.equal(imported.extraction.maintenance.length, 109);
  assert.deepEqual(new Set(imported.extraction.maintenance.map(r => r.action)), new Set(Array.from({ length: 109 }, (_, i) => plan(i).action)));
  const before = newAssessment(), unchanged = structuredClone(before);
  const candidates = importCandidates(before, imported);
  assert.equal(candidates.filter(r => r.id.startsWith("maintenance-")).length, 109);
  const applied = applyMjopImport(before, imported, candidates.map(r => r.id));
  assert.equal(applied.maintenance.length, 110, "preserve existing work as well as every imported row");
  assert.deepEqual(before, unchanged);
  const savedResponse = await PUT(request(applied));
  assert.equal(savedResponse.status, 200, await savedResponse.clone().text());
  const saved = await savedResponse.json(), reopened = await (await GET()).json();
  assert.deepEqual(reopened, saved);
  assert.equal(reopened.maintenance.length, 110);
  assert.deepEqual(applyMjopImport(reopened, imported, candidates.map(r => r.id)).maintenance, reopened.maintenance, "reimport must not duplicate work");
}));

test("maintenance capacity is 1000 and overflow never trims or partially applies a plan", () => {
  const parts = Array.from({ length: 10 }, (_, batch) => ({ ...empty(), maintenance: Array.from({ length: 100 }, (_, i) => plan(batch * 100 + i)) }));
  const merged = mergeLocalExtractions(parts, []);
  assert.equal(merged.maintenance.length, importRecordLimits.maintenance);
  parseMjopExtraction(merged, 4);
  const p = preview(merged), blank = emptyAssessment();
  const ids = importCandidates(blank, p).map(r => r.id);
  assert.equal(applyMjopImport(blank, p, ids).maintenance.length, 1000);
  assert.throws(() => mergeLocalExtractions([...parts, { ...empty(), maintenance: [plan(1000)] }], []), /maintenance: 1001 proposals, maximum 1000/);
  const existing = newAssessment(), before = structuredClone(existing);
  assert.throws(() => applyMjopImport(existing, p, ids), /1000 entries in maintenance/);
  assert.deepEqual(existing, before);
});

test("row recovery retains more than 100 valid maintenance proposals", () => {
  const data = { ...empty(), maintenance: Array.from({ length: 109 }, (_, i) => plan(i)) };
  data.maintenance.push({ ...plan(109), year: "not a year" });
  const reviewed = reviewExtractionRows(data, 4, { section: 1, pages: [1] });
  assert.equal(reviewed.extraction.maintenance.length, 109);
  assert.equal(reviewed.review.skippedEntryCount, 1);
});

test("API saves a full maintenance plan above the old body limit and rejects overflow atomically", async () => withDatabase(async () => {
  const input = emptyAssessment();
  input.maintenance = Array.from({ length: 1000 }, (_, i) => ({ id: "work-" + i, componentId: "", action: "Maintenance " + i, year: 2030, cost: 100, cycleYears: null, source: "Report source ".repeat(110) }));
  assert.ok(JSON.stringify(input).length > 1_000_000);
  const response = await PUT(request(input));
  assert.equal(response.status, 200, await response.clone().text());
  const saved = await response.json();
  assert.deepEqual(await (await GET()).json(), saved);
  const overflow = structuredClone(saved);
  overflow.maintenance.push({ ...overflow.maintenance[0], id: "overflow" });
  assert.equal((await PUT(request(overflow))).status, 400);
  assert.deepEqual(await (await GET()).json(), saved);
  const tooLarge = new Request("http://localhost/api/assessment", { method: "PUT", body: "x".repeat(maxAssessmentRequestBytes + 1) });
  assert.equal((await PUT(tooLarge)).status, 413);
  assert.deepEqual(await (await GET()).json(), saved);
  const invalid = structuredClone(saved);
  invalid.maintenance[999].componentId = "missing-component";
  assert.throws(() => parseAssessment(invalid), /referenced component/);
}));
