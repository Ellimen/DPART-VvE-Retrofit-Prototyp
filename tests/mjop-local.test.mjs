import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";
import { defaultLocalModel, localTextBatches, mergeLocalExtractions, readLocalPdfText } from "../lib/mjop-local.ts";
import { parseMjopExtraction } from "../lib/mjop-schema.ts";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const modelInfo = () => ({ details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen3.context_length": 40960 } });
const modelResponse = (data) => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
const roof = (page = 2, key = "roof") => ({ key, name: "Garage roof", kind: "Roof", location: "Garage", areaM2: 80, condition: 3, insulation: "", notes: "", page, quote: "Garage dak 80 m2 conditie 3" });
const plan = (page, componentKey = "roof") => ({ componentKey, action: "Replace garage roof", year: 2030, cost: 10000, costBasis: "Excluding VAT", cycleYears: 20, page, quote: "Garage dak vervangen 2030 10000 excl. btw" });
async function pdfBytes(texts) {
  const pdf = await PDFDocument.create();
  for (const text of texts) { const page = pdf.addPage(); if (text) page.drawText(text, { x: 30, y: 700, size: 12 }); }
  return pdf.save();
}
function upload(bytes, signal) {
  const body = new FormData(); body.append("file", new File([bytes], "local.pdf", { type: "application/pdf" }));
  return new Request("http://localhost/api/mjop-import", { method: "POST", body, signal });
}
function section(body) {
  const text = body.messages[1].content;
  return JSON.parse(text.slice(text.indexOf("\n") + 1, text.indexOf("\nReturn JSON following")));
}

test("local PDF reading preserves physical pages and extracts actual PDF text", async () => {
  const bytes = await pdfBytes(["", "VvE Example\nBouwjaar 1990", "Garage dak 80 m2 conditie 3"]);
  const pages = await readLocalPdfText(bytes, 3, new AbortController().signal);
  assert.deepEqual(pages.map((p) => p.page), [1, 2, 3]);
  assert.equal(pages[0].text, "");
  assert.match(pages[1].text, /Bouwjaar 1990/);
  assert.match(pages[2].text, /Garage dak 80 m2 conditie 3/);
  assert.ok(bytes.length > 0, "PDF parsing must not detach the original bytes used for hashing");
});

test("long local pages are split with overlap without dropping the end or page numbers", () => {
  const text = Array.from({ length: 3500 }, (_, i) => "row" + i).join(" ");
  const batches = localTextBatches([{ page: 7, text }, { page: 8, text: "" }]);
  assert.ok(batches.length > 1);
  assert.ok(batches.every((b) => b.reduce((n, p) => n + p.text.length, 0) <= 9000));
  assert.ok(batches.flat().every((p) => p.page === 7));
  for (let i = 0; i < 3500; i++) assert.ok(batches.flat().some((p) => p.text.includes("row" + i)), "row " + i);
  assert.ok(batches.flat().at(-1).text.endsWith("row3499"));
  assert.deepEqual(localTextBatches([{ page: 2, text: "Bouwjaar 1990" }]), [[{ page: 2, text: "Bouwjaar 1990" }]], "short pages can still contain useful facts");
});

test("Ollama is the default and readiness checks only model metadata without cloud calls", async () => {
  const calls = [];
  const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
    calls.push(url);
    assert.equal(url, "http://127.0.0.1:11434/api/show");
    assert.equal(options.redirect, "error");
    assert.equal(JSON.parse(options.body).model, defaultLocalModel);
    assert.equal(options.headers.Authorization, undefined);
    return Response.json(modelInfo());
  } });
  const config = await (await handlers.GET()).json();
  assert.equal(config.provider, "Ollama");
  assert.equal(config.configured, true);
  assert.equal(config.model, "qwen3:14b");
  assert.equal(calls.length, 1);
});

test("missing Ollama or model gives actionable setup messages and never falls back to OpenAI", async () => {
  for (const missingModel of [false, true]) {
    let calls = 0;
    const handlers = createMjopImportHandlers({ apiKey: "unused-openai-secret", fetcher: async (url) => {
      calls++; assert.ok(url.endsWith("/api/show"));
      if (missingModel) return Response.json({ error: "private error" }, { status: 404 });
      throw new Error("connection refused private error");
    } });
    const config = await (await handlers.GET()).json();
    assert.equal(config.configured, false);
    assert.match(config.message, missingModel ? /ollama pull qwen3:14b/ : /Install and start Ollama/);
    const response = await handlers.POST(upload(await pdfBytes(["Meerjarenonderhoudsplan VvE Example"])));
    assert.equal(response.status, 503);
    assert.ok(!(await response.text()).includes("private error"));
    assert.equal(calls, 2);
  }
});

