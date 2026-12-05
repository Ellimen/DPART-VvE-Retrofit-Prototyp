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
  feasibilitySteps, initialProject, nextWorkspaceStep, phases, resolveView, workflowNotes,
  type ProjectState, type StepId, type View,
} from "./prototype";
import { Icon, phaseIcons } from "./icons";
import { EnergyLabelBadge } from "./rating-badges";
import { energyLabelState } from "../lib/energy-label";
import { Dialog, revealChat } from "./project-ui";

const projectStorageKey = "vve-den-hof-feasibility-v1";
const navigation = [["dashboard", "Dashboard"], ["workflow", "Project workflow"], ["chat", "VvE chat"]] as const;
const markerLabels = {
  decision: "Intermediate decision",
  conditional: "If applicable",
  mixed: "Intermediate decision or formal approval",
  approval: "Formal approval",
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

export function Dashboard({ state }: { state: ProjectState }) {
  const { record, loading, assessmentComplete } = useAssessment();
  const next = nextWorkspaceStep(assessmentComplete, state.completed);
  const building = record?.building;

  return (
    <section id="dashboard" className="view" aria-labelledby="dashboard-title">
      <p className="eyebrow">{[building?.name, building?.city].filter(Boolean).join(" · ") || "Your building"}</p>
      <h1 id="dashboard-title" tabIndex={-1}>Dashboard</h1>
      <div className="dashboard-project">
        <article className="project-hero">
          <div className="project-intro">
            <span className="status demo">{building?.isExample === false ? "Building record" : "Fictional example"}</span>
            <h2>Your building overview</h2>
            <p>Building information and renovation progress in one place.</p>
            <a className="primary" href="#workflow">Open project workflow</a>
          </div>
          <dl className="project-facts">
            <div><dt>Homes</dt><dd>{building ? building.homes ?? "Unknown" : "Loading…"}</dd></div>
            <div><dt>Building record</dt><dd>{record ? record.components.length + " components" : "Loading…"}</dd></div>
            <div><dt>Recorded energy label</dt><dd>{record ? <EnergyLabelBadge value={energyLabelState(record).display} /> : "Loading…"}</dd></div>
          </dl>
        </article>
        <section className="card dashboard-next" aria-labelledby="dashboard-next-title">
          <div className="row">
            <h2 id="dashboard-next-title">Next open step</h2>
          </div>
          {loading || !record ? <p role="status">Loading your next step…</p> : next ? (
            <>
              <h3>{next.id} · {next.title}</h3>
              <p>{next.description}</p>
              <a className="quiet" href={"#" + next.view}>Open step</a>
            </>
          ) : (
            <>
              <p>No open steps in the current workspace.</p>
            </>
          )}
        </section>
      </div>
    </section>
  );
}

export function Workflow({ completed }: { completed: StepId[] }) {
  const { record, assessmentComplete } = useAssessment();
  return (
    <section id="workflow" className="view" aria-labelledby="workflow-title">
      <p className="eyebrow">{record?.building.name || "Your building"} · Retrofit project</p>
      <h1 id="workflow-title" tabIndex={-1}>Project workflow</h1>
      <ul className="workflow-legend" aria-label="Decision types">
        <li className="marker decision">{markerLabels.decision}</li>
        <li className="marker conditional">{markerLabels.conditional}</li>
        <li className="marker approval">{markerLabels.approval}</li>
      </ul>
      <div className="phase-grid">
        {phases.map(({ title, steps }, index) => (
          <article key={title} className={index === 1 ? "phase active" : "phase"} data-phase={index + 1}>
            <div className="phase-head">
              <div className="phase-label"><Icon name={phaseIcons[index]} /><p>Phase {index + 1}</p></div>
              <h2>{title}</h2>
            </div>
            <ol>
              {steps.map((step) => (
                <li key={step.id} className={step.id === "2.1" || step.id === "1.3" ? "workflow-available" : "workflow-row"}>
                  {step.id === "2.1" ? (
                    <>
                      <a className="workflow-task-link" href="#feasibility"><span className="step-id">{step.id}</span><span>{step.title}</span>{assessmentComplete && feasibilitySteps.every(item => completed.includes(item.id)) && <span className="completion-tick" aria-label="Completed">✓</span>}</a>
                      <p className="workflow-description">{step.description}</p>
                      <ol className="workflow-substeps" aria-label="Study feasibility substeps">
                        {feasibilitySteps.map((substep) => (
                          <li key={substep.id}>
                            <a className="workflow-task-link" href={"#" + substep.view}>
                              <span className="step-id">{substep.id}</span>
                              <span>{substep.title}</span>
                              {completed.includes(substep.id) && <span className="completion-tick" aria-label="Completed">✓</span>}
                            </a>
                          </li>
                        ))}
                      </ol>
                    </>
                  ) : step.id === "1.3" ? (
                    <>
                      <a className="workflow-task-link" href="#assessment"><span className="step-id">{step.id}</span><span>{step.title}</span>{assessmentComplete && <span className="completion-tick" aria-label="Completed">✓</span>}</a>
                      <p className="workflow-description">{step.description}</p>
                    </>
                  ) : (
                    <>
                      <span className={step.marker ? "marker " + step.marker : "step-id"}>
                        {step.id}{step.marker && <span className="sr-only"> · {markerLabels[step.marker]}</span>}
                      </span>
                      <div>
                        <strong className="workflow-step-title"><span>{step.title}</span>{step.completed && <span className="workflow-completed" role="img" aria-label={step.id + " completed"}><Icon name="check" /></span>}</strong>
                        {step.marker === "mixed" && <small>{markerLabels.mixed}</small>}
                        <p className="workflow-description">{step.description}</p>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ol>
          </article>
        ))}
      </div>
      <aside className="card workflow-notes" aria-label="Notes on the renovation process">
        {workflowNotes.map((note) => (
          <div key={note.title}><h2>{note.title}</h2><p>{note.text}</p></div>
        ))}
      </aside>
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
    return () => window.removeEventListener("hashchange", navigate);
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
  const hasTaskAssistant = view === "assessment" || feasibilitySteps.some(step => step.view === view);
  function openChat() { setChatOpen(true); revealChat(); }
  function openStepChat() { setStepChatOpen(true); revealChat("step-chat"); }
  function askQuestion(text: string) { setStepQuestion({ id: crypto.randomUUID(), text }); openStepChat(); }
  const stepChat = <VveChat key={"step-chat-" + view} mode="step" inline expanded={stepChatOpen} onExpand={openStepChat} hidden={false} view={view} detail={state.detail} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} questionRequest={stepQuestion} currentTodo={currentTodo} draftSummary={dirty ? draftTaskSummary(draft) : feasibility?.dirty && feasibility.draft ? JSON.stringify({ feasibility: feasibilityContext(feasibility.draft), unsaved: true }) : ""} onBusyChange={setChatBusy} />;
  const renderAssistant = (children?: ReactNode) => <TaskAssistant key={"guidance-" + view} view={view} state={state} paused={chatBusy} onTodo={updateTodo} conversation={stepChat} expanded={stepChatOpen} onToggleConversation={() => setStepChatOpen(current => !current)}>{children}</TaskAssistant>;
  const assistant = hasTaskAssistant ? renderAssistant() : undefined;

  return (
    <>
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
            Settings
          </button>
        </div>
      </header>
      {view !== "chat" && !hasTaskAssistant && <button className="vivi-launcher" type="button" aria-expanded={chatOpen} aria-controls="chat" onClick={() => {
        setChatOpen(current => !current);
        requestAnimationFrame(() => document.getElementById("chat-input")?.focus());
      }}>✦ Mr VvE</button>}
      <main className={"shell detail-" + state.detail} onFocusCapture={event => {
        const target = event.target as HTMLElement;
        if (target.closest("#chat, #step-chat, .task-assistant")) return;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
          const label = target.labels?.[0]?.textContent?.trim() ?? target.getAttribute("aria-label") ?? target.name;
          setChatFocus((label + (target.value ? " · Current field value: " + target.value : "")).slice(0, 500));
        }
      }}>
        {view === "dashboard" && <Dashboard state={state} />}
        {view === "workflow" && <Workflow completed={state.completed} />}
        {view === "assessment" && <BuildingAssessment detail={state.detail} assistant={renderAssistant} onAskField={text => { setChatFocus("Step 1.3 field help"); askQuestion(text); }} />}
        {view !== "dashboard" && view !== "workflow" && view !== "chat" && view !== "assessment" && (
          <Feasibility key={"page-" + view} view={view} state={state} assistant={assistant} />
        )}
        <VveChat key="workspace-chat" hidden={hasTaskAssistant || view !== "chat" && !chatOpen} view={view === "chat" ? lastTask : view} detail={state.detail} floating={view !== "chat"} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} onClose={() => setChatOpen(false)} draftSummary={dirty ? draftTaskSummary(draft) : ""} />
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        <fieldset>
          <legend>Level of detail</legend>
          <label><input type="radio" name="detail" checked={state.detail === "compact"} onChange={() => setState((current) => ({ ...current, detail: "compact" }))} /> Quick view</label>
          <label><input type="radio" name="detail" checked={state.detail === "detailed"} onChange={() => setState((current) => ({ ...current, detail: "detailed" }))} /> Detailed view</label>
        </fieldset>
        <fieldset>
          <legend>Additional AI suggestions</legend>
          <label><input type="radio" name="delivery" checked={state.delivery === "auto"} onChange={() => setState((current) => ({ ...current, delivery: "auto" }))} /> Show automatically</label>
          <label><input type="radio" name="delivery" checked={state.delivery === "manual"} onChange={() => setState((current) => ({ ...current, delivery: "manual" }))} /> Show only when requested</label>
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

