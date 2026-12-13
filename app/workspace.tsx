"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { VveChat } from "./chat";
import { TaskAssistant, type StepQuestion } from "./task-assistant";
import { draftTaskSummary } from "../lib/task-context";
import { Feasibility } from "./feasibility";
import { BuildingAssessment } from "./assessment";
import { AssessmentProvider, useAssessment } from "./assessment-state";
import { FeasibilityProvider, useFeasibility } from "./feasibility-state";
import { feasibilityContext } from "../lib/feasibility-model";
import {
  feasibilitySteps, initialProject, nextWorkflowStep, phases, resolveView, workflowNotes,
  type ProjectState, type StepId, type View,
} from "./prototype";
import { Icon, phaseIcons } from "./icons";
import { CompletionMark, FlowArrow } from "./workflow-visuals";
import { Dialog, revealChat } from "./project-ui";
import { Dashboard } from "./project-dashboard";
import { demoResetStorageKey, projectStorageKey, reloadAfterDemoReset } from "../lib/demo-browser";

const navigation = [["dashboard", "Dashboard"], ["workflow", "Project workflow"], ["chat", "VvE chat"]] as const;
const markerLabels = {
  decision: "Owners' vote",
  conditional: "If applicable",
  mixed: "Budget decision / approval vote if needed",
  approval: "Formal approval vote",
};

function readProject(): ProjectState {
  try {
    const saved: Partial<ProjectState> | null = JSON.parse(localStorage.getItem(projectStorageKey) ?? "null");
    return {
      completed: feasibilitySteps.filter((step) => saved?.completed?.includes(step.id)).map((step) => step.id),
      detail: saved?.detail === "detailed" ? "detailed" : "compact",
      delivery: saved?.delivery === "manual" ? "manual" : "auto",
    };
  } catch {
    return initialProject;
  }
}

export { Dashboard } from "./project-dashboard";

export function Workflow({ completed, assistant, detail = "compact" }: { completed: StepId[]; assistant?: ReactNode; detail?: "compact" | "detailed" }) {
  const { record, assessmentComplete } = useAssessment();
  const studyComplete = assessmentComplete && feasibilitySteps.every(item => completed.includes(item.id));
  const nextId = nextWorkflowStep(assessmentComplete, completed)?.id;
  const currentPhase = Math.max(0, phases.findIndex(phase => phase.steps.some(step => step.id === nextId)));
  const [selectedPhase, setSelectedPhase] = useState<number | null>(null);
  const activePhase = selectedPhase ?? currentPhase;
  const detailed = detail === "detailed";
  const isComplete = (id: string, saved?: boolean) => id === "1.3" ? assessmentComplete : id === "2.1" ? studyComplete : Boolean(saved);
  return (
    <section id="workflow" className="view" aria-labelledby="workflow-title">
      <p className="eyebrow">{record?.building.name || "Your building"} · Retrofit project</p>
      <h1 id="workflow-title" tabIndex={-1}>Project workflow</h1>
      <p className="workflow-intro">Your renovation, from the first idea to using the improved building.</p>
      <nav className="phase-overview" aria-label="Renovation phases">
        {phases.map((phase, index) => {
          const done = phase.steps.every(step => isComplete(step.id, step.completed));
          return <button type="button" className={"phase-summary" + (index === activePhase ? " selected" : "")} key={phase.title} aria-pressed={index === activePhase} aria-controls={"workflow-phase-" + index} onClick={() => setSelectedPhase(index)}><span className="phase-number"><Icon name={phaseIcons[index]} /></span><span><small>Phase {index + 1}</small><strong>{phase.title}</strong><span className={"phase-status " + (done ? "done" : index === currentPhase ? "current" : "planned")}>{done ? "Completed" : index === currentPhase ? "In progress" : "Upcoming"}</span></span></button>;
        })}
      </nav>
      {assistant}
      <ul className="workflow-legend" aria-label="Votes and optional steps">
        <li className="marker decision"><Icon name="vote" />{markerLabels.decision}</li>
        <li className="marker conditional">{markerLabels.conditional}</li>
        <li className="marker approval"><Icon name="vote" />{markerLabels.approval}</li>
      </ul>
      <div className="phase-grid focused-phase-grid">
        {phases.map(({ title, steps }, index) => (
          <div className="workflow-phase" key={title} id={"workflow-phase-" + index} hidden={index !== activePhase}>
            <article className={index === currentPhase ? "phase active" : "phase"} data-phase={index + 1}>
              <div className="phase-head">
                <div className="phase-label"><Icon name={phaseIcons[index]} /><p>Phase {index + 1}</p></div>
                <h2>{title}</h2>
              </div>
              <ol className="workflow-steps" aria-label={"Phase " + (index + 1) + " steps"}>
                {steps.map((step, stepIndex) => (
                  <li key={step.id} data-workflow-step={step.id} aria-current={step.id === nextId ? "step" : undefined} className={(step.id === "2.1" || step.id === "1.3" ? "workflow-available" : "workflow-row") + (step.id === nextId ? " workflow-next" : "")}>
                    {step.id === "2.1" || step.id === "1.3" ? (
                      <>
                        <a className="workflow-task-link" href={step.id === "2.1" ? "#feasibility" : "#assessment"}>
                          <span className="step-id">{step.id}</span><span>{step.title}</span>
                          {(step.id === "1.3" ? assessmentComplete : studyComplete) && <CompletionMark />}
                        </a>
                        <span className={"workflow-state " + (isComplete(step.id) ? "done" : step.id === nextId ? "current" : "planned")}>{isComplete(step.id) ? "Completed" : step.id === nextId ? "Next task" : "Upcoming"}</span>
                        <details className="workflow-step-details" open={detailed} key={detail}><summary>What this step involves</summary><p className="workflow-description">{step.description}</p></details>
                      </>
                    ) : (
                      <>
                        <span className="step-id">{step.id}</span>
                        <div>
                          {step.marker && <span className={"workflow-kind marker " + step.marker}>
                            {step.marker !== "conditional" && <Icon name="vote" />}{markerLabels[step.marker]}
                          </span>}
                          <strong className="workflow-step-title"><span>{step.title}</span>{step.completed && <CompletionMark label={step.id + " completed"} />}</strong>
                          <span className={"workflow-state " + (step.completed ? "done" : step.id === nextId ? "current" : "planned")}>{step.completed ? "Completed" : step.id === nextId ? "Next decision" : "Upcoming"}</span>
                          <details className="workflow-step-details" open={detailed} key={detail}><summary>What this step involves</summary><p className="workflow-description">{step.description}</p></details>
                        </div>
                      </>
                    )}
                    {stepIndex < steps.length - 1 && <FlowArrow className="workflow-step-connector" />}
                  </li>
                ))}
              </ol>
            </article>
            {index < phases.length - 1 && <FlowArrow className="phase-connector" />}
          </div>
        ))}
      </div>
      <details className="card workflow-background" open={detailed} key={detail}><summary>Background: funding, decisions and permissions</summary><aside className="workflow-notes" aria-label="Notes on the renovation process">
        {workflowNotes.map((note) => (
          <div key={note.title}><h2>{note.title}</h2><p>{note.text}</p></div>
        ))}
      </aside></details>
    </section>
  );
}

