"use client";

import { useEffect, useRef, useState } from "react";
import { VveChat } from "./chat";
import { TaskAssistant, type StepQuestion } from "./task-assistant";
import { draftTaskSummary } from "../lib/task-context";
import { Feasibility } from "./feasibility";
import { BuildingAssessment } from "./assessment";
import { AssessmentProvider, useAssessment } from "./assessment-state";
import {
  feasibilitySteps, initialProject, nextStep, phases, resolveView, workflowNotes,
  type ProjectState, type StepId, type View,
} from "./prototype";
import { Icon, phaseIcons } from "./icons";
import { Dialog } from "./project-ui";
import { guidance, project } from "./story";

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

function Dashboard({ state }: { state: ProjectState }) {
  const next = nextStep(state.completed);
  const { record } = useAssessment();
  const building = record?.building;

  return (
    <section id="dashboard" className="view" aria-labelledby="dashboard-title">
      <p className="eyebrow">{building?.name ?? project.name} · {building?.city ?? project.city}</p>
      <h1 id="dashboard-title" tabIndex={-1}>Dashboard</h1>
      <div className="dashboard-project">
        <article className="project-hero">
          <div className="project-intro">
            <span className="status demo">{building?.isExample === false ? "Building record" : "Fictional example"}</span>
            <h2>Prepare your building renovation</h2>
            <p>Record the building’s condition in 1.3, then use the saved information to start the feasibility study in 2.1.</p>
            <a className="secondary" href="#assessment">Open 1.3 Assess the building</a>{" "}
            <a className="primary" href="#workflow">Open project workflow</a>
          </div>
          <dl className="project-facts">
            <div><dt>Homes</dt><dd>{building ? building.homes ?? "Unknown" : "Loading…"}</dd></div>
            <div><dt>Building record</dt><dd>{record ? record.components.length + " components" : "Loading…"}</dd></div>
            <div><dt>Current step</dt><dd>2.1 Study feasibility</dd></div>
          </dl>
        </article>
        <section className="card dashboard-next" aria-labelledby="dashboard-next-title">
          <div className="row">
            <h2 id="dashboard-next-title">Your next to-do</h2>
            <span className="status">{state.completed.length} / {feasibilitySteps.length} done</span>
          </div>
          {next ? (
            <>
              <h3>{next.id} · {next.title}</h3>
              <p>{state.delivery === "auto" && state.detail === "detailed" ? guidance[next.id] : next.description}</p>
              <a className="quiet" href={"#" + next.view}>Open {next.id}</a>
            </>
          ) : (
            <>
              <h3>Review the D2 decision brief</h3>
              <p>All five feasibility substeps are marked complete. Review the proposal and open checks before the owners’ meeting.</p>
              <a className="quiet" href="#feasibility-5">Open the decision brief</a>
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
      <p className="subtitle">Open 1.3 to add building data. Continue in 2.1 to review the saved record and explore the feasibility steps.</p>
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
                      <a className="workflow-task-link" href="#feasibility"><span className="step-id">{step.id}</span><span>{step.title}</span></a>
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
        <p className="muted">Process source · The VvE renovation process (T3), pp. 1–3.</p>
      </aside>
    </section>
  );
}

function WorkspaceContent() {
  const [view, setView] = useState<View>("dashboard");
  const [state, setState] = useState(initialProject);
  const [loaded, setLoaded] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatFocus, setChatFocus] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [stepQuestion, setStepQuestion] = useState<StepQuestion | null>(null);
  const [currentTodo, setCurrentTodo] = useState("");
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
  useEffect(() => { if (view !== "chat") setCurrentTodo(""); }, [view]);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(projectStorageKey, JSON.stringify(state));
    } catch {
      // The demo still works when browser storage is unavailable.
    }
  }, [loaded, state]);

  function toggleCompleted(id: StepId) {
    setState((current) => ({
      ...current,
      completed: current.completed.includes(id) ? current.completed.filter((item) => item !== id) : [...current.completed, id],
    }));
  }

  const navigationView = view === "dashboard" || view === "chat" ? view : "workflow";
  const hasTaskAssistant = view === "assessment" || feasibilitySteps.some(step => step.view === view);
  function openChat() { setChatOpen(true); requestAnimationFrame(() => document.getElementById("chat-input")?.focus()); }
  const assistant = hasTaskAssistant ? <TaskAssistant key={view} view={view} state={state} paused={chatBusy} onTodo={setCurrentTodo} onOpen={openChat} onAsk={text => { setStepQuestion({ id: crypto.randomUUID(), text }); openChat(); }} /> : undefined;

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
        if (target.closest("#chat, .task-assistant")) return;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
          const label = target.labels?.[0]?.textContent?.trim() ?? target.getAttribute("aria-label") ?? target.name;
          setChatFocus((label + (target.value ? " · Current field value: " + target.value : "")).slice(0, 500));
        }
      }}>
        {view === "dashboard" && <Dashboard state={state} />}
        {view === "workflow" && <Workflow completed={state.completed} />}
        {view === "assessment" && <BuildingAssessment detail={state.detail} assistant={assistant} />}
        {view !== "dashboard" && view !== "workflow" && view !== "chat" && view !== "assessment" && (
          <Feasibility key={view} view={view} state={state}
            assistant={assistant}
            onToggle={toggleCompleted}
            onReset={() => setState((current) => ({ ...current, completed: [] }))}
          />
        )}
        <VveChat hidden={view !== "chat" && !chatOpen} view={view === "chat" ? lastTask : view} detail={state.detail} floating={view !== "chat"} focus={chatFocus} unsaved={dirty} onClose={() => setChatOpen(false)} questionRequest={stepQuestion} currentTodo={currentTodo} draftSummary={dirty ? draftTaskSummary(draft) : ""} onBusyChange={setChatBusy} />
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        <fieldset>
          <legend>Level of detail</legend>
          <label><input type="radio" name="detail" checked={state.detail === "compact"} onChange={() => setState((current) => ({ ...current, detail: "compact" }))} /> Quick view</label>
          <label><input type="radio" name="detail" checked={state.detail === "detailed"} onChange={() => setState((current) => ({ ...current, detail: "detailed" }))} /> Detailed view</label>
        </fieldset>
        <fieldset>
          <legend>AI suggestions</legend>
          <label><input type="radio" name="delivery" checked={state.delivery === "auto"} onChange={() => setState((current) => ({ ...current, delivery: "auto" }))} /> Show automatically</label>
          <label><input type="radio" name="delivery" checked={state.delivery === "manual"} onChange={() => setState((current) => ({ ...current, delivery: "manual" }))} /> Show only when requested</label>
        </fieldset>
        <p className="muted">Your settings are saved in this browser.</p>
      </Dialog>
    </>
  );
}

export function Workspace() {
  return <AssessmentProvider><WorkspaceContent /></AssessmentProvider>;
}

