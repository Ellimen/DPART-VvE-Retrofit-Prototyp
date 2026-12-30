"use client";
import { visibleFieldNames } from "../lib/visible-field-names";
import { selectedScenarios } from "../lib/feasibility-model";
import { useProject } from "./project-context";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { draftTaskSummary, noOpenTasks, assessmentTaskStatus, overviewTaskStatus, currentTaskGuidance } from "../lib/task-context";
import { assessmentReadiness } from "../lib/assessment-readiness";
import { taskTarget, type TaskTarget } from "../lib/task-target";
import { useAssessment } from "./assessment-state";
import { type ProjectState, feasibilitySteps, nextWorkspaceStep } from "./prototype";
import { Icon } from "./icons";
import { useFeasibility } from "./feasibility-state";
import { feasibilityTaskStatus, feasibilityMissing, usesFixedFeasibilityGuidance } from "../lib/feasibility-model";
import { stepPrompts } from "../lib/step-prompts";
import { PromptSuggestions } from "./prompt-suggestions";
import { decisionDownloadEvent } from "./decision-download";
import { MjopIntakeCard } from "./mjop-intake";
import { scenarioDocumentStartTodo, scenarioDocumentHelp, openScenarioDocumentUpload } from "../lib/scenario-documents";
import { mjopQuestion, mjopUploadTodo, mjopIntakePhase, openMjopUpload, mjopImportAppliedEvent } from "../lib/mjop-intake";

