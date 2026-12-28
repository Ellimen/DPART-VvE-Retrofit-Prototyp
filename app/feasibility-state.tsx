"use client";
import { useProject } from "./project-context";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useDraftHistory } from "./use-draft-history";
import { useAssessment } from "./assessment-state";
import type { ChatApplyResult } from "../lib/chat-changes-model";
import { feasibleCompleted, type FeasibilityData, type FeasibilityRecord } from "../lib/feasibility-model";
import type { StepId } from "./prototype";
import { isDemoResetReload } from "../lib/demo-browser";

function useFeasibilityRecord() {
  const project = useProject();
  const assessment = useAssessment();
  const [activeScenarioId, setActiveScenarioId] = useState("");
  const [record, setRecord] = useState<FeasibilityRecord | null>(null);
  const { draft, setDraft, resetDraft, undo, redo, canUndo, canRedo } = useDraftHistory<FeasibilityData | null>(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState("");
  const dirty = Boolean(record && draft && JSON.stringify(record.data) !== JSON.stringify(draft));
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const completed = feasibleCompleted(record, assessment.record?.building.revision, assessment.assessmentComplete);
  const reload = useCallback(async (discardDraft = true) => {
    setLoading(true); setError("");
    try {
      const response = await project.request("/api/feasibility", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not load feasibility data.");
      if (!discardDraft && dirtyRef.current) return;
      setRecord(data); resetDraft(data.data); setMessage("");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not load feasibility data."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    if (!assessment.record) return;
    if (dirtyRef.current) {
      if (record && record.buildingRevision !== assessment.record.building.revision) setError("The building record changed. Your feasibility draft is retained; reload before saving against the new record.");
      return;
    }
    void reload(false);
  }, [assessment.record?.building.revision, assessment.assessmentComplete, reload]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { if (!isDemoResetReload()) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function mutate(method: "PUT" | "POST", body: object) {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await project.request("/api/feasibility", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not save feasibility data.");
      setRecord(data); resetDraft(data.data); setMessage(method === "PUT" ? "Feasibility data saved." : "Step status updated.");
      return data as FeasibilityRecord;
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save feasibility data."); }
    finally { setSaving(false); }
  }
  async function save() {
    if (!record || !draft || saving) return;
    await mutate("PUT", { revision: record.revision, buildingRevision: record.buildingRevision, data: draft });
  }
  async function saveChatChanges(id: string, selected: number[], comparison?: string): Promise<ChatApplyResult<FeasibilityRecord>> {
    if (!record || !draft || saving || loading || assessment.saving) throw new Error("The feasibility record is still loading or saving. Please try again.");
    if (assessment.dirty) throw new Error("Save or discard your separate building edits in 1.3 first; feasibility uses that saved record.");
    setSaving(true); setError("");
    try {
      const response = await project.request("/api/chat/changes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, selected, revision: record.revision, buildingRevision: record.buildingRevision, ...(dirty ? { draft } : {}), comparison }) });
      const result = await response.json();
      if (response.status === 409 && result.saved === false) return result;
      if (!response.ok) throw new Error(result.error ?? "Could not save feasibility changes.");
      setRecord(result.record); resetDraft(result.record.data); setMessage("Feasibility data and selected chat changes saved.");
      return result;
    } finally { setSaving(false); }
  }
  async function complete(step: StepId, done: boolean) {
    if (!record || saving || dirty || assessment.dirty) return;
    return await mutate("POST", { revision: record.revision, step, complete: done });
  }
  function discard() { setDraft(record?.data ?? null); setError(""); setMessage(""); }
  return { undo, redo, canUndo, canRedo, record, draft, setDraft, activeScenarioId, setActiveScenarioId, loading, saving, error, message, dirty, completed, reload, save, saveChatChanges, complete, discard };
}
const FeasibilityContext = createContext<ReturnType<typeof useFeasibilityRecord> | null>(null);
export function FeasibilityProvider({ children }: { children: ReactNode }) {
  const value = useFeasibilityRecord();
  return <FeasibilityContext.Provider value={value}>{children}</FeasibilityContext.Provider>;
}
export const useFeasibility = () => useContext(FeasibilityContext);
