"use client";

import { useProject } from "./project-context";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useDraftHistory } from "./use-draft-history";
import type { ChatApplyResult } from "../lib/chat-changes-model";
import type { Assessment, MjopAvailability } from "../lib/assessment-model";
import { isDemoResetReload } from "../lib/demo-browser";

function useBuildingRecord() {
  const project = useProject();
  const [record, setRecord] = useState<Assessment | null>(null);
  const { draft, setDraft, resetDraft, undo, redo, canUndo, canRedo } = useDraftHistory<Assessment | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [assessmentComplete, setAssessmentComplete] = useState(false);
  const completionVersion = useRef(0);
  const [mjopAvailability, setMjopAvailability] = useState<MjopAvailability | null>(null);
  const [mjopLoading, setMjopLoading] = useState(true);
  const [mjopSaving, setMjopSaving] = useState(false);
  const [mjopError, setMjopError] = useState("");
  useEffect(() => {
    if (!record) return;
    const controller = new AbortController();
    setMjopLoading(true);
    void project.request("/api/assessment/mjop", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error("Could not load your MJOP answer.");
      const result = await response.json();
      if (!controller.signal.aborted) { setMjopAvailability(result.answer); setMjopError(""); }
    }).catch(() => { if (!controller.signal.aborted) setMjopError("Could not load your MJOP answer. Reload to try again."); })
      .finally(() => { if (!controller.signal.aborted) setMjopLoading(false); });
    return () => controller.abort();
  }, [record?.building.revision]);

  async function answerMjop(answer: MjopAvailability) {
    if (assessmentComplete) { setMjopError("Open 1.3 and choose Reopen this step before changing its MJOP answer."); return false; }
    setMjopSaving(true); setMjopError("");
    try {
      const response = await project.request("/api/assessment/mjop", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      setMjopAvailability(result.answer);
      return true;
    } catch (problem) { setMjopError(problem instanceof Error ? problem.message : "Could not save your MJOP answer."); return false; }
    finally { setMjopSaving(false); }
  }
  const dirty = Boolean(draft && record && JSON.stringify(draft) !== JSON.stringify(record));
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  const reload = useCallback(async (discardDraft = true) => {
    setLoading(true);
    setError("");
    try {
      const response = await project.request("/api/assessment", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the building record.");
      const data: Assessment = await response.json();
      if (!discardDraft && dirtyRef.current) return;
      setRecord(data);
      resetDraft(data);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not load the building record."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    const version = ++completionVersion.current;
    setAssessmentComplete(false);
    if (!record) return;
    const controller = new AbortController();
    void project.request("/api/assessment/completion", { cache: "no-store", signal: controller.signal }).then(response => response.ok ? response.json() : null).then(result => {
      if (!controller.signal.aborted && version === completionVersion.current && result?.revision === record.building.revision) setAssessmentComplete(Boolean(result.complete));
    }).catch(() => {});
    return () => controller.abort();
  }, [record?.building.revision]);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!isDemoResetReload()) event.preventDefault(); };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  async function save() {
    if (!draft || saving) return;
    if (assessmentComplete) { setError("Open 1.3 and choose Reopen this step before editing the completed building assessment."); return; }
    setSaving(true);
    setError("");
    setSavedMessage("");
    try {
      const response = await project.request("/api/assessment", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save the building record.");
      setRecord(data);
      resetDraft(data);
      setSavedMessage("Building data saved. Step 2.1.1 now uses this record.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save. Please try again."); }
    finally { setSaving(false); }
  }

  function discard() { setDraft(record); setError(""); setSavedMessage(""); }
  async function saveChatChanges(id: string, selected: number[], comparison?: string): Promise<ChatApplyResult<Assessment>> {
    if (assessmentComplete) throw new Error("Open 1.3 and choose Reopen this step before applying building changes from chat.");
    if (!record || !draft || saving || loading) throw new Error("The building record is still loading or saving. Please try again.");
    setSaving(true);
    try {
      const response = await project.request("/api/chat/changes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, selected, revision: record.building.revision, ...(dirty ? { draft } : {}), comparison }) });
      const result = await response.json();
      if (response.status === 409 && result.saved === false) return result;
      if (!response.ok) throw new Error(result.error ?? "Could not save building changes.");
      setRecord(result.record); resetDraft(result.record); setError("");
      setSavedMessage("Building data and selected chat changes saved. Step 2.1.1 now uses this record.");
      return result;
    } finally { setSaving(false); }
  }
  async function completeAssessment(complete: boolean) {
    if (!record || dirty || saving) return;
    setSaving(true); setError("");
    completionVersion.current++;
    try {
      const response = await project.request("/api/assessment/completion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: record.building.revision, complete }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setAssessmentComplete(result.complete);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not complete 1.3."); }
    finally { setSaving(false); }
  }
  return { undo, redo, canUndo, canRedo, mjopAvailability, mjopLoading, mjopSaving, mjopError, answerMjop, record, draft, setDraft, loading, saving, error, savedMessage, dirty, reload, save, discard, saveChatChanges, assessmentComplete, completeAssessment };
}

const AssessmentContext = createContext<ReturnType<typeof useBuildingRecord> | null>(null);

export function AssessmentProvider({ children }: { children: ReactNode }) {
  const value = useBuildingRecord();
  return <AssessmentContext.Provider value={value}>{children}</AssessmentContext.Provider>;
}

export function useAssessment() {
  const context = useContext(AssessmentContext);
  if (!context) throw new Error("AssessmentProvider is missing.");
  return context;
}
