import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { PDFDocument } from "pdf-lib";
import { extractionIssues } from "../lib/mjop-common.ts";
import { parseMjopExtraction } from "../lib/mjop-schema.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const info = { details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } };
function issues(data) { try { parseMjopExtraction(data, 4); assert.fail("must reject"); } catch (error) { return extractionIssues(error); } }
async function request() {
  const pdf = await PDFDocument.create();
  for (let i = 1; i <= 3; i++) pdf.addPage().drawText("Meerjarenonderhoudsplan synthetic page " + i);
  const body = new FormData(); body.append("file", new File([await pdf.save()], "test.pdf", { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body });
}

test("schema diagnostics identify a field and rule without exposing values or unexpected keys", () => {
  const data = empty();
  data.maintenance = [{ componentKey: null, action: "PRIVATE_ACTION", year: 2030, cost: "PRIVATE_SECRET", costBasis: "Unspecified", cycleYears: null, page: 1, quote: "PRIVATE_QUOTE" }];
  const result = issues(data);
  assert.equal(result[0].path, "maintenance[0].cost");
  assert.equal(result[0].code, "invalid_type");
  assert.match(result[0].message, /Expected number/);
  assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  data.maintenance[0].cost = null; data.PRIVATE_UNEXPECTED_KEY = "PRIVATE_SECRET";
  const unexpected = issues(data);
  assert.equal(unexpected[0].code, "unrecognized_keys");
  assert.ok(!JSON.stringify(unexpected).includes("PRIVATE"));
});

test("semantic diagnostics pinpoint invalid references and exclusive property values", () => {
  const data = empty();
  data.maintenance = [{ componentKey: "PRIVATE_COMPONENT", action: "PRIVATE_ACTION", year: 2030, cost: null, costBasis: "Unspecified", cycleYears: null, page: 1, quote: "PRIVATE_QUOTE" }];
  assert.equal(issues(data)[0].path, "maintenance[0].componentKey");
  assert.equal(issues(data)[0].code, "unresolved_reference");
  assert.ok(!JSON.stringify(issues(data)).includes("PRIVATE"));
  data.maintenance = [];
  data.facts = [{ field: "name", valueText: "PRIVATE_NAME", valueNumber: null, page: 1, quote: "PRIVATE_QUOTE" }];
  data.facts.push({ ...data.facts[0] });
  assert.equal(parseMjopExtraction(data, 4).facts.length, 1);
  data.facts = [];
  data.properties = [{ componentKey: null, name: "PRIVATE_NAME", valueText: "PRIVATE_VALUE", valueNumber: 5, unit: "", page: 1, quote: "PRIVATE_QUOTE" }];
  assert.equal(issues(data)[0].path, "properties[0]");
  assert.equal(issues(data)[0].code, "exactly_one_value");
});

test("local diagnostics distinguish skipped entries from incomplete section responses", async () => {
  for (const variant of ["json", "schema", "reference", "evidence", "limit"]) {
    let calls = 0;
    const handlers = createMjopImportHandlers({ fetcher: async (url) => {
      if (url.endsWith("/api/show")) return Response.json(info);
      calls++;
      if (calls === 1) return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(empty()) } });
      const data = empty();
      if (variant === "schema") data.energy = [{ carrier: "PRIVATE_BAD_CARRIER", amount: 10, unit: "kWh", periodStart: "", periodEnd: "", scope: "Common areas", page: 3, quote: "PRIVATE_QUOTE" }];
      if (variant === "reference") data.notes = [{ componentKey: "PRIVATE_BAD_REFERENCE", text: "PRIVATE_FINDING", page: 3, quote: "PRIVATE_QUOTE" }];
      if (variant === "evidence") data.notes = [{ componentKey: null, text: "PRIVATE_FINDING", page: 3, quote: "PRIVATE_INVENTED_QUOTE" }];
      return Response.json({ done: true, done_reason: variant === "limit" ? "length" : "stop", message: { content: variant === "json" ? "PRIVATE_RAW_INVALID_JSON" : JSON.stringify(data) } });
    } });
    const response = await handlers.POST(await request());
    const partial = ["schema", "reference", "evidence"].includes(variant);
    assert.equal(response.status, partial ? 200 : 422);
    const report = await response.json();
    const diagnostic = partial ? report.review.skippedEntries[0] : report.diagnostics;
    if (partial) { assert.equal(report.review.skippedEntryCount, 1); assert.equal(report.extraction.notes.length, 0); assert.equal(report.extraction.energy.length, 0); }
    assert.equal(diagnostic.section, 2);
    if (!partial) assert.equal(diagnostic.sectionCount, 2);
    assert.deepEqual(diagnostic.pages, [3]);
    if (!partial) assert.equal(diagnostic.provider, "Ollama");
    assert.equal(diagnostic.stage, variant === "reference" ? "schema" : variant === "limit" ? "model_output" : variant);
    assert.equal(diagnostic.issues[0].code, { json: "invalid_json", schema: "invalid_value", reference: "unresolved_reference", evidence: "source_not_found", limit: "output_limit" }[variant]);
    assert.ok(!JSON.stringify(report).includes("PRIVATE"));
    if (!partial) assert.ok(!("extraction" in report));
  }
});

test("terminal self-test uses local Ollama only and prints a summary without saving or dumping model data", { timeout: 10000 }, async () => {
  const mock = createServer(async (req, res) => {
    for await (const _ of req) { /* drain body */ }
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/show") { res.end(JSON.stringify(info)); return; }
    const data = empty();
    data.facts = [
      { field: "name", valueText: "VvE Test", valueNumber: null, page: 1, quote: "VvE Test" },
      { field: "constructionYear", valueText: null, valueNumber: 1985, page: 1, quote: "Bouwjaar 1985" },
    ];
    res.end(JSON.stringify({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } }));
  });
  mock.listen(0, "127.0.0.1"); await once(mock, "listening");
  try {
    const child = spawn(process.execPath, ["--experimental-strip-types", "scripts/diagnose-mjop.mjs", "--self-test"], {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, MJOP_PROVIDER: "openai", OPENAI_API_KEY: "PRIVATE_KEY", OLLAMA_BASE_URL: "http://127.0.0.1:" + mock.address().port, OLLAMA_MJOP_MODEL: "qwen3:14b" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "", errors = "";
    child.stdout.on("data", (v) => { output += v; }); child.stderr.on("data", (v) => { errors += v; });
    const [code] = await once(child, "exit");
    assert.equal(code, 0, output + errors);
    const summary = JSON.parse(output.slice(output.indexOf("{")));
    assert.equal(summary.status, "passed");
    assert.equal(summary.provider, "Ollama");
    assert.equal(summary.counts.facts, 2);
    assert.ok(!output.includes("VvE Test"));
    assert.ok(!output.includes("PRIVATE_KEY"));
    assert.ok(!output.includes('"extraction"'));
  } finally { mock.closeAllConnections(); mock.close(); }
});