test("cloud addresses, cloud tags and remote aliases are blocked before sending PDF content", async () => {
  for (const options of [
    { ollamaBaseUrl: "https://ollama.com" },
    { ollamaBaseUrl: "http://example.com:11434" },
    { ollamaBaseUrl: "http://127.0.0.1:11434/redirect" },
    { model: "qwen3:cloud" },
    { model: "safe-alias", remote: true },
  ]) {
    let calls = 0;
    const handlers = createMjopImportHandlers({ ...options, fetcher: async (url) => {
      calls++; assert.ok(url.endsWith("/api/show"));
      return Response.json({ ...modelInfo(), remote_host: "https://ollama.com", remote_model: "cloud-model" });
    } });
    assert.equal((await (await handlers.GET()).json()).configured, false);
    assert.equal((await handlers.POST(upload(await pdfBytes(["Meerjarenonderhoudsplan VvE Example"])))).status, 503);
    assert.equal(calls, options.remote ? 2 : 0);
  }
});

test("local analysis extracts text in batches, reconciles component keys and returns a reviewable preview", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
    assert.ok(url.startsWith("http://127.0.0.1:11434/"));
    if (url.endsWith("/api/show")) return Response.json(modelInfo());
    assert.ok(url.endsWith("/api/chat")); calls++;
    const body = JSON.parse(options.body);
    assert.equal(body.stream, false);
    assert.equal(body.think, false);
    assert.equal(body.format.additionalProperties, false);
    assert.equal(body.options.num_ctx, 16384);
    assert.ok(!options.body.includes("base64"));
    assert.ok(!options.body.includes("unused-openai-secret"));
    const batch = section(body);
    const data = empty();
    if (batch.some((p) => p.page === 1)) {
      data.facts = [{ field: "name", valueText: "VvE Example", valueNumber: null, page: 1, quote: "VvE Example" }];
      data.components = [roof()];
    } else {
      data.components = [roof(3, "garage-2")];
      data.maintenance = [plan(3, "garage-2")];
    }
    return modelResponse(data);
  } });
  const bytes = await pdfBytes(["Meerjarenonderhoudsplan\nVvE Example", "Garage dak 80 m2 conditie 3", "Garage dak 80 m2 conditie 3\nGarage dak vervangen 2030 10000 excl. btw"]);
  const response = await handlers.POST(upload(bytes));
  assert.equal(response.status, 200, await response.clone().text());
  const result = await response.json();
  assert.equal(result.provider, "Ollama");
  assert.equal(result.model, "qwen3:14b");
  assert.equal(result.document.pageCount, 3);
  assert.match(result.document.sha256, /^[a-f0-9]{64}$/);
  assert.equal(result.extraction.components.length, 1);
  assert.equal(result.extraction.maintenance[0].componentKey, result.extraction.components[0].key);
  assert.equal(result.extraction.maintenance[0].page, 3);
  assert.ok(result.extraction.warnings.some((w) => /table layout/.test(w)));
  assert.equal(calls, 2);
  parseMjopExtraction(result.extraction, 3);
});

test("PDFs without usable text require OCR, while mixed PDFs warn and preserve physical source pages", async () => {
  let chatCalls = 0;
  const handlers = createMjopImportHandlers({ fetcher: async (url) => {
    if (url.endsWith("/api/show")) return Response.json(modelInfo());
    chatCalls++;
    const data = empty(); data.facts = [{ field: "name", valueText: "VvE Example", valueNumber: null, page: 2, quote: "VvE Example" }];
    return modelResponse(data);
  } });
  const scan = await handlers.POST(upload(await pdfBytes([""])));
  assert.equal(scan.status, 422);
  assert.match((await scan.json()).error, /OCR/);
  assert.equal(chatCalls, 0);
  const mixed = await handlers.POST(upload(await pdfBytes(["", "Meerjarenonderhoudsplan VvE Example"])));
  assert.equal(mixed.status, 200);
  const result = await mixed.json();
  assert.equal(result.extraction.facts[0].page, 2);
  assert.ok(result.extraction.warnings.some((w) => /readable text: 1/.test(w)));
});

test("bad proposals are skipped while incomplete or structurally unreadable responses fail", async () => {
  for (const variant of ["quote", "page", "limit", "bad-json", "schema", "remote"]) {
    const handlers = createMjopImportHandlers({ fetcher: async (url) => {
      if (url.endsWith("/api/show")) return Response.json(modelInfo());
      const data = empty(); data.facts = [{ field: "name", valueText: "VvE Example", valueNumber: null, page: variant === "page" ? 1 : 2, quote: variant === "quote" ? "Invented evidence" : "VvE Example" }];
      if (variant === "limit") return Response.json({ done: true, done_reason: "length", message: { content: JSON.stringify(data) } });
      if (variant === "bad-json") return Response.json({ done: true, done_reason: "stop", message: { content: "no JSON" } });
      if (variant === "schema") return modelResponse({ facts: [] });
      if (variant === "remote") return Response.json({ done: true, remote_host: "https://ollama.com" });
      return modelResponse(data);
    } });
    const result = await handlers.POST(upload(await pdfBytes(["", "Meerjarenonderhoudsplan VvE Example"])));
    if (["quote", "page"].includes(variant)) {
      assert.equal(result.status, 200, variant); const data = await result.json();
      assert.equal(data.extraction.facts.length, 0); assert.equal(data.review.skippedEntryCount, 1);
    } else { assert.equal(result.status, variant === "remote" ? 503 : 422, variant); assert.ok(!(await result.text()).includes('"extraction"')); }
  }
});

