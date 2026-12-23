"use client";

import { useProject } from "./project-context";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { draftTaskSummary, noOpenTasks, assessmentTaskStatus, overviewTaskStatus } from "../lib/task-context";
import { assessmentReadiness } from "../lib/assessment-readiness";
import { useAssessment } from "./assessment-state";
import type { ProjectState } from "./prototype";
import { Icon } from "./icons";
import { useFeasibility } from "./feasibility-state";
import { feasibilityTaskStatus } from "../lib/feasibility-model";
import { feasibilitySteps } from "./prototype";
import { stepPrompts } from "../lib/step-prompts";
import { PromptSuggestions } from "./prompt-suggestions";

export type StepQuestion = { id: string; text: string };
export function TaskAssistantCard({ todo, busy, error, complete = false, stepId, disabled, onRefresh, children, conversation, settled = false, expanded = false, onToggleConversation }: {
  todo: string; busy: boolean; error: string; complete?: boolean; stepId?: string; disabled: boolean; settled?: boolean;
  onRefresh: () => void; children?: ReactNode; conversation?: ReactNode;
  expanded?: boolean; onToggleConversation?: () => void;
}) {
  return <section className="task-assistant" aria-label="Mr VvE step assistant" translate="no">
    <div className="task-assistant-heading">
      <div className="task-assistant-avatar" aria-hidden="true">M<span>VvE</span></div>
      <h2>Mr VvE <span>Step guidance</span></h2>
      {onToggleConversation && <button className="assistant-disclosure" type="button" onClick={onToggleConversation} aria-expanded={expanded} aria-controls="step-chat-log" aria-label={expanded ? "Hide conversation with Mr VvE" : "Show conversation with Mr VvE"}>{expanded ? "Hide conversation" : "Show conversation"}<Icon name="chevron" /></button>}
    </div>
    <div className="task-assistant-body">
      <div className="task-assistant-todo" data-complete={complete} role="status" aria-live="polite" aria-atomic="true">
        <div className="task-assistant-todo-heading"><strong>{complete ? "Step completed" : "Current to-do"}</strong>{!complete && !settled && <button className="quiet" type="button" disabled={busy || disabled} onClick={onRefresh} aria-label="Refresh next to-do">↻</button>}</div>
        <div className="task-assistant-todo-text">{complete ? <span>{stepId ? `Choose Reopen ${stepId} in the bottom bar to edit its data.` : noOpenTasks}</span> : busy ? <span className="muted">Checking this step.</span> : error ? <span>{error} <button className="quiet" type="button" disabled={disabled} onClick={onRefresh}>Try again</button></span> : <span>{todo || "Loading your current step."}</span>}</div>
      </div>
      {children}
      <div className="step-chat-slot">{conversation}</div>
    </div>
  </section>;
}
export function TaskAssistant({ view, state, paused, onTodo, onAsk, children, conversation, expanded, onToggleConversation }: { view: string; state: ProjectState; paused: boolean; onTodo: (todo: string) => void; onAsk?: (text: string) => void; children?: ReactNode; conversation?: ReactNode; expanded?: boolean; onToggleConversation?: () => void }) {
  const project = useProject();
  const { record, draft, dirty, loading, assessmentComplete, mjopAvailability, mjopLoading } = useAssessment();
  const feasibility = useFeasibility();
  const feasibilityStep = feasibilitySteps.find(step => step.view === view);
  const [result, setResult] = useState<{ key: string; todo: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generated = useRef(0);
  const overview = view === "workflow" || view === "feasibility";
  const waitingForStudy = overview && Boolean(feasibility?.loading);
  const current = draft ?? record;
  const feasibilityTodo = feasibility?.draft && feasibilityStep ? feasibilityTaskStatus(feasibility.draft, feasibilityStep.id, record ?? undefined, { completed: feasibility.completed, dirty: feasibility.dirty, buildingDirty: dirty, assessmentComplete }) : null;
  const fixedTodo = view === "assessment" && current ? assessmentTaskStatus(assessmentReadiness(current), dirty, assessmentComplete)
    : overview && current && !waitingForStudy ? overviewTaskStatus(view, { completed: state.completed, assessmentComplete, buildingDirty: dirty, studyDirty: feasibility?.dirty }, feasibility?.draft, current)
    : feasibilityTodo;
  const complete = overview ? fixedTodo === noOpenTasks : view === "assessment" ? assessmentComplete && !dirty : !dirty && !feasibility?.dirty && Boolean(feasibilityStep && state.completed.includes(feasibilityStep.id));
  const payload = JSON.stringify({ view, detail: state.detail, completed: [...state.completed].sort(), dirty, ...(dirty ? { draftSummary: draftTaskSummary(draft) } : {}) });
  const key = payload + ":" + record?.building.revision + ":" + Boolean(assessmentComplete) + ":" + mjopAvailability;
  const todo = complete ? noOpenTasks : fixedTodo ?? (result?.key === key ? result.todo : "");
  useEffect(() => { onTodo(todo); }, [todo, onTodo]);
  useEffect(() => {
    if (!record || loading || waitingForStudy || mjopLoading || paused || complete || fixedTodo !== null) { setBusy(false); return; }
    if (result?.key === key && generated.current === refresh) { setBusy(false); return; }
    const controller = new AbortController();
    setBusy(true); setError("");
    const timer = setTimeout(async () => {
      try {
        const response = await project.request("/api/guidance", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, signal: controller.signal });
        const data = await response.json();
        if (!response.ok || typeof data.todo !== "string") throw new Error("Could not prepare your next to-do.");
        if (controller.signal.aborted) return;
        setResult({ key, todo: data.todo }); generated.current = refresh;
      } catch (problem) { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not prepare your next to-do."); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }, dirty ? 1400 : 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, payload, loading, waitingForStudy, mjopLoading, paused, complete, fixedTodo, refresh]);
  return <TaskAssistantCard todo={todo} busy={fixedTodo === null && busy} error={fixedTodo === null ? error : ""} complete={complete} stepId={view === "assessment" ? "1.3" : feasibilityStep?.id} settled={fixedTodo !== null} disabled={paused || loading || waitingForStudy} onRefresh={() => setRefresh(value => value + 1)} conversation={conversation} expanded={expanded} onToggleConversation={onToggleConversation}>{children}{state.delivery === "auto" && onAsk && <PromptSuggestions prompts={stepPrompts(view, { assessmentComplete, completed: state.completed, hasPreferredScenario: Boolean(feasibility?.draft?.scenarios.some(row => row.id === feasibility.draft?.selectedScenarioId)) })} disabled={paused || loading || waitingForStudy} onAsk={onAsk} />}</TaskAssistantCard>;
}
