"use client";

import { useProject } from "./project-context";
import { useEffect, useRef, useState } from "react";
import type { BuildingChangeReview } from "../lib/chat-changes-model";
import { useAssessment } from "./assessment-state";
import { RatedText } from "./rating-badges";
import { useFeasibility } from "./feasibility-state";

export function ChatChanges({ id, busy, detail = "compact", onReplacement }: { id: string; busy: boolean; detail?: "compact" | "detailed"; onReplacement?: (id: string) => void }) {
  const project = useProject();
  const building = useAssessment(), study = useFeasibility();
  const feasibility = id.startsWith("study-change-");
  const dirty = building.dirty || Boolean(feasibility && study?.dirty);
  const loading = building.loading || Boolean(feasibility && (!study || study.loading));
  const saving = building.saving || Boolean(feasibility && study?.saving);
  const [preview, setPreview] = useState<BuildingChangeReview | null>(null);
  const [checked, setChecked] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const replacement = useRef<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await project.request("/api/chat/changes?id=" + encodeURIComponent(id), { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load these changes.");
        if (controller.signal.aborted) return;
        setPreview(result);
        if (replacement.current === id) replacement.current = null;
        else setChecked(result.changes.map((_: unknown, i: number) => i));
      } catch (problem) { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load these changes."); }
    }
    void load(); return () => controller.abort();
  }, [id]);
  if (dismissed) return <p className="muted">Change preview dismissed. No values were saved.</p>;
  if (preview?.status === "saved") return <p role="status">{feasibility ? "Feasibility changes saved. " : "Building changes saved. "}<a href={feasibility ? (/^feasibility-[1-5]$/.test(preview.view ?? "") ? "#" + preview.view : "#workflow?step=2.1") : "#assessment"}>{feasibility ? "View feasibility data" : "View building data"}</a></p>;
  const stale = preview && (feasibility ? study?.record?.revision !== preview.revision || building.record?.building.revision !== preview.buildingRevision : building.record?.building.revision !== preview.revision);
  async function save() {
    if (!preview) return;
    setError("");
    try { if (feasibility) { if (!study) throw new Error("The feasibility workspace is still loading."); await study.saveChatChanges(preview.id, checked); } else await building.saveChatChanges(preview.id, checked); setPreview({ ...preview, status: "saved" }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save these changes."); }
  }
  async function refreshPreview() {
    if (!preview || dirty || saving || loading || busy || refreshing) return;
    setRefreshing(true); setError("");
    try {
      const response = await project.request("/api/chat/changes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: preview.id, action: "refresh" }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update this preview.");
      await building.reload(false);
      if (feasibility) await study?.reload(false);
      setPreview(result); setChecked(current => current.filter(index => index < result.changes.length));
      replacement.current = result.id;
      onReplacement?.(result.id);
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not update this preview. Try again."); }
    finally { setRefreshing(false); }
  }
  return <section className="chat-changes" aria-label={feasibility ? "Review feasibility changes" : "Review building changes"}>
    <h3>{feasibility ? "Review feasibility changes" : "Review building changes"}</h3>
    {preview ? <>
      <p className="muted">Check the proposed values before saving.</p>
      {preview.importCoverage && <p role="status">{preview.importCoverage.total} of {preview.importCoverage.total} source options accounted for ({preview.importCoverage.options.join(", ")}) · {preview.importCoverage.added} new · {preview.importCoverage.existing} already recorded.</p>}
      {preview.importNotice && <p role="status">{preview.importNotice}</p>}
      {preview.refreshNotice && <p role="status">{preview.refreshNotice}</p>}
      {feasibility && <p className="muted">AI draft based on saved information. Technical findings and estimates require verification.</p>}
      <fieldset disabled={busy || saving || refreshing || Boolean(stale)}><legend className="sr-only">Changes to save</legend>
        {preview.changes.map((change, i) => <article className="chat-change" key={i}>
          <label><input type="checkbox" checked={checked.includes(i)} onChange={event => setChecked(current => event.target.checked ? [...current, i] : current.filter(value => value !== i))} /><strong>{change.label}</strong></label>
          <div className="chat-change-values"><span><small>Current</small><RatedText text={change.before} rating={change.rating} side="before" /></span><span><small>Proposed</small><RatedText text={change.after} rating={change.rating} side="after" /></span></div>
          <details><summary>Show source</summary><p>{change.source}</p><blockquote>{change.quote}</blockquote></details>
        </article>)}
      </fieldset>
      {dirty && <p role="status">{feasibility ? "Save or discard your building and feasibility edits before applying these changes." : <>Save or discard your edits in <a href="#assessment">1.3</a> before applying these changes.</>}</p>}
      {stale && <p role="status">Saved data changed after this preview. {dirty ? "Save or discard your edits first." : "Choose Update preview with saved data to keep this proposal and review it against the latest values."}</p>}
      {(stale || /changed after|another tab/i.test(error)) && <button type="button" className="secondary" disabled={dirty || saving || loading || busy || refreshing} onClick={() => void refreshPreview()}>{refreshing ? "Updating preview…" : "Update preview with saved data"}</button>}
      <div className="chat-change-actions"><button type="button" className="primary action-save" disabled={busy || loading || saving || refreshing || dirty || Boolean(stale) || !checked.length} onClick={() => void save()}>{saving ? "Saving…" : "Save selected changes"}</button><button type="button" className="quiet action-danger" disabled={saving || refreshing} onClick={() => setDismissed(true)}>Dismiss</button></div>
    </> : !error && <p role="status">Loading proposed changes…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
