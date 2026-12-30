"use client";

import { mjopImportAppliedEvent } from "../lib/mjop-intake";
import { MoreInformation } from "./more-information";
import { useProject } from "./project-context";
import { useEffect, useRef, useState } from "react";
import { applyMjopImport, importCandidates } from "../lib/mjop-import";
import { maxPdfBytes, maxPdfPages, type ImportPreview, type ImportDiagnostics } from "../lib/mjop-schema";
import { useAssessment } from "./assessment-state";
import { Icon } from "./icons";
import { PdfProposals } from "./pdf-proposals";

type Configuration = { configured: boolean; provider: string; model: string; message?: string };

export function MjopImport({ onApplied, detail = "compact" }: { onApplied: () => void; detail?: "compact" | "detailed" }) {
  const project = useProject();
  const detailed = detail === "detailed";
  const { draft, setDraft, loading, saving, answerMjop } = useAssessment();
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [configError, setConfigError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [uploadHighlighted, setUploadHighlighted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [diagnostics, setDiagnostics] = useState<ImportDiagnostics | null>(null);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const uploadRef = useRef<HTMLFormElement>(null);
  const analyseButtonRef = useRef<HTMLButtonElement>(null);
  const latestDraft = useRef(draft);
  const [previewBase, setPreviewBase] = useState("");
  useEffect(() => { latestDraft.current = draft; }, [draft]);

  async function checkConfiguration() {
    setConfigError("");
    try {
      const response = await project.request("/api/mjop-import", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not check the import configuration.");
      setConfiguration(await response.json());
    } catch { setConfigError("Could not check whether AI import is configured. Please retry."); }
  }
  useEffect(() => { void checkConfiguration(); return () => controller.current?.abort(); }, []);
  useEffect(() => {
    if (!file) { setPdfUrl(""); setUploadHighlighted(false); return; }
    const url = URL.createObjectURL(file);
    setPdfUrl(url);
    setUploadHighlighted(true);
    const panel = uploadRef.current?.closest<HTMLDetailsElement>("details.mjop-import");
    if (panel) panel.open = true;
    const frame = requestAnimationFrame(() => {
      uploadRef.current?.scrollIntoView({ block: "center", behavior: "instant" });
      const target = analyseButtonRef.current;
      if (target && !target.disabled) target.focus({ preventScroll: true });
      else uploadRef.current?.focus({ preventScroll: true });
    });
    const timeout = setTimeout(() => setUploadHighlighted(false), 3500);
    return () => {
      URL.revokeObjectURL(url);
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    };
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
      const response = await project.request("/api/mjop-import", { method: "POST", body, signal: currentController.signal });
      const data = await response.json();
      if (!response.ok) { setDiagnostics(data.diagnostics ?? null); throw new Error(data.error ?? "The PDF analysis failed."); }
      if (currentController.signal.aborted) return;
      const result = data as ImportPreview;
      const currentDraft = latestDraft.current ?? draft;
      setPreview(result);
      setPreviewBase(JSON.stringify(currentDraft));
      setChecked(importCandidates(currentDraft, result).filter((r) => r.selected).map((r) => r.id));
      setMessage("Review the proposed values.");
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
      if (preview.extraction.facts.some((fact, i) => fact.field === "maintenancePlan" && checked.includes("facts-" + i))) void answerMjop("yes");
      setPreview(null);
      setError("");
      setMessage("Selected PDF information added to the draft. Review 1.3, then use Save building data to update 2.1.1.");
      window.dispatchEvent(new CustomEvent(mjopImportAppliedEvent, { detail: { projectId: project.id } }));
      onApplied();
    } catch (error) { setError(error instanceof Error ? error.message : "The selected data could not be applied. Your existing draft is unchanged."); }
  }

  function cancelPreview() {
    setPreview(null); setChecked([]); setPreviewBase(""); setError(""); setDiagnostics(null);
    setMessage("Import cancelled. No values were applied.");
    requestAnimationFrame(() => document.getElementById("building-pdf-file")?.focus());
  }

  const candidates = draft && preview ? importCandidates(draft, preview, false, checked) : [];

  return <details className="card mjop-import" aria-labelledby="mjop-import-title">
    <summary><Icon name="chevron" className="import-disclosure-arrow" /><h2 id="mjop-import-title" className="section-title"><Icon name="upload" />Import building information from PDF</h2></summary>
    <div className="mjop-import-content">
    <MoreInformation title="How PDF import works" preload={detailed}><p>Choose a PDF, review the extracted information, then add your selection to this building.</p>
    </MoreInformation>
    {!configuration && !configError && <p role="status">Checking import availability…</p>}
    {configError && <p role="alert">{configError} <button type="button" className="quiet" onClick={() => void checkConfiguration()}>Retry</button></p>}
    {configuration && !configuration.configured && <p role="alert">PDF analysis is currently unavailable. <button type="button" className="quiet" disabled={busy} onClick={() => void checkConfiguration()}>Try again</button></p>}
    <form ref={uploadRef} tabIndex={-1} className={"import-upload" + (uploadHighlighted ? " import-upload-highlight" : "")} onSubmit={(event) => { event.preventDefault(); void analyse(); }}>
      <label className="assessment-field"><span>PDF · up to 10 MB and {maxPdfPages} pages</span><input id="building-pdf-file" type="file" accept="application/pdf,.pdf" disabled={busy || saving || loading} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); setChecked([]); setError(""); setDiagnostics(null); setMessage(""); }} /></label>
      <div className="assessment-buttons"><button ref={analyseButtonRef} type="submit" className="primary" disabled={!file || !configuration?.configured || busy || saving || !draft}>{busy ? "Analyzing PDF…" : "Analyze PDF"}</button>{busy && <button type="button" className="secondary" onClick={() => { controller.current?.abort(); setMessage("Analysis cancelled. No building data was changed."); }}>Cancel analysis</button>}{pdfUrl && <a className="secondary" href={pdfUrl} target="_blank" rel="noopener noreferrer">Open selected PDF</a>}</div>
    </form>
    <p className="import-message" role="status" aria-live="polite" ref={statusRef} tabIndex={-1}>{busy ? "" : message}</p>
    {error && <div className="form-error import-error" role="alert">{error}</div>}
    {diagnostics && <details className="import-section">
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
    {preview && draft && <PdfProposals preview={preview} candidates={candidates} checked={checked} onChecked={setChecked} onSuggested={() => setChecked(importCandidates(draft, preview).filter(r => r.selected).map(r => r.id))} detail={detail} pdfUrl={pdfUrl} saving={saving} onApply={apply} onDismiss={cancelPreview} />}

    </div>
  </details>;
}
