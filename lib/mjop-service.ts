import { resolveMaintenanceComponents } from "./mjop-components.ts";
import { importRecordLimits } from "./record-limits.ts";
import { reviewExtractionRows } from "./pdf-row-review.ts";
import { extractionInstructions, extractionIssues, ImportError } from "./mjop-common.ts";
import { checkLocalModel, extractWithOllama, defaultLocalModel, type LocalImportOptions } from "./mjop-local.ts";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import * as z from "zod";
import { maxPdfBytes, maxPdfPages, mjopModelSchema, parseMjopExtraction, buildingFactConflicts, type ImportPreview, type ImportReview } from "./mjop-schema.ts";

export const defaultImportModel = "gpt-6.2-sol";

type ServiceOptions = LocalImportOptions & { provider?: "ollama" | "openai"; apiKey?: string };

function providerFor(options: ServiceOptions) {
  const provider = options.provider ?? process.env.MJOP_PROVIDER ?? "ollama";
  if (provider !== "ollama" && provider !== "openai") throw new ImportError("Set MJOP_PROVIDER to ollama or openai in .env.local and restart the app.", 503);
  return provider;
}

// OpenAI is used only when explicitly selected. There is no cloud fallback.
async function extractWithOpenAI(bytes: Uint8Array, filename: string, signal: AbortSignal, options: ServiceOptions) {
  const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
  if (!apiKey) throw new ImportError("OpenAI PDF import needs a server API key. Add OPENAI_API_KEY to .env.local and restart the app. Never paste the key into this form.", 503);
  const model = options.model ?? process.env.OPENAI_MJOP_MODEL ?? defaultImportModel;
  const schema = z.toJSONSchema(mjopModelSchema);
  delete schema.$schema;
  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs ?? 180_000)]),
      body: JSON.stringify({
        model, store: false, instructions: extractionInstructions, reasoning: { effort: "low" }, max_output_tokens: 24000,
        input: [{ role: "user", content: [
          { type: "input_file", filename, file_data: "data:application/pdf;base64," + Buffer.from(bytes).toString("base64") },
          { type: "input_text", text: "Extract supported building information from this PDF into the schema, regardless of document type. Cite physical PDF pages and short verbatim evidence. Keep unknown data unknown." },
        ] }],
        text: { format: { type: "json_schema", name: "mjop_building_import", strict: true, schema } },
      }),
    });
  } catch (error) {
    if (signal.aborted) throw new ImportError("Analysis was cancelled. No building data was changed.", 499);
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) throw new ImportError("Analysis timed out. Try a smaller PDF or retry. No data was changed.", 504);
    throw new ImportError("Could not reach OpenAI. Check the server connection and try again.", 502);
  }
  if (!response.ok) {
    // Provider error bodies can contain internal details; never expose or log keys/files.
    if (response.status === 401 || response.status === 403) throw new ImportError("OpenAI rejected the server credentials. Check OPENAI_API_KEY and the project's model access.", 502);
    if (response.status === 429) throw new ImportError("OpenAI's usage limit was reached. Check the API project's quota or retry later.", 429);
    if (response.status === 404) throw new ImportError("The configured import model is unavailable. Check OPENAI_MJOP_MODEL and your API access.", 502);
    throw new ImportError("OpenAI could not process this PDF. Check that the selected model accepts PDFs and structured output, or try a smaller document.", 502);
  }
  const result = await response.json() as { status?: string; output?: { type: string; content?: { type: string; text?: string }[] }[] };
  if (result.status !== "completed") throw new ImportError("The analysis did not finish. No partial data was imported. Try a smaller PDF.", 422);
  const content = result.output?.flatMap((item) => item.content ?? []) ?? [];
  if (content.some((item) => item.type === "refusal")) throw new ImportError("The model could not extract this document. No data was changed.", 422);
  const output = content.filter((item) => item.type === "output_text").map((item) => item.text ?? "").join("");
  if (!output) throw new ImportError("The model returned no extraction. Try another PDF.", 422);
  try { return { data: JSON.parse(output) as unknown, model }; }
  catch { throw new ImportError("The model returned an invalid extraction. No data was changed. Please retry.", 422); }
}

