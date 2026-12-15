import { resolveMaintenanceComponents } from "./mjop-components.ts";
import { importRecordLimits } from "./record-limits.ts";
import { extractionIssues, ImportError } from "./mjop-common.ts";
import { checkLocalModel, extractWithOllama, defaultLocalModel, type LocalImportOptions } from "./mjop-local.ts";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { maxPdfBytes, maxPdfPages, parseMjopExtraction, buildingFactConflicts, type ImportPreview, type ImportReview } from "./mjop-schema.ts";

export function createMjopImportHandlers(options: LocalImportOptions = {}) {
  let analysing = false;
  const headers = { "Cache-Control": "no-store" };
  async function GET() {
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
      const result = await extractWithOllama(bytes, pageCount, request.signal, options);
      let extraction;
      let review: ImportReview | undefined = result.review;
      try { extraction = parseMjopExtraction(result.data, pageCount); }
      catch (error) { throw new ImportError("The combined PDF sections did not pass validation. No building data was changed.", 422, { provider: "Ollama", model: result.model, stage: "merge", issues: extractionIssues(error) }); }

      try { extraction = parseMjopExtraction(resolveMaintenanceComponents(extraction), pageCount); }
      catch (error) { throw new ImportError("The maintenance component links could not be validated. No data was imported.", 422, { provider: "Ollama", model: result.model, stage: "merge", issues: extractionIssues(error) }); }

      for (const conflict of buildingFactConflicts(extraction.facts)) {
        const warning = `Conflicting ${conflict.field} (${conflict.label}) values on PDF pages ${conflict.pages.join(", ")}. No alternative is preselected; review all values and sources.`;
        if (extraction.warnings.length < 30 && !extraction.warnings.includes(warning)) extraction.warnings.push(warning);
      }
      if ((Object.keys(importRecordLimits) as (keyof typeof importRecordLimits)[]).some(field => extraction[field].length === importRecordLimits[field])) {
        if (extraction.warnings.length < 30) extraction.warnings.push("A section reached its record limit. Check whether the PDF contains additional records.");
        else extraction.warnings[29] = "A section reached its record limit. Additional warnings may be omitted; split the report to review all records and warnings.";
      }
      const preview: ImportPreview = { document: { filename, sha256: createHash("sha256").update(bytes).digest("hex"), pageCount }, extraction, ...(review?.skippedEntryCount ? { review } : {}), model: result.model, provider: "Ollama", createdAt: new Date().toISOString() };
      return Response.json(preview, { headers });
    } catch (error) {
      if (error instanceof ImportError) return Response.json({ error: error.message, ...(error.diagnostics ? { diagnostics: error.diagnostics } : {}) }, { status: error.status, headers });
      return Response.json({ error: "The import could not be completed. No building data was changed." }, { status: 500, headers });
    } finally { analysing = false; }
  }
  return { GET, POST };
}
