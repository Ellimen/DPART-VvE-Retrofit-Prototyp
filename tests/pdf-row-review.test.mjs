import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { reviewExtractionRows, mergeImportReviews } from "../lib/pdf-row-review.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";
import { applyMjopImport, importCandidates } from "../lib/mjop-import.ts";
import { newAssessment } from "../lib/assessment-model.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const fact = (field, valueText, valueNumber = null) => ({ field, valueText, valueNumber, page: 1, quote: "VvE Test" });
const component = (key) => ({ key, name: key, kind: "Roof", location: "", areaM2: null, condition: null, insulation: "", notes: "", page: 1, quote: "VvE Test" });
const action = (componentKey) => ({ componentKey, action: "Replace roof", year: null, cost: 0, costBasis: "Unspecified", cycleYears: null, page: 1, quote: "VvE Test" });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
const reply = (data) => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
async function upload(pageCount = 1) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) pdf.addPage().drawText("VvE Test\nBuilding report with roof information", { x: 30, y: 700, size: 12 });
  const body = new FormData(); body.append("file", new File([await pdf.save()], "building.pdf", { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body });
}

test("an overlong quote excludes only its proposal, retains valid data from later sections and never leaks rejected text", async () => {
  let calls = 0;
  const badQuote = "PRIVATE_QUOTE_".repeat(21);
  const raw = empty();
  raw.facts = [fact("name", "VvE Test"), fact("city", "Eindhoven"), fact("address", "Test street"), fact("constructionYear", null, 1985), fact("floorAreaM2", null, 0), { ...fact("summary", "PRIVATE_VALUE"), quote: badQuote }];
  raw.components = [component("roof")]; raw.maintenance = [action("roof")];
  const original = structuredClone(raw);
  const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
    if (url.endsWith("/api/show")) return Response.json(info);
    calls++;
    assert.match(JSON.parse(options.body).messages[0].content, /at most 240 characters/);
    if (calls <= 2) return reply(raw);
    const later = empty(); later.notes = [{ componentKey: null, text: "Later page finding", page: 3, quote: "VvE Test" }];
    return reply(later);
  } });
  const response = await handlers.POST(await upload(3));
  assert.equal(response.status, 200, await response.clone().text());
  const preview = await response.json();
  assert.equal(calls, 3, "retry the affected section once, then continue");
  assert.equal(preview.review.skippedEntryCount, 1);
  const skipped = preview.review.skippedEntries[0];
  assert.equal(skipped.field, "summary"); assert.equal(skipped.section, 1); assert.deepEqual(skipped.pages, [1, 2]);
  assert.equal(skipped.issues[0].path, "facts[5].quote"); assert.equal(skipped.issues[0].code, "too_big"); assert.match(skipped.issues[0].message, /240/);
  assert.equal(preview.extraction.facts.length, 5); assert.equal(preview.extraction.maintenance.length, 1); assert.equal(preview.extraction.notes.length, 1);
  assert.ok(!JSON.stringify(preview).includes("PRIVATE"), "neither shortened quotes nor rejected values can reach review/application");
  assert.deepEqual(raw, original);
  const current = newAssessment(); const choices = importCandidates(current, preview);
  const next = applyMjopImport(current, preview, choices.map(r => r.id));
  assert.equal(next.building.summary, current.building.summary);
  assert.equal(next.building.floorAreaM2, 0); assert.equal(next.maintenance.at(-1).cost, 0); assert.equal(next.maintenance.at(-1).year, null);
  assert.equal(next.notes.some(r => r.text === "Later page finding"), true);
});

test("invalid component proposals and ambiguous keys omit their dependents while keeping unrelated actions", () => {
  for (const duplicate of [false, true]) {
    const raw = empty(); raw.components = [component("good"), { ...component("bad"), ...(duplicate ? {} : { condition: 99 }) }];
    if (duplicate) raw.components.push({ ...component("bad"), name: "Another roof" });
    raw.maintenance = [action("good"), action("bad"), action(null)];
    raw.notes = [{ componentKey: "bad", text: "Roof finding", page: 1, quote: "VvE Test" }];
    raw.properties = [{ componentKey: "bad", name: "Width", valueText: null, valueNumber: 1, unit: "m", page: 1, quote: "VvE Test" }];
    const { extraction, review } = reviewExtractionRows(raw, 1, { section: 2, pages: [1] });
    assert.deepEqual(extraction.components.map(r => r.key), ["good"]);
    assert.deepEqual(extraction.maintenance.map(r => r.componentKey), ["good", null]);
    assert.equal(extraction.notes.length, 0); assert.equal(extraction.properties.length, 0);
    assert.equal(review.skippedEntryCount, duplicate ? 5 : 4);
    assert.ok(review.skippedEntries.some(r => r.path === "maintenance[1]" && r.issues[0].code === "unresolved_reference"));
  }
});