test("batch conflicts remain visible, preserve the first source, and duplicate actions are combined", () => {
  const first = empty(), second = empty();
  first.facts = [{ field: "constructionYear", valueNumber: 1990, valueText: null, page: 1, quote: "Bouwjaar 1990" }];
  first.components = [roof()]; first.maintenance = [plan(2)];
  second.facts = [{ field: "constructionYear", valueNumber: 1991, valueText: null, page: 3, quote: "Bouwjaar 1991" }];
  second.components = [{ ...roof(3, "other"), areaM2: 99 }]; second.maintenance = [plan(3, "other")];
  const data = mergeLocalExtractions([first, second], []);
  assert.equal(data.components.length, 1);
  assert.equal(data.components[0].areaM2, 80);
  assert.equal(data.components[0].page, 2);
  assert.equal(data.maintenance.length, 1);
  assert.equal(data.facts[0].valueNumber, 1990);
  assert.equal(data.facts[1].valueNumber, 1991);
  assert.ok(data.warnings.some((w) => /Conflicting constructionYear/.test(w)));
  assert.ok(data.warnings.some((w) => /Additional or conflicting details/.test(w)));
  parseMjopExtraction(data, 3);
});

test("excessive combined records fail without truncating the extraction", () => {
  const first = empty(), second = empty();
  first.notes = Array.from({ length: 100 }, (_, i) => ({ componentKey: null, text: "Check " + i, page: 1, quote: "Finding" }));
  second.notes = [{ componentKey: null, text: "Additional check", page: 3, quote: "Finding" }];
  assert.throws(() => mergeLocalExtractions([first, second], []), error => {
    assert.equal(error.code, "record_limit"); assert.equal(error.path, "notes");
    assert.match(error.message, /notes: 101 proposals, maximum 100/); assert.match(error.message, /not a timeout/); return true;
  });
});

test("combined category capacity produces a quantity diagnostic rather than a timeout", async () => {
  let calls = 0;
  const handlers = createMjopImportHandlers({ fetcher: async url => {
    if (url.endsWith("/api/show")) return Response.json(modelInfo());
    const data = empty(); const page = ++calls === 1 ? 1 : 3;
    data.notes = Array.from({ length: page === 1 ? 100 : 1 }, (_, i) => ({ componentKey: null, text: "PRIVATE_FINDING_" + page + "_" + i, page, quote: "Finding" }));
    return modelResponse(data);
  } });
  const response = await handlers.POST(upload(await pdfBytes(["Meerjarenonderhoudsplan Finding VvE Example", "Finding report details", "Finding report details"])));
  assert.equal(response.status, 422); const report = await response.json();
  assert.match(report.error, /notes: 101 proposals, maximum 100/); assert.match(report.error, /not a timeout/);
  assert.equal(report.diagnostics.stage, "merge"); assert.equal(report.diagnostics.issues[0].path, "notes"); assert.equal(report.diagnostics.issues[0].code, "record_limit");
  assert.ok(!JSON.stringify(report).includes("PRIVATE")); assert.equal(calls, 2);
});

test("provider errors release the local import lock and do not expose error bodies", async () => {
  const handlers = createMjopImportHandlers({ fetcher: async (url) => url.endsWith("/api/show") ? Response.json(modelInfo()) : Response.json({ error: "private-path-and-secret" }, { status: 500 }) });
  const bytes = await pdfBytes(["Meerjarenonderhoudsplan VvE Example"]);
  for (let i = 0; i < 2; i++) {
    const result = await handlers.POST(upload(bytes));
    assert.equal(result.status, 502);
    assert.ok(!(await result.text()).includes("private-path-and-secret"));
  }
});

test("cancellation reaches Ollama and prevents further batches or a partial preview", { timeout: 10000 }, async () => {
  const controller = new AbortController();
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  const handlers = createMjopImportHandlers({ fetcher: async (url, options) => {
    if (url.endsWith("/api/show")) return Response.json(modelInfo());
    started();
    return new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(new DOMException("cancelled", "AbortError")), { once: true }));
  } });
  const pending = handlers.POST(upload(await pdfBytes(["Meerjarenonderhoudsplan VvE Example"]), controller.signal));
  await waiting; controller.abort();
  const response = await pending;
  assert.equal(response.status, 499);
  assert.match((await response.json()).error, /cancelled/);
});
