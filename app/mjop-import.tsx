"use client";

import { useEffect, useRef, useState } from "react";
import { applyMjopImport, importCandidates, toggleImportCandidate } from "../lib/mjop-import";
import { maxPdfBytes, maxPdfPages, buildingFactConflicts, factLabels, type ImportPreview, type ImportDiagnostics } from "../lib/mjop-schema";
import { useAssessment } from "./assessment-state";

type Configuration = { configured: boolean; provider: string; model: string; message?: string };

export function MjopImport({ onApplied }: { onApplied: () => void }) {
  const { draft, setDraft, loading, saving } = useAssessment();
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [configError, setConfigError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [diagnostics, setDiagnostics] = useState<ImportDiagnostics | null>(null);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [fresh, setFresh] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const latestDraft = useRef(draft);
  const [previewBase, setPreviewBase] = useState("");
  useEffect(() => { latestDraft.current = draft; }, [draft]);

  async function checkConfiguration() {
    setConfigError("");
    try {
      const response = await fetch("/api/mjop-import", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not check the import configuration.");
      setConfiguration(await response.json());
    } catch { setConfigError("Could not check whether AI import is configured. Please retry."); }
  }
  useEffect(() => { void checkConfiguration(); return () => controller.current?.abort(); }, []);
  useEffect(() => {
    if (!file) { setPdfUrl(""); return; }
    const url = URL.createObjectURL(file);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function analyse() {
    if (!file || !draft || busy || saving) return;
    setError(""); setDiagnostics(null); setMessage(""); setPreview(null); setFresh(false);
    if (!file.name.toLowerCase().endsWith(".pdf") || !file.size || file.size > maxPdfBytes) { setError("Choose a non-empty PDF of 10 MB or less."); return; }
    const currentController = new AbortController();
    controller.current = currentController;
    setBusy(true);
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch("/api/mjop-import", { method: "POST", body, signal: currentController.signal });
      const data = await response.json();
      if (!response.ok) { setDiagnostics(data.diagnostics ?? null); throw new Error(data.error ?? "The PDF analysis failed."); }
      if (currentController.signal.aborted) return;
      const result = data as ImportPreview;
      const currentDraft = latestDraft.current ?? draft;
      setPreview(result);
      setPreviewBase(JSON.stringify(currentDraft));
      setChecked(importCandidates(currentDraft, result).filter((r) => r.selected).map((r) => r.id));
      setMessage(result.review?.skippedEntryCount ? `Analysis completed with ${result.review.skippedEntryCount} skipped proposals. Review the skipped entries and the usable proposals before applying them.` : "Analysis complete. Check the proposals and their source pages before applying them.");
      requestAnimationFrame(() => statusRef.current?.focus());
    } catch (error) {
      if (!currentController.signal.aborted) setError(error instanceof Error ? error.message : "The PDF analysis failed. No data was changed.");
    } finally { if (controller.current === currentController) { controller.current = null; setBusy(false); } }
  }

  function apply() {
    if (!draft || !preview || !checked.length) return;
    if (JSON.stringify(draft) !== previewBase) {
      setPreviewBase(JSON.stringify(draft));
      setChecked(importCandidates(draft, preview, fresh).filter((r) => r.selected).map((r) => r.id));
      setError("The building draft changed while this preview was open. The proposals have been refreshed; review your selection again before applying.");
      return;
    }
    try {
      const result = applyMjopImport(draft, preview, checked, fresh);
      setDraft(result);
      setPreview(null);
      setError("");
      setMessage("Selected PDF information added to the draft. Review 1.3, then use Save building data to update 2.1.1.");
      onApplied();
      requestAnimationFrame(() => statusRef.current?.focus());
    } catch (error) { setError(error instanceof Error ? error.message : "The selected data could not be applied. Your existing draft is unchanged."); }
  }

  const candidates = draft && preview ? importCandidates(draft, preview, fresh) : [];
  const sections = [...new Set(candidates.map((r) => r.section))];
  const conflicts = preview ? buildingFactConflicts(preview.extraction.facts) : [];

  return <section className="card mjop-import" aria-labelledby="mjop-import-title">
    <div className="row"><h2 id="mjop-import-title">Import building information from PDF</h2><span className="status">{configuration?.provider === "Ollama" ? "Local AI import" : "AI-assisted import"}</span></div>
    <p>Upload any PDF to extract relevant building information, such as a maintenance plan, energy report, inspection or quotation. You choose which extracted values to add before saving.</p>
    {configuration && <p className="muted">{configuration.provider === "Ollama" ? "PDF text is read on the app's computer and analyzed by its local Ollama model. No OpenAI key or API credits are needed. Scans need a searchable text layer (OCR) first." : configuration.provider === "OpenAI" ? "The PDF is sent to OpenAI for analysis. API usage costs apply." : "Choose Ollama or OpenAI in the server configuration before importing."} Only the values you apply and save are stored in the building record. Keep the original PDF for future reference.</p>}
    {!configuration && !configError && <p role="status">Checking import availability…</p>}
    {configError && <p role="alert">{configError} <button type="button" className="quiet" onClick={() => void checkConfiguration()}>Retry</button></p>}
    {configuration && <div className="import-setup">
      <p role="status"><strong>{configuration.configured ? configuration.provider + " ready · " + configuration.model : "Import is not ready yet."}</strong>{configuration.message && <> {configuration.message}</>}</p>
      {configuration.provider === "Ollama" && <details open={!configuration.configured}><summary>Set up the local model</summary><ol>
        <li>Install and start <a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">Ollama</a> on the same computer that runs this app.</li>
        <li>In a terminal, download the configured model: <code>ollama pull {configuration.model}</code>. This is a one-time download; the default Qwen3 14B model is about 9.3 GB.</li>
        <li>Select <strong>Check again</strong>. Once the model is ready, choose your PDF and analyze it.</li>
      </ol><p>Local models only. This import blocks cloud models and never falls back to OpenAI. If you change the model, set <code>OLLAMA_MJOP_MODEL</code> in <code>.env.local</code> and restart the app.</p></details>}
      {configuration.provider === "OpenAI" && !configuration.configured && <p>Add <code>OPENAI_API_KEY</code> to <code>.env.local</code> and restart the app, or set <code>MJOP_PROVIDER=ollama</code> to use a local model.</p>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void checkConfiguration()}>Check again</button>
    </div>}
    <form className="import-upload" onSubmit={(event) => { event.preventDefault(); void analyse(); }}>
      <label className="assessment-field"><span>PDF · up to 10 MB and {maxPdfPages} pages</span><input type="file" accept="application/pdf,.pdf" disabled={busy || saving || loading} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); setChecked([]); setError(""); setDiagnostics(null); setMessage(""); setFresh(false); }} /></label>
      <div className="assessment-buttons"><button type="submit" className="primary" disabled={!file || !configuration?.configured || busy || saving || !draft}>{busy ? "Analyzing PDF…" : "Analyze PDF"}</button>{busy && <button type="button" className="secondary" onClick={() => { controller.current?.abort(); setMessage("Analysis cancelled. No building data was changed."); }}>Cancel analysis</button>}{pdfUrl && <a className="secondary" href={pdfUrl} target="_blank" rel="noopener noreferrer">Open selected PDF</a>}</div>
    </form>
    <p className="import-message" role="status" aria-live="polite" ref={statusRef} tabIndex={-1}>{busy ? configuration?.provider === "Ollama" ? "Reading PDF text and analyzing it in small sections on your computer. The first run loads the model; longer reports can take several minutes. You can cancel at any time." : "Reading the report and preparing proposals. This can take a few minutes." : message}</p>
    {error && <div className="form-error import-error" role="alert">{error}</div>}
    {diagnostics && <details className="import-section" open>
      <summary>Import diagnostics</summary>
      <p>{diagnostics.provider} · {diagnostics.model} · Stage: <strong>{diagnostics.stage}</strong>{diagnostics.section !== undefined && <> · Section {diagnostics.section} of {diagnostics.sectionCount}</>}{diagnostics.pages?.length ? <> · PDF {diagnostics.pages.length === 1 ? "page" : "pages"} {diagnostics.pages.join(", ")}</> : null}{diagnostics.attempt !== undefined && <> · Attempt {diagnostics.attempt} of {diagnostics.maxAttempts}</>}</p>
      <ul>{diagnostics.issues.map((issue, i) => <li key={i}><code>{issue.path}</code>: {issue.message} <span className="muted">({issue.code})</span></li>)}</ul>
      <p className="muted">This report contains validation rules and field positions, without PDF text or extracted building values. Copy it when asking for help.</p>
      <button type="button" className="secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2)); setMessage("Diagnostic report copied."); }
        catch { setMessage("Clipboard access is unavailable. Select and copy the diagnostic text below."); }
      }}>Copy diagnostics</button>
      <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(diagnostics, null, 2)}</pre>
    </details>}
    {preview && draft && <div className="import-preview">
      <h3>Review extracted information</h3>
      <p className="muted">{preview.document.filename} · {preview.document.pageCount} pages · {preview.provider ? preview.provider + " · " : ""}{preview.model}. Check every proposed value and source quote against the PDF.</p>
      {!!preview.review?.skippedEntryCount && <aside className="example-output"><strong>{preview.review.skippedEntryCount} proposals were skipped</strong>
        <p>These proposals did not pass validation and cannot be selected. Skipped proposals do not replace existing building values. Check the source pages and fill missing information manually in 1.3.</p>
        <ul>{preview.review.skippedEntries.map((entry, i) => <li key={i}><strong>{entry.field ? factLabels[entry.field] : entry.path}</strong> · Section {entry.section} · PDF pages {entry.pages.join(", ")}
          <ul>{entry.issues.map((issue, j) => <li key={j}><code>{issue.path}</code>: {issue.message}</li>)}</ul>
        </li>)}</ul>
        {preview.review.skippedEntryCount > preview.review.skippedEntries.length && <p>Showing {preview.review.skippedEntries.length} of {preview.review.skippedEntryCount} skipped proposals. Split the report into smaller PDFs to inspect the remaining details.</p>}
      </aside>}
      {conflicts.length > 0 && <aside className="example-output"><strong>Different values need your review</strong><ul>{conflicts.map((conflict) => <li key={conflict.field}>{conflict.label} · PDF pages {conflict.pages.join(", ")}. Choose at most one alternative below; none is preselected.</li>)}</ul></aside>}
      {!!preview.extraction.warnings.length && <aside className="example-output"><strong>Document checks</strong><ul>{preview.extraction.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></aside>}
      <label className="import-fresh"><input type="checkbox" checked={fresh} onChange={(event) => { const value = event.target.checked; setFresh(value); setChecked(importCandidates(draft, preview, value).filter((r) => r.selected).map((r) => r.id)); }} /><span>Start a new building record from this PDF. This replaces the current draft, including example data, when you apply the selection.</span></label>
      {!fresh && <p>Existing building values are unchecked by default. Check a value to replace it. Matching components only receive missing information; existing entries are retained.</p>}
      {fresh && <p className="example-output">The saved record stays unchanged until you save the new draft. Unselected and missing information will be empty in the new record.</p>}
      <div className="assessment-buttons"><button type="button" className="secondary" onClick={() => setChecked(candidates.filter((r) => r.selected).map((r) => r.id))}>Select suggested entries</button><button type="button" className="quiet" onClick={() => setChecked([])}>Clear selection</button></div>
      {!candidates.length && <p>{preview.review?.skippedEntryCount ? "No usable proposals remain after validation. Review the skipped entries above or enter the information manually." : "No usable building information was found. Read the document checks above or try another report."}</p>}
      {sections.map((section) => <details className="import-section" key={section} open={section === "Building"}>
        <summary>{section} · {candidates.filter((r) => r.section === section && checked.includes(r.id)).length} selected / {candidates.filter((r) => r.section === section).length} found</summary>
        {candidates.filter((r) => r.section === section).map((r) => <article className="import-candidate" key={r.id}>
          <label className="import-choice"><input type="checkbox" checked={checked.includes(r.id)} onChange={(event) => setChecked((current) => toggleImportCandidate(current, candidates, r.id, event.target.checked))} /><strong>{r.title}</strong></label>
          {r.conflict && <p className="muted">Alternative for this field. Selecting it deselects the other values for {r.title}.</p>}
          <p><strong>From PDF:</strong> {r.proposed}</p><p className="muted"><strong>Current:</strong> {r.existing}</p>
          {(r.sources ?? [{ page: r.page, quote: r.quote }]).map((evidence, i) => <div key={i}><blockquote>{evidence.quote}</blockquote>
            {pdfUrl && <a href={pdfUrl + "#page=" + evidence.page} className="source" target="_blank" rel="noopener noreferrer">Check PDF page {evidence.page}</a>}
          </div>)}
        </article>)}
      </details>)}
      <div className="import-apply"><button type="button" className="primary" disabled={!checked.length || saving} onClick={apply}>Apply {checked.length} selected {checked.length === 1 ? "entry" : "entries"} to draft</button><button type="button" className="secondary" onClick={() => { setPreview(null); setMessage("Import preview dismissed. No building data was changed."); }}>Dismiss preview</button></div>
    </div>}
  </section>;
}