test("an invalid component sharing a valid key cannot redirect linked actions", () => {
  const raw = empty(); raw.components = [component("same"), { ...component("same"), condition: 99 }]; raw.maintenance = [action("same")];
  const { extraction, review } = reviewExtractionRows(raw, 1, { section: 1, pages: [1] });
  assert.equal(extraction.components.length, 0); assert.equal(extraction.maintenance.length, 0); assert.equal(review.skippedEntryCount, 3);
});

test("the recovery checks every section and does not coerce incorrect values or units", () => {
  const raw = empty(); raw.facts = [fact("homes", "24"), fact("name", "VvE Test")];
  raw.components = [component("roof")];
  raw.maintenance = [{ ...action("roof"), cost: "EUR 1.000" }, action("roof")];
  raw.energy = [{ carrier: "Electricity", amount: 12, unit: "m³", periodStart: "", periodEnd: "", scope: "Whole building", page: 1, quote: "VvE Test" }];
  raw.notes = [{ componentKey: null, text: "", page: 1, quote: "VvE Test" }];
  raw.properties = [{ componentKey: null, name: "Width", valueText: "2", valueNumber: 2, unit: "m", page: 1, quote: "VvE Test" }];
  raw.warnings = ["", "Review table columns."];
  const { extraction, review } = reviewExtractionRows(raw, 1, { section: 1, pages: [1] });
  assert.equal(extraction.facts[0].field, "name"); assert.equal(extraction.facts.length, 1);
  assert.equal(extraction.maintenance.length, 1); assert.equal(extraction.maintenance[0].cost, 0);
  assert.equal(extraction.energy.length, 0); assert.equal(extraction.notes.length, 0); assert.equal(extraction.properties.length, 0);
  assert.deepEqual(extraction.warnings, ["Review table columns."]);
  assert.equal(review.skippedEntryCount, 6);
  assert.deepEqual(review.skippedEntries.map(r => r.path), ["facts[0]", "maintenance[0]", "energy[0]", "notes[0]", "properties[0]", "warnings[0]"]);
});

test("unreadable envelopes and capacity overflow remain fatal, and skipped-report caps disclose their full count", () => {
  for (const input of [{ facts: [] }, { ...empty(), facts: null }, { ...empty(), arbitrary: true }, { ...empty(), notes: Array(101).fill({}) }]) {
    assert.throws(() => reviewExtractionRows(input, 1, { section: 1, pages: [1] }));
  }
  const raw = empty(); raw.facts = [{ ...fact("name", "PRIVATE"), quote: "x".repeat(241) }];
  const { extraction, review } = reviewExtractionRows(raw, 1, { section: 1, pages: [1] });
  assert.deepEqual(extraction, empty()); assert.equal(review.skippedEntryCount, 1);
  const combined = mergeImportReviews(Array.from({ length: 205 }, () => review));
  assert.equal(combined.skippedEntryCount, 205); assert.equal(combined.skippedEntries.length, 200);
});

test("terminal distinguishes usable results with skipped proposals from a completely successful extraction", { timeout: 10000 }, async () => {
  const server = createServer(async (req, res) => {
    for await (const _ of req) {}
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/show") { res.end(JSON.stringify(info)); return; }
    const raw = empty(); raw.facts = [fact("name", "VvE Test"), { ...fact("constructionYear", null, 1985), quote: "Bouwjaar 1985" }, { ...fact("summary", "PRIVATE_VALUE"), quote: "PRIVATE_QUOTE_".repeat(21) }];
    res.end(JSON.stringify({ done: true, done_reason: "stop", message: { content: JSON.stringify(raw) } }));
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  try {
    const child = spawn(process.execPath, ["--experimental-strip-types", "scripts/diagnose-mjop.mjs", "--self-test"], { cwd: new URL("../", import.meta.url), env: { ...process.env, MJOP_PROVIDER: "ollama", OLLAMA_BASE_URL: "http://127.0.0.1:" + server.address().port, OLLAMA_MJOP_MODEL: "qwen3:14b" }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "", errors = ""; child.stdout.on("data", v => output += v); child.stderr.on("data", v => errors += v);
    const [code] = await once(child, "exit"); assert.equal(code, 0, output + errors);
    const report = JSON.parse(output.slice(output.indexOf("{")));
    assert.equal(report.status, "review_required"); assert.equal(report.review.skippedEntryCount, 1); assert.equal(report.counts.facts, 2);
    assert.ok(!output.includes("PRIVATE"));
  } finally { server.closeAllConnections(); server.close(); }
});
