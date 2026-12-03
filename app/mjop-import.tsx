"use client";

import { useEffect, useRef, useState } from "react";
import { applyMjopImport, importCandidates } from "../lib/mjop-import";
import { maxPdfBytes, maxPdfPages, type ImportPreview, type ImportDiagnostics } from "../lib/mjop-schema";
import { useAssessment } from "./assessment-state";
import { Icon } from "./icons";
import { PdfProposals } from "./pdf-proposals";

type Configuration = { configured: boolean; provider: string; model: string; message?: string };

export function MjopImport({ onApplied, detail = "compact" }: { onApplied: () => void; detail?: "compact" | "detailed" }) {
  const detailed = detail === "detailed";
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
    setError(""); setDiagnostics(null); setMessage(""); setPreview(null);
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
      setChecked(importCandidates(draft, preview).filter((r) => r.selected).map((r) => r.id));
      setError("The building draft changed while this preview was open. The proposals have been refreshed; review your selection again before applying.");
      return;
    }
    try {
      const result = applyMjopImport(draft, preview, checked);
      setDraft(result);
      setPreview(null);
      setError("");
      setMessage("Selected PDF information added to the draft. Review 1.3, then use Save building data to update 2.1.1.");
      onApplied();
    } catch (error) { setError(error instanceof Error ? error.message : "The selected data could not be applied. Your existing draft is unchanged."); }
  }

  const candidates = draft && preview ? importCandidates(draft, preview, false, checked) : [];

  return <section className="card mjop-import" aria-labelledby="mjop-import-title">
    <div className="row"><h2 id="mjop-import-title" className="section-title"><Icon name="upload" />Import building information from PDF</h2><span className="status">{configuration?.provider === "Ollama" ? "Local AI import" : "AI-assisted import"}</span></div>
    <p>Choose a PDF, review the extracted information, then add your selection to this building.</p>
    {detailed && <p className="muted">{configuration?.provider === "OpenAI" ? "The PDF is sent to OpenAI for analysis. API usage costs apply." : "Analysis uses the local model on the app’s computer. Scanned pages need searchable text (OCR)."} Keep the original PDF to check sources. Only applied and saved values become part of the building record.</p>}
    {!detailed && configuration?.provider === "OpenAI" && <p className="muted">This sends the PDF to OpenAI. API usage costs apply.</p>}
    {!configuration && !configError && <p role="status">Checking import availability…</p>}
    {configError && <p role="alert">{configError} <button type="button" className="quiet" onClick={() => void checkConfiguration()}>Retry</button></p>}
    {configuration && <div className="import-availability"><span role="status">{configuration.configured ? <><Icon name="check" />{configuration.provider === "Ollama" ? "Local analysis ready" : "AI import configured"}{detailed && " · " + configuration.model}</> : "PDF analysis is currently unavailable. Check your model connection."}</span><button type="button" className="quiet" disabled={busy} onClick={() => void checkConfiguration()}>Check again</button></div>}
    <form className="import-upload" onSubmit={(event) => { event.preventDefault(); void analyse(); }}>
      <label className="assessment-field"><span>PDF · up to 10 MB and {maxPdfPages} pages</span><input type="file" accept="application/pdf,.pdf" disabled={busy || saving || loading} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); setChecked([]); setError(""); setDiagnostics(null); setMessage(""); }} /></label>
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
    {preview && draft && <PdfProposals preview={preview} candidates={candidates} checked={checked} onChecked={setChecked} onSuggested={() => setChecked(importCandidates(draft, preview).filter(r => r.selected).map(r => r.id))} detail={detail} pdfUrl={pdfUrl} saving={saving} onApply={apply} onDismiss={() => { setPreview(null); setMessage("Import preview dismissed. No building data was changed."); }} />}

  </section>;
}
