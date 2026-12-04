"use client";

import { useEffect, useState } from "react";
import type { BuildingChangeReview } from "../lib/chat-changes-model";
import { useAssessment } from "./assessment-state";

export function ChatChanges({ id, busy, detail = "compact" }: { id: string; busy: boolean; detail?: "compact" | "detailed" }) {
  const { record, dirty, loading, saving, saveChatChanges } = useAssessment();
  const [preview, setPreview] = useState<BuildingChangeReview | null>(null);
  const [checked, setChecked] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/chat/changes?id=" + encodeURIComponent(id), { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load these changes.");
        if (controller.signal.aborted) return;
        setPreview(result); setChecked(result.changes.map((_: unknown, i: number) => i));
      } catch (problem) { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load these changes."); }
    }
    void load(); return () => controller.abort();
  }, [id]);
  if (dismissed) return <p className="muted">Change preview dismissed. No values were saved.</p>;
  if (preview?.status === "saved") return <p role="status">Building changes saved. <a href="#assessment">View building data</a></p>;
  const stale = record && preview && record.building.revision !== preview.revision;
  async function save() {
    if (!preview) return;
    setError("");
    try { await saveChatChanges(id, checked); setPreview({ ...preview, status: "saved" }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save these changes."); }
  }
  return <section className="chat-changes" aria-label="Review building changes">
    <h3>Review building changes</h3>
    {preview ? <>
      <p className="muted">Check the proposed values before saving.</p>
      <fieldset disabled={busy || saving || Boolean(stale)}><legend className="sr-only">Changes to save</legend>
        {preview.changes.map((change, i) => <article className="chat-change" key={i}>
          <label><input type="checkbox" checked={checked.includes(i)} onChange={event => setChecked(current => event.target.checked ? [...current, i] : current.filter(value => value !== i))} /><strong>{change.label}</strong></label>
          <div className="chat-change-values"><span><small>Current</small>{change.before}</span><span><small>Proposed</small>{change.after}</span></div>
          {detail === "detailed" && <details><summary>Source: {change.source}</summary><blockquote>{change.quote}</blockquote></details>}
        </article>)}
      </fieldset>
      {dirty && <p role="status">Save or discard your edits in <a href="#assessment">1.3</a> before applying these changes.</p>}
      {stale && <p role="status">Building data changed after this preview. Ask Mr VvE for a new preview.</p>}
      <div className="chat-change-actions"><button type="button" className="primary" disabled={busy || loading || saving || dirty || Boolean(stale) || !checked.length} onClick={() => void save()}>{saving ? "Saving…" : "Save selected changes"}</button><button type="button" className="quiet" disabled={saving} onClick={() => setDismissed(true)}>Dismiss</button></div>
    </> : !error && <p role="status">Loading proposed changes…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
