"use client";
import { useProject } from "./project-context";
import { originalProject } from "../lib/project";
import { useRef, useState, type FormEvent } from "react";
import { demoResetStartEvent, reloadAfterDemoReset, resetDemoFromBrowser } from "../lib/demo-browser";

export function DemoReset({ name }: { name: string }) {
  const { id } = useProject();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function reset(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    window.dispatchEvent(new Event(demoResetStartEvent));
    try {
      await resetDemoFromBrowser(fetch, localStorage, id);
      reloadAfterDemoReset(window.location);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not reset the demo. Try again.");
      setBusy(false);
    }
  }
  return <>
    <details className="demo-tools"><summary>Demo tools</summary><button type="button" className="quiet action-danger" aria-haspopup="dialog" onClick={() => { setError(""); dialog.current?.showModal(); }}>Reset demo</button></details>
    <dialog ref={dialog} className="demo-reset-dialog" aria-labelledby="demo-reset-title" aria-describedby="demo-reset-description" onCancel={event => { if (busy) event.preventDefault(); }}>
      <form onSubmit={event => void reset(event)}>
        <h2 id="demo-reset-title">Reset “{name}”?</h2>
        <p id="demo-reset-description">Delete the saved building, scenarios, progress, uploaded document contents, images and AI memories, plus chats{id === originalProject ? " and browser preferences" : ""} in this browser. Unsaved edits will also be lost. This cannot be undone.</p>
        <p className="muted">This resets only “{name}” for everyone using this instance. Chats in other browsers are stored separately.</p>
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Resetting demo data…</p>}
        <div className="demo-reset-actions"><button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button type="submit" className="primary demo-delete action-danger" disabled={busy}>{busy ? "Resetting…" : "Delete demo data"}</button></div>
      </form>
    </dialog>
  </>;
}