export type { StepQuestion } from "../lib/step-prompts";
export function TaskAssistantCard({ todo, busy, error, complete = false, stepId, disabled, onRefresh, children, conversation, settled = false, expanded = false, onToggleConversation, todoContent, target, onOpen, next, reviewQuestions = false, documentUpload }: {
  todo: string; busy: boolean; error: string; complete?: boolean; stepId?: string; disabled: boolean; settled?: boolean;
  onRefresh: () => void; todoContent?: ReactNode; reviewQuestions?: boolean; children?: ReactNode; conversation?: ReactNode; documentUpload?: { view: string; initial: boolean };
  expanded?: boolean; onToggleConversation?: () => void; target?: TaskTarget | null; onOpen?: () => void; next?: { href: string; label: string };
}) {
  const documentHelp = documentUpload ? scenarioDocumentHelp(documentUpload.view) : null;
  return <section className="task-assistant" aria-label="Mr VvE step assistant" translate="no">
    <div className="task-assistant-heading"><div className="task-assistant-avatar" aria-hidden="true">M<span>VvE</span></div><h2>Mr VvE <span>Step guidance</span></h2>
      {onToggleConversation && <button className="assistant-disclosure" type="button" onClick={onToggleConversation} aria-expanded={expanded} aria-controls="step-chat-log" aria-label={expanded ? "Hide conversation with Mr VvE" : "Show conversation with Mr VvE"}>{expanded ? "Hide conversation" : "Show conversation"}<Icon name="chevron" /></button>}
    </div>
    <div className="task-assistant-body">
      <div className="task-assistant-todo" data-complete={complete} role="status" aria-live="polite" aria-atomic="true">
        <div className="task-assistant-todo-heading"><strong>{complete ? "Step completed" : "Current to-do"}</strong>{!complete && !settled && <button className="quiet" type="button" disabled={busy || disabled} onClick={onRefresh} aria-label="Refresh next to-do">↻</button>}</div>
        <div className="task-assistant-todo-text">{complete ? <span>{stepId === "2.1.5" ? "Your decision brief is ready. Download it as a PDF or Word document to share with the owners." : stepId ? "No further action is needed here. Use Reopen this step only if you want to change this task's data." : noOpenTasks}</span> : <span>{visibleFieldNames(todo || (busy ? "Checking this step." : "Loading your current step."))}</span>}</div>
        {!complete && busy && <span className="muted guidance-update">Preparing your next instruction…</span>}
        {!complete && error && <p className="form-error">{error} The required action above is still available. <button className="quiet" type="button" disabled={disabled} onClick={onRefresh}>Try again</button></p>}
        {!complete && todoContent}
        <div className="task-guidance-actions">
        {!complete && documentUpload && documentHelp && <button type="button" className={(documentUpload.initial ? "primary" : "secondary") + " task-target"} disabled={disabled} onClick={() => openScenarioDocumentUpload(documentUpload.view)}><Icon name="upload" />{documentHelp.button}</button>}
        {!complete && target && onOpen && <button type="button" className="secondary task-target" onClick={onOpen}>{documentUpload?.initial && documentHelp ? documentHelp.manual : target.label}</button>}
        {!complete && reviewQuestions && <button type="button" className="secondary task-target" onClick={() => window.dispatchEvent(new CustomEvent("open-task-target", { detail: { decision: "choice", field: "Questions for the owners meeting (optional)" } }))}>Review optional meeting questions</button>}
        {complete && stepId === "2.1.5" && <button type="button" className="primary task-target" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(decisionDownloadEvent))}><Icon name="arrowDown" />Download decision brief (PDF / Word)</button>}
        {complete && next && <a className="secondary task-target" href={next.href}>{next.label}</a>}
        </div>
        {!complete && documentHelp && <details className="step-about scenario-document-help"><summary>How document import works</summary><p>Upload a PDF, Word or Excel file to Mr VvE. {documentHelp.instruction}</p></details>}
      </div>
      {children}<div className="step-chat-slot">{conversation}</div>
    </div>
  </section>;
}
export function TaskAssistant({ view, state, paused, onTodo, onAsk, children, conversation, expanded, onToggleConversation }: { view: string; state: ProjectState; paused: boolean; onTodo: (todo: string) => void; onAsk?: (text: string) => void; children?: ReactNode; conversation?: ReactNode; expanded?: boolean; onToggleConversation?: () => void }) {
  const project = useProject();
  const { record, draft, dirty, loading, assessmentComplete, mjopAvailability, mjopLoading, mjopSaving, mjopError, answerMjop, saving } = useAssessment();
  const feasibility = useFeasibility(), step = feasibilitySteps.find(item => item.view === view);
  const [result, setResult] = useState<{ key: string; todo: string } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [refresh, setRefresh] = useState(0);
  const generated = useRef(0), overview = view === "workflow" || view === "feasibility", waitingForStudy = Boolean((overview || step) && feasibility?.loading);
  const [uploadPending, setUploadPending] = useState(false);
  const intakePhase = view === "assessment" && !assessmentComplete ? mjopIntakePhase(mjopAvailability, Boolean(mjopLoading), uploadPending) : null;
  const current = draft ?? record, target = intakePhase ? null : taskTarget(view, current, feasibility?.draft);
  const fixedTodo = intakePhase ? intakePhase === "loading" ? "Checking your MJOP answer…" : intakePhase === "question" ? mjopQuestion : mjopUploadTodo : view === "assessment" && current ? assessmentTaskStatus(assessmentReadiness(current), dirty, assessmentComplete)
    : overview && current && !waitingForStudy ? overviewTaskStatus(view, { completed: state.completed, assessmentComplete, buildingDirty: dirty, studyDirty: feasibility?.dirty }, feasibility?.draft, current)
    : feasibility?.draft && step ? feasibilityTaskStatus(feasibility.draft, step.id, record ?? undefined, { completed: feasibility.completed, dirty: feasibility.dirty, buildingDirty: dirty, assessmentComplete }) : null;
  const complete = overview ? fixedTodo === noOpenTasks : view === "assessment" ? assessmentComplete && !dirty : !dirty && !feasibility?.dirty && Boolean(step && state.completed.includes(step.id));
  const documentStart = step && feasibility?.draft ? scenarioDocumentStartTodo(step.id, feasibility.draft) : null;
  const documentChoice = Boolean(documentStart && fixedTodo === documentStart);
  const contextual = !documentChoice && !intakePhase && !complete && !overview && (view === "assessment" ? fixedTodo === null : Boolean(step && !usesFixedFeasibilityGuidance(step.id) && assessmentComplete && !dirty && feasibility?.draft && !feasibility.dirty && feasibilityMissing(feasibility.draft, step.id, record ?? undefined).length));
  const payload = JSON.stringify({ view, detail: state.detail, completed: [...state.completed].sort(), dirty, ...(dirty ? { draftSummary: draftTaskSummary(draft) } : {}) });
  const key = payload + ":" + record?.building.revision + ":" + feasibility?.record?.revision + ":" + Boolean(assessmentComplete) + ":" + mjopAvailability;
  const fallbackTodo = complete ? noOpenTasks : fixedTodo ?? (target ? target.label + ". Enter the required information, then save your changes in the bottom bar." : "Review the information in this task.");
  const todo = currentTaskGuidance(fallbackTodo, key, result, contextual);
  const following = nextWorkspaceStep(assessmentComplete, state.completed);
  const next = following ? { href: "#" + following.view, label: "Continue to " + following.id + " " + following.title } : { href:"#workflow?step=D2", label:"Return to the workflow for the owners' scenario vote" };
  useEffect(() => { onTodo(todo); }, [todo, onTodo]);
  useEffect(() => {
    const applied = (event: Event) => { if ((event as CustomEvent).detail?.projectId === project.id) setUploadPending(false); };
    window.addEventListener(mjopImportAppliedEvent, applied);
    return () => window.removeEventListener(mjopImportAppliedEvent, applied);
  }, [project.id]);
  useEffect(() => {
    if (!record || loading || waitingForStudy || mjopLoading || paused || !contextual) { setBusy(false); return; }
    if (result?.key === key && generated.current === refresh) { setBusy(false); return; }
    const controller = new AbortController(); setBusy(true); setError("");
    const timer = setTimeout(async () => {
      try {
        const response = await project.request("/api/guidance", { method:"POST", headers:{"Content-Type":"application/json"}, body:payload, signal:controller.signal });
        const data = await response.json();
        if (!response.ok || typeof data.todo !== "string") throw Error("The case-specific instruction is unavailable.");
        if (!controller.signal.aborted) { setResult({ key, todo:data.todo }); generated.current = refresh; }
      } catch (problem) { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "The contextual explanation is unavailable."); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }, dirty ? 1400 : 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, payload, loading, waitingForStudy, mjopLoading, paused, contextual, refresh]);
  const intake = intakePhase && <MjopIntakeCard embedded answer={mjopAvailability ?? null} loading={intakePhase === "loading"} saving={Boolean(mjopSaving || saving || paused)} error={mjopError || ""} showUpload={intakePhase === "upload"} onDismiss={() => setUploadPending(false)} onUpload={() => { openMjopUpload(true); }} onAnswer={answer => {
    void answerMjop(answer).then(saved => {
      if (!saved) return;
      setUploadPending(answer === "yes");
      if (answer === "yes") requestAnimationFrame(() => { openMjopUpload(); });
    });
  }} />;
  return <TaskAssistantCard documentUpload={scenarioDocumentHelp(view) ? { view, initial: documentChoice } : undefined} todoContent={intake} reviewQuestions={Boolean(view === "feasibility-5" && feasibility?.draft && !feasibility.draft.decisionQuestions.trim() && !feasibilityMissing(feasibility.draft, "2.1.5", record ?? undefined).length && target?.field !== "Questions for the owners meeting (optional)")} todo={todo} busy={contextual && busy} error={contextual ? error : ""} target={target} onOpen={() => window.dispatchEvent(new CustomEvent("open-task-target", { detail:target }))} next={next} complete={complete} stepId={view === "assessment" ? "1.3" : step?.id} settled={!contextual} disabled={paused || loading || waitingForStudy} onRefresh={() => setRefresh(value => value + 1)} conversation={conversation} expanded={expanded} onToggleConversation={onToggleConversation}>{children}{!intakePhase && state.delivery === "auto" && onAsk && <PromptSuggestions prompts={stepPrompts(view, { assessmentComplete, completed:state.completed, hasPreferredScenario:Boolean(feasibility?.draft && selectedScenarios(feasibility.draft).length) })} disabled={paused || loading || waitingForStudy} onAsk={onAsk} />}</TaskAssistantCard>;
}