function WorkspaceContent() {
  const [view, setView] = useState<View>("dashboard");
  const [preferences, setState] = useState(initialProject);
  const feasibility = useFeasibility();
  const state = { ...preferences, completed: feasibility?.completed ?? preferences.completed };
  const [loaded, setLoaded] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [stepChatOpen, setStepChatOpen] = useState(false);
  const [chatFocus, setChatFocus] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [stepQuestion, setStepQuestion] = useState<StepQuestion | null>(null);
  const [taskMessage, setTaskMessage] = useState({ view: "", text: "" });
  const currentTodo = taskMessage.view === view ? taskMessage.text : "";
  const updateTodo = useCallback((text: string) => setTaskMessage(current => current.view === view && current.text === text ? current : { view, text }), [view]);
  const [lastTask, setLastTask] = useState<View>("dashboard");
  const { dirty, draft } = useAssessment();
  const settingsDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setState(readProject());
    setLoaded(true);
    setView(resolveView(window.location.hash));

    function navigate() {
      const current = resolveView(window.location.hash);
      setView(current);
      if (current !== "chat") setChatFocus("");
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.getElementById(current + "-title")?.focus({ preventScroll: true }));
    }

    window.addEventListener("hashchange", navigate);
    function resetFromAnotherTab(event: StorageEvent) {
      if (event.key === demoResetStorageKey && event.newValue) {
        reloadAfterDemoReset(window.location);
      }
    }
    window.addEventListener("storage", resetFromAnotherTab);
    return () => { window.removeEventListener("hashchange", navigate); window.removeEventListener("storage", resetFromAnotherTab); };
  }, []);

  useEffect(() => { if (view !== "chat") setLastTask(view); }, [view]);
  useEffect(() => { setStepChatOpen(false); setStepQuestion(null); setChatBusy(false); }, [view]);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(projectStorageKey, JSON.stringify(state));
    } catch {
      // The demo still works when browser storage is unavailable.
    }
  }, [loaded, preferences]);


  const navigationView = view === "dashboard" || view === "chat" ? view : "workflow";
  const hasTaskAssistant = view === "workflow" || view === "feasibility" || view === "assessment" || feasibilitySteps.some(step => step.view === view);
  function openChat() { setChatOpen(true); revealChat(); }
  function openStepChat() { setStepChatOpen(true); revealChat("step-chat"); }
  function askQuestion(text: string) { setStepQuestion({ id: crypto.randomUUID(), text }); openStepChat(); }
  const stepChat = <VveChat key={"step-chat-" + view} mode="step" inline expanded={stepChatOpen} onExpand={openStepChat} hidden={false} view={view} detail={state.detail} showSuggestions={state.delivery === "auto"} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} questionRequest={stepQuestion} currentTodo={currentTodo} draftSummary={dirty ? draftTaskSummary(draft) : feasibility?.dirty && feasibility.draft ? JSON.stringify({ feasibility: feasibilityContext(feasibility.draft), unsaved: true }) : ""} onBusyChange={setChatBusy} />;
  const renderAssistant = (children?: ReactNode) => <TaskAssistant key={"guidance-" + view} view={view} state={state} paused={chatBusy} onTodo={updateTodo} onAsk={askQuestion} conversation={stepChat} expanded={stepChatOpen} onToggleConversation={() => setStepChatOpen(current => !current)}>{children}</TaskAssistant>;
  const assistant = hasTaskAssistant ? renderAssistant() : undefined;

  return (
    <>
      <a className="skip-link" href="#workspace-main" onClick={event => { event.preventDefault(); document.getElementById("workspace-main")?.focus(); }}>Skip to content</a>
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="#dashboard">
            <span className="brand-mark" aria-hidden="true">▥</span>
            <span>Renovatie<small>VvE workspace</small></span>
          </a>
          <nav aria-label="Main navigation">
            {navigation.map(([id, label]) => (
              <a key={id} href={"#" + id} aria-current={navigationView === id ? "page" : undefined}>{label}</a>
            ))}
          </nav>
          <button className="secondary settings" type="button" aria-haspopup="dialog" onClick={() => settingsDialog.current?.showModal()}>
            <Icon name="sliders" /> Settings
          </button>
        </div>
      </header>
      {view !== "chat" && !hasTaskAssistant && <button className="vivi-launcher" type="button" aria-expanded={chatOpen} aria-controls="chat" onClick={() => {
        setChatOpen(current => !current);
        requestAnimationFrame(() => document.getElementById("chat-input")?.focus());
      }}>✦ Mr VvE</button>}
      <main id="workspace-main" tabIndex={-1} className={"shell detail-" + state.detail} onFocusCapture={event => {
        const target = event.target as HTMLElement;
        if (target.closest("#chat, #step-chat, .task-assistant")) return;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
          const label = target.labels?.[0]?.textContent?.trim() ?? target.getAttribute("aria-label") ?? target.name;
          setChatFocus((label + (target.value ? " · Current field value: " + target.value : "")).slice(0, 500));
        }
      }}>
        {view === "dashboard" && <Dashboard state={state} />}
        {view === "workflow" && <Workflow completed={state.completed} assistant={assistant} detail={state.detail} />}
        {view === "assessment" && <BuildingAssessment detail={state.detail} assistant={renderAssistant} onAskField={text => { setChatFocus("Step 1.3 field help"); askQuestion(text); }} />}
        {view !== "dashboard" && view !== "workflow" && view !== "chat" && view !== "assessment" && (
          <Feasibility key={"page-" + view} view={view} state={state} assistant={assistant} />
        )}
        <VveChat key="workspace-chat" hidden={hasTaskAssistant || view !== "chat" && !chatOpen} view={view === "chat" ? lastTask : view} detail={state.detail} showSuggestions={state.delivery === "auto"} floating={view !== "chat"} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} onClose={() => setChatOpen(false)} draftSummary={dirty ? draftTaskSummary(draft) : ""} />
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        <p>Choose how much information you see. You can always open details and ask for help.</p>
        <fieldset>
          <legend>Level of detail</legend>
          <label><input type="radio" name="detail" checked={state.detail === "compact"} onChange={() => setState((current) => ({ ...current, detail: "compact" }))} /> Quick view</label>
          <label><input type="radio" name="detail" checked={state.detail === "detailed"} onChange={() => setState((current) => ({ ...current, detail: "detailed" }))} /> Detailed view</label>
          <p className="muted">Quick view shows the next task and key figures first. Detailed view also opens project context and step explanations.</p>
        </fieldset>
        <fieldset>
          <legend>Show AI prompt suggestions</legend>
          <label><input type="radio" name="delivery" checked={state.delivery === "auto"} onChange={() => setState((current) => ({ ...current, delivery: "auto" }))} /> Yes</label>
          <label><input type="radio" name="delivery" checked={state.delivery === "manual"} onChange={() => setState((current) => ({ ...current, delivery: "manual" }))} /> No</label>
          <p className="muted">Choose a suggested question or action to ask Mr VvE about the current task.</p>
          <p className="muted">Your next to-do always updates automatically.</p>
        </fieldset>
        <p className="muted">Your settings are saved in this browser.</p>
      </Dialog>
    </>
  );
}

export function Workspace() {
  return <AssessmentProvider><FeasibilityProvider><WorkspaceContent /></FeasibilityProvider></AssessmentProvider>;
}

