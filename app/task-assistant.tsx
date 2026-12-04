"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { draftTaskSummary, noOpenTasks } from "../lib/task-context";
import { useAssessment } from "./assessment-state";
import type { ProjectState } from "./prototype";

export type StepQuestion = { id: string; text: string };
export function TaskAssistantCard({ todo, busy, error, complete = false, disabled, question, onQuestion, onSubmit, onRefresh, onOpen }: {
  todo: string; busy: boolean; error: string; complete?: boolean; disabled: boolean; question: string;
  onQuestion: (value: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onRefresh: () => void; onOpen: () => void;
}) {
  return <section className="task-assistant" aria-label="Mr VvE · Your next to-do">
    <div className="task-assistant-avatar" aria-hidden="true">M<span>VvE</span></div>
    <div className="task-assistant-body">
      <div className="task-assistant-heading"><h2>Mr VvE <span>Your next to-do</span></h2>{!complete && <button className="quiet" type="button" disabled={busy || disabled} onClick={onRefresh} aria-label="Refresh next to-do">↻</button>}</div>
      <div className="task-assistant-todo" role="status" aria-live="polite">{complete ? noOpenTasks : busy ? <span className="muted">Preparing your next to-do.</span> : error ? <><span>{error}</span> <button className="quiet" type="button" disabled={disabled} onClick={onRefresh}>Try again</button></> : todo || <span className="muted">Loading your current step.</span>}</div>
      <form className="task-assistant-question" onSubmit={onSubmit}><label className="sr-only" htmlFor="step-question">Ask Mr VvE about this step</label><input id="step-question" type="text" value={question} onChange={event => onQuestion(event.target.value)} maxLength={4000} placeholder="Ask about this step…" disabled={disabled} /><button className="primary" type="submit" disabled={disabled || !question.trim()}>Ask</button><button type="button" className="quiet task-open-chat" onClick={onOpen}>Open chat</button></form>
    </div>
  </section>;
}
export function TaskAssistant({ view, state, paused, onAsk, onOpen, onTodo }: { view: string; state: ProjectState; paused: boolean; onAsk: (question: string) => void; onOpen: () => void; onTodo: (todo: string) => void }) {
  const { record, draft, dirty, loading, assessmentComplete, mjopAvailability, mjopLoading } = useAssessment();
  const [result, setResult] = useState<{ key: string; todo: string } | null>(null);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generated = useRef(0);
  const complete = view === "assessment" ? assessmentComplete && !dirty : state.completed.includes(("2.1." + view.split("-")[1]) as typeof state.completed[number]);
  const payload = JSON.stringify({ view, detail: state.detail, completed: [...state.completed].sort(), dirty, ...(dirty ? { draftSummary: draftTaskSummary(draft) } : {}) });
  const key = payload + ":" + record?.building.revision + ":" + Boolean(assessmentComplete) + ":" + mjopAvailability;
  const todo = complete ? noOpenTasks : result?.key === key ? result.todo : "";
  useEffect(() => { onTodo(todo); }, [todo, onTodo]);
  useEffect(() => {
    if (!record || loading || mjopLoading || paused || complete) { setBusy(false); return; }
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
  }, [key, payload, loading, mjopLoading, paused, complete, refresh]);
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!question.trim() || paused) return; onAsk(question.trim()); setQuestion(""); }
  return <TaskAssistantCard todo={todo} busy={busy} error={error} complete={complete} disabled={paused || loading} question={question} onQuestion={setQuestion} onSubmit={submit} onRefresh={() => setRefresh(value => value + 1)} onOpen={onOpen} />;
}