export function createMjopImportHandlers(options: ServiceOptions = {}) {
  let analysing = false;
  const headers = { "Cache-Control": "no-store" };
  async function GET() {
    let provider: "ollama" | "openai";
    try { provider = providerFor(options); }
    catch (error) { return Response.json({ configured: false, provider: "Unknown", model: "", message: (error as ImportError).message }, { headers }); }
    if (provider === "openai") return Response.json({ configured: Boolean(options.apiKey ?? process.env.OPENAI_API_KEY), provider: "OpenAI", model: options.model ?? process.env.OPENAI_MJOP_MODEL ?? defaultImportModel, maxBytes: maxPdfBytes, maxPages: maxPdfPages }, { headers });
    const model = options.model ?? process.env.OLLAMA_MJOP_MODEL ?? defaultLocalModel;
    try {
      await checkLocalModel(new AbortController().signal, options);
      return Response.json({ configured: true, provider: "Ollama", model, maxBytes: maxPdfBytes, maxPages: maxPdfPages }, { headers });
    } catch (error) {
      return Response.json({ configured: false, provider: "Ollama", model, message: error instanceof ImportError ? error.message : "Could not check the local model. Start Ollama and try again.", maxBytes: maxPdfBytes, maxPages: maxPdfPages }, { headers });
    }
  }
  async function POST(request: Request) {
    if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Start the import from the prototype itself." }, { status: 403, headers });
    if (analysing) return Response.json({ error: "A PDF analysis is already running. Wait for it to finish before starting another." }, { status: 429, headers });
    if (Number(request.headers.get("content-length")) > maxPdfBytes + 1_000_000) return Response.json({ error: "Use a PDF of 10 MB or less." }, { status: 413, headers });
    analysing = true;
    try {
      const provider = providerFor(options);
      if (provider === "openai" && !(options.apiKey ?? process.env.OPENAI_API_KEY)) throw new ImportError("Add OPENAI_API_KEY to the server's .env.local file and restart the app to enable OpenAI import.", 503);
      let form: FormData;
      try { form = await request.formData(); } catch { throw new ImportError("Upload a PDF using the file selector.", 400); }
      const file = form.get("file");
      if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".pdf")) throw new ImportError("Choose a PDF file.", 400);
      if (!file.size || file.size > maxPdfBytes) throw new ImportError("Use a non-empty PDF of 10 MB or less.", 413);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!Buffer.from(bytes.subarray(0, 1024)).includes(Buffer.from("%PDF-"))) throw new ImportError("The uploaded file is not a valid PDF.", 400);
      let pageCount: number;
      try {
        const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
        pageCount = pdf.getPageCount();
      } catch { throw new ImportError("The PDF could not be opened. Use an unencrypted, readable PDF.", 400); }
      if (!pageCount || pageCount > maxPdfPages) throw new ImportError("Use a PDF with 1–80 pages. Split longer reports into sections before importing.", 413);
      const filename = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 200);
      const result: { data: unknown; model: string; review?: ImportReview } = provider === "ollama"
        ? await extractWithOllama(bytes, pageCount, request.signal, options)
        : await extractWithOpenAI(bytes, filename, request.signal, options);
      let extraction;
      let review: ImportReview | undefined = result.review;
      try { extraction = parseMjopExtraction(result.data, pageCount); }
      catch (error) {
        if (provider === "openai") {
          try {
            const recovered = reviewExtractionRows(result.data, pageCount, { section: 1, pages: Array.from({ length: pageCount }, (_, i) => i + 1) });
            extraction = recovered.extraction; review = recovered.review;
          } catch {
            throw new ImportError("The extracted data did not pass validation. No building data was changed. Retry or review the PDF manually.", 422, { provider: "OpenAI", model: result.model, stage: "schema", issues: extractionIssues(error) });
          }
        } else throw new ImportError("The combined PDF sections did not pass validation. No building data was changed.", 422, { provider: "Ollama", model: result.model, stage: "merge", issues: extractionIssues(error) });
      }

      try { extraction = parseMjopExtraction(resolveMaintenanceComponents(extraction), pageCount); }
      catch (error) { throw new ImportError("The maintenance component links could not be validated. No data was imported.", 422, { provider: provider === "ollama" ? "Ollama" : "OpenAI", model: result.model, stage: "merge", issues: extractionIssues(error) }); }

      for (const conflict of buildingFactConflicts(extraction.facts)) {
        const warning = `Conflicting ${conflict.field} (${conflict.label}) values on PDF pages ${conflict.pages.join(", ")}. No alternative is preselected; review all values and sources.`;
        if (extraction.warnings.length < 30 && !extraction.warnings.includes(warning)) extraction.warnings.push(warning);
      }
      if ((Object.keys(importRecordLimits) as (keyof typeof importRecordLimits)[]).some(field => extraction[field].length === importRecordLimits[field])) {
        if (extraction.warnings.length < 30) extraction.warnings.push("A section reached its record limit. Check whether the PDF contains additional records.");
        else extraction.warnings[29] = "A section reached its record limit. Additional warnings may be omitted; split the report to review all records and warnings.";
      }
      const preview: ImportPreview = { document: { filename, sha256: createHash("sha256").update(bytes).digest("hex"), pageCount }, extraction, ...(review?.skippedEntryCount ? { review } : {}), model: result.model, provider: provider === "ollama" ? "Ollama" : "OpenAI", createdAt: new Date().toISOString() };
      return Response.json(preview, { headers });
    } catch (error) {
      if (error instanceof ImportError) return Response.json({ error: error.message, ...(error.diagnostics ? { diagnostics: error.diagnostics } : {}) }, { status: error.status, headers });
      return Response.json({ error: "The import could not be completed. No building data was changed." }, { status: 500, headers });
    } finally { analysing = false; }
  }
  return { GET, POST };
}
