"use client";
import { useRef, useState, useEffect } from "react";
import type { Assessment } from "../lib/assessment-model";
import type { FeasibilityData } from "../lib/feasibility-model";
import { decisionWord, wordMime } from "../lib/decision-word";
import { Dialog } from "./project-ui";
import { Icon } from "./icons";

export const decisionDownloadEvent = "vve:download-decision-brief";

export function DecisionDownload({ building, data, projectName, ready, completed = false }: {
  building: Assessment | null; data: FeasibilityData | null | undefined; projectName?: string; ready: boolean; completed?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<"pdf" | "docx" | null>(null), [error, setError] = useState("");
  useEffect(() => {
    const open = () => { if (ready && !dialog.current?.open) { setError(""); dialog.current?.showModal(); } };
    window.addEventListener(decisionDownloadEvent, open);
    return () => window.removeEventListener(decisionDownloadEvent, open);
  }, [ready]);
  async function download(format: "pdf" | "docx") {
    if (!building || !data || !ready || busy) return;
    setBusy(format); setError("");
    try {
      const bytes = format === "docx" ? decisionWord(building, data, projectName)
        : await (await import("../lib/decision-pdf")).decisionPdf(building, data, projectName);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: format === "pdf" ? "application/pdf" : wordMime }));
      const name = (projectName || building.building.name).replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 80);
      const link = document.createElement("a");
      link.href = url; link.download = (name ? name + "-" : "") + "scenario-decision." + format;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (problem) { setError(problem instanceof Error && !/chunk|module|fetch/i.test(problem.message) ? problem.message : "The download could not be prepared. Reload this page and try again, or choose the other file format."); }
    finally { setBusy(null); }
  }
  return <Dialog id="decision-download" dialogRef={dialog} title={completed ? "Your decision brief is ready" : "Download decision brief"}>
    <p>{completed ? "You have completed the feasibility study. Download the brief to share the scenarios and proposed choice with the owners." : "Download the current scenario decision brief."}</p>
    <div className="decision-download-options">
      <button type="button" className="primary" disabled={!ready || Boolean(busy)} onClick={() => void download("pdf")}><Icon name="arrowDown" />{busy === "pdf" ? "Preparing PDF…" : "Download PDF"}</button>
      <button type="button" className="secondary" disabled={!ready || Boolean(busy)} onClick={() => void download("docx")}><Icon name="note" />{busy === "docx" ? "Preparing Word…" : "Download Word"}</button>
    </div>
    <p className="muted">PDF is ready to share. Word lets you edit the document before the meeting. These files do not record an owners’ vote.</p>
    {busy && <p role="status">Preparing your download…</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </Dialog>;
}
