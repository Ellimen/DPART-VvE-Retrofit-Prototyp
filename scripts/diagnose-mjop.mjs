import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { PDFDocument } from "pdf-lib";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";
import { maxPdfBytes, buildingFactConflicts } from "../lib/mjop-schema.ts";

const args = process.argv.slice(2);
if (args.length !== 1 || args[0] === "--help") {
  console.log('Usage: npm run diagnose:pdf -- --self-test\n   or: npm run diagnose:pdf -- "path/to/report.pdf"\nUses local Ollama only. It never writes to SQLite or calls OpenAI.');
  process.exitCode = args[0] === "--help" ? 0 : 1;
} else {
  try {
    const selfTest = args[0] === "--self-test";
    let bytes;
    if (selfTest) {
      const pdf = await PDFDocument.create();
      pdf.addPage().drawText("Meerjarenonderhoudsplan\nVvE Test\nBouwjaar 1985\nAantal woningen: 24\nLocatie: Eindhoven", { x: 30, y: 700, size: 12 });
      pdf.addPage().drawText("Dak hoofdgebouw\nDakoppervlakte: 200 m2\nConditie: 3\nGepland: dakbedekking vervangen in 2030\nKosten: EUR 12000 exclusief btw", { x: 30, y: 700, size: 12 });
      bytes = await pdf.save();
    } else {
      let info;
      try { info = await stat(args[0]); }
      catch { throw new Error("Could not open the PDF. Check its path and file permissions."); }
      if (!info.isFile() || !info.size || info.size > maxPdfBytes || !args[0].toLowerCase().endsWith(".pdf")) throw new Error("Choose a non-empty PDF of 10 MB or less.");
      try { bytes = await readFile(args[0]); }
      catch { throw new Error("Could not read the PDF. Check its path and file permissions."); }
    }
    console.log("Testing local Ollama import. This may take several minutes; press Ctrl+C to cancel. No building data will be saved.");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    process.once("SIGINT", cancel);
    try {
      const body = new FormData();
      body.append("file", new File([bytes], selfTest ? "synthetic-self-test.pdf" : basename(args[0]), { type: "application/pdf" }));
      const result = await createMjopImportHandlers({ provider: "ollama" }).POST(new Request("http://localhost/api/mjop-import", { method: "POST", body, signal: controller.signal }));
      const data = await result.json();
      if (!result.ok) {
        console.log(JSON.stringify({ status: "failed", httpStatus: result.status, error: data.error, ...(data.diagnostics ? { diagnostics: data.diagnostics } : {}) }, null, 2));
        process.exitCode = 1;
      } else {
        const counts = Object.fromEntries(["facts", "components", "maintenance", "energy", "notes", "properties", "warnings"].map((key) => [key, data.extraction[key].length]));
        const conflictingFields = buildingFactConflicts(data.extraction.facts);
        const expectedFactsFound = !selfTest || !conflictingFields.some((r) => ["name", "constructionYear"].includes(r.field)) && data.extraction.facts.some((r) => r.field === "name" && r.valueText === "VvE Test") && data.extraction.facts.some((r) => r.field === "constructionYear" && r.valueNumber === 1985);
        console.log(JSON.stringify({ status: !expectedFactsFound ? "self_test_missing_facts" : (conflictingFields.length || data.review?.skippedEntryCount) ? "review_required" : "passed", provider: data.provider, model: data.model, pageCount: data.document.pageCount, counts, ...(data.review ? { review: data.review } : {}), ...(conflictingFields.length ? { conflictingFields, message: "Analysis completed. Choose among conflicting values in the import preview before saving." } : {}), ...(expectedFactsFound ? {} : { error: "The response is valid, but the synthetic building name and construction year were not both extracted correctly." }) }, null, 2));
        if (!expectedFactsFound) process.exitCode = 1;
      }
    } finally { process.removeListener("SIGINT", cancel); }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "The diagnostic test could not be completed.");
    process.exitCode = 1;
  }
}
