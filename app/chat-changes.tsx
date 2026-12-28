"use client";

import { useProject } from "./project-context";
import { useEffect, useRef, useState } from "react";
import type { BuildingChangeReview } from "../lib/chat-changes-model";
import { useAssessment } from "./assessment-state";
import { RatedText } from "./rating-badges";
import { useFeasibility } from "./feasibility-state";

export function ChatChanges({ id, busy }: { id: string; busy: boolean; detail?: "compact" | "detailed"; onReplacement?: (id: string) => void }) {
  const project = useProject();
  const building = useAssessment(), study = useFeasibility();
  const feasibility = id.startsWith("study-change-");
  const dirty = feasibility ? Boolean(study?.dirty) : building.dirty;
  const separateDraft = feasibility ? building.dirty : Boolean(study?.dirty);
  const loading = building.loading || Boolean(feasibility && (!study || study.loading));
  const saving = building.saving || Boolean(study?.saving);
  const [preview, setPreview] = useState<BuildingChangeReview | null>(null);
  const [checked, setChecked] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const [comparison, setComparison] = useState<string>();
  const [conflicts, setConflicts] = useState<number[]>([]);
  const applying = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await project.request("/api/chat/changes?id=" + encodeURIComponent(id), { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load these changes.");
        if (controller.signal.aborted) return;
        setPreview(result);
        setChecked(result.changes.map((_: unknown, i: number) => i));
        setComparison(undefined); setConflicts([]);
      } catch (problem) { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load these changes."); }
    }
    void load(); return () => controller.abort();
  }, [id]);
  if (dismissed) return <p className="muted">Change preview dismissed. No values were saved.</p>;
  if (preview?.status === "saved") return <p role="status">{feasibility ? "Feasibility changes saved. " : "Building changes saved. "}<a href={feasibility ? (/^feasibility-[1-5]$/.test(preview.view ?? "") ? "#" + preview.view : "#workflow?step=2.1") : "#assessment"}>{feasibility ? "View feasibility data" : "View building data"}</a></p>;
  const stale = preview && (feasibility ? study?.record?.revision !== preview.revision || building.record?.building.revision !== preview.buildingRevision : building.record?.building.revision !== preview.revision);
  async function save() {
    if (!preview || applying.current || separateDraft || !checked.length) return;
    applying.current = true; setError("");
    try {
      const result = feasibility ? await study!.saveChatChanges(preview.id, checked, comparison) : await building.saveChatChanges(preview.id, checked, comparison);
      if (result.saved) { setPreview({ ...preview, status: "saved" }); setConflicts([]); }
      else {
        setPreview(result.preview); setComparison(result.comparison); setConflicts(result.conflicts);
        setChecked(current => current.filter(index => !result.conflicts.includes(index)));
        setError(result.error);
      }
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save these changes."); }
    finally { applying.current = false; }
  }
  return <section className="chat-changes" aria-label={feasibility ? "Review feasibility changes" : "Review building changes"}>
    <h3>{feasibility ? "Review feasibility changes" : "Review building changes"}</h3>
    {preview ? <>
      <p className="muted">Check the proposed values before saving.</p>
      {preview.importCoverage && <p role="status">{preview.importCoverage.total} of {preview.importCoverage.total} source options accounted for ({preview.importCoverage.options.join(", ")}) · {preview.importCoverage.added} new · {preview.importCoverage.existing} already recorded.</p>}
      {preview.importNotice && <p role="status">{preview.importNotice}</p>}
      {preview.refreshNotice && <p role="status">{preview.refreshNotice}</p>}
      {feasibility && <p className="muted">AI draft based on saved information. Technical findings and estimates require verification.</p>}
      <fieldset disabled={busy || saving || loading}><legend className="sr-only">Changes to save</legend>
        {preview.changes.map((change, i) => <article className="chat-change" key={i}>
          <label><input type="checkbox" checked={checked.includes(i)} onChange={event => setChecked(current => event.target.checked ? [...current, i] : current.filter(value => value !== i))} /><strong>{change.label}</strong></label>
          {conflicts.includes(i) && <p role="status" className="muted">Current data changed — review before selecting this suggestion again.</p>}
          <div className="chat-change-values"><span><small>Current</small><RatedText text={change.before} rating={change.rating} side="before" /></span><span><small>Proposed</small><RatedText text={change.after} rating={change.rating} side="after" /></span></div>
          <details><summary>Show source</summary><p>{change.source}</p><blockquote>{change.quote}</blockquote></details>
        </article>)}
      </fieldset>
      {dirty && <p role="status">Your unsaved form edits will be saved together with the selected suggestions.</p>}
      {separateDraft && <p role="status">Save or discard the separate {feasibility ? "building" : "feasibility"} edits first so they are not lost.</p>}
      {stale && !conflicts.length && <p role="status">This proposal was prepared from earlier saved information. Current values will be checked when saving.</p>}
      <div className="chat-change-actions"><button type="button" className="primary action-save" disabled={busy || loading || saving || separateDraft || !checked.length} onClick={() => void save()}>{saving ? "Saving…" : "Save selected changes"}</button><button type="button" className="quiet action-danger" disabled={saving} onClick={() => setDismissed(true)}>Dismiss</button></div>
    </> : !error && <p role="status">Loading proposed changes…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
