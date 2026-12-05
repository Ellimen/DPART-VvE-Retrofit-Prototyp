"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { draftTaskSummary, noOpenTasks, assessmentTaskStatus } from "../lib/task-context";
import { assessmentReadiness } from "../lib/assessment-readiness";
import { useAssessment } from "./assessment-state";
import type { ProjectState } from "./prototype";
import { Icon } from "./icons";
import { useFeasibility } from "./feasibility-state";
import { feasibilityTaskStatus } from "../lib/feasibility-model";
import { feasibilitySteps } from "./prototype";

export type StepQuestion = { id: string; text: string };
export function TaskAssistantCard({ todo, busy, error, complete = false, disabled, onRefresh, children, chatSlot, settled = false, expanded = false, onToggleConversation }: {
  todo: string; busy: boolean; error: string; complete?: boolean; disabled: boolean; settled?: boolean;
  onRefresh: () => void; children?: ReactNode; chatSlot?: (node: HTMLDivElement | null) => void;
  expanded?: boolean; onToggleConversation?: () => void;
}) {
  return <section className="task-assistant" aria-label="Mr VvE step assistant" translate="no">
    {onToggleConversation && <button className="assistant-disclosure" type="button" onClick={onToggleConversation} aria-expanded={expanded} aria-controls="step-chat-log" aria-label={expanded ? "Collapse Mr VvE conversation" : "Expand Mr VvE conversation"}><Icon name="chevron" /></button>}
    <div className="task-assistant-avatar" aria-hidden="true">M<span>VvE</span></div>
    <div className="task-assistant-body">
      <div className="task-assistant-heading"><h2>Mr VvE <span>Step guidance</span></h2>{!complete && !settled && <button className="quiet" type="button" disabled={busy || disabled} onClick={onRefresh} aria-label="Refresh next to-do">↻</button>}</div>
      <div className="task-assistant-todo" role="status" aria-live="polite">
        {complete ? <span>{noOpenTasks}</span> : busy ? <span className="muted">Checking this step.</span> : error ? <div><span>{error}</span> <button className="quiet" type="button" disabled={disabled} onClick={onRefresh}>Try again</button></div> : <span>{todo || "Loading your current step."}</span>}
      </div>
      {children}
      <div className="step-chat-slot" ref={chatSlot} />
    </div>
  </section>;
}
export function TaskAssistant({ view, state, paused, onTodo, children, chatSlot, expanded, onToggleConversation }: { view: string; state: ProjectState; paused: boolean; onTodo: (todo: string) => void; children?: ReactNode; chatSlot?: (node: HTMLDivElement | null) => void; expanded?: boolean; onToggleConversation?: () => void }) {
  const { record, draft, dirty, loading, assessmentComplete, mjopAvailability, mjopLoading } = useAssessment();
  const feasibility = useFeasibility();
  const feasibilityStep = feasibilitySteps.find(step => step.view === view);
  const [result, setResult] = useState<{ key: string; todo: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generated = useRef(0);
  const complete = view === "assessment" ? assessmentComplete && !dirty : !dirty && !feasibility?.dirty && state.completed.includes(("2.1." + view.split("-")[1]) as typeof state.completed[number]);
  const current = draft ?? record;
  const feasibilityTodo = feasibility?.draft && feasibilityStep ? feasibilityTaskStatus(feasibility.draft, feasibilityStep.id, record ?? undefined, { completed: feasibility.completed, dirty: feasibility.dirty, buildingDirty: dirty, assessmentComplete }) : null;
  const fixedTodo = view === "assessment" && current ? assessmentTaskStatus(assessmentReadiness(current), dirty, assessmentComplete)
    : feasibilityTodo;
  const payload = JSON.stringify({ view, detail: state.detail, completed: [...state.completed].sort(), dirty, ...(dirty ? { draftSummary: draftTaskSummary(draft) } : {}) });
  const key = payload + ":" + record?.building.revision + ":" + Boolean(assessmentComplete) + ":" + mjopAvailability;
  const todo = complete ? noOpenTasks : fixedTodo ?? (result?.key === key ? result.todo : "");
  useEffect(() => { onTodo(todo); }, [todo, onTodo]);
  useEffect(() => {
    if (!record || loading || mjopLoading || paused || complete || fixedTodo !== null) { setBusy(false); return; }
    if (result?.key === key && generated.current === refresh) { setBusy(false); return; }
    const controller = new AbortController();
    setBusy(true); setError("");
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/guidance", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, signal: controller.signal });
        const data = await response.json();
        if (!response.ok || typeof data.todo !== "string") throw new Error("Could not prepare your next to-do.");
        if (controller.signal.aborted) return;
        setResult({ key, todo: data.todo }); generated.current = refresh;
      } catch (problem) { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not prepare your next to-do."); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }, dirty ? 1400 : 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, payload, loading, mjopLoading, paused, complete, fixedTodo, refresh]);
  return <TaskAssistantCard todo={todo} busy={fixedTodo === null && busy} error={fixedTodo === null ? error : ""} complete={complete} settled={fixedTodo !== null} disabled={paused || loading} onRefresh={() => setRefresh(value => value + 1)} chatSlot={chatSlot} expanded={expanded} onToggleConversation={onToggleConversation}>{children}</TaskAssistantCard>;
}
