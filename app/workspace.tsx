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
  feasibilitySteps, initialProject, nextWorkspaceStep, nextWorkflowStep, phases, resolveView, workflowNotes,
  type ProjectState, type StepId, type View,
} from "./prototype";
import { Icon, phaseIcons } from "./icons";
import { CompletionMark, FlowArrow } from "./workflow-visuals";
import { EnergyLabelBadge } from "./rating-badges";
import { energyLabelState } from "../lib/energy-label";
import { Dialog, revealChat } from "./project-ui";
import { DemoReset } from "./demo-reset";
import { ThemeSettings } from "./theme-settings";
import { InformationPreferences, type InformationPreferencesValue } from "./information-preferences";
import { WorkspaceWelcome, WorkspaceTour } from "./workspace-onboarding";
import { needsWelcome, onboardingStorageKey } from "../lib/onboarding";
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
      <DemoReset />
    </section>
  );
}

export function Workflow({ completed, assistant }: { completed: StepId[]; assistant?: ReactNode }) {
  const { record, assessmentComplete } = useAssessment();
  const studyComplete = assessmentComplete && feasibilitySteps.every(item => completed.includes(item.id));
  const nextId = nextWorkflowStep(assessmentComplete, completed)?.id;
  return (
    <section id="workflow" className="view" aria-labelledby="workflow-title">
      <p className="eyebrow">{record?.building.name || "Your building"} · Retrofit project</p>
      <h1 id="workflow-title" tabIndex={-1}>Project workflow</h1>
      {assistant}
      <ul className="workflow-legend" aria-label="Votes and optional steps">
        <li className="marker decision"><Icon name="vote" />{markerLabels.decision}</li>
        <li className="marker conditional">{markerLabels.conditional}</li>
        <li className="marker approval"><Icon name="vote" />{markerLabels.approval}</li>
      </ul>
      <div className="phase-grid">
        {phases.map(({ title, steps }, index) => (
          <div className="workflow-phase" key={title}>
            <article className={index === 1 ? "phase active" : "phase"} data-phase={index + 1}>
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
                        <p className="workflow-description">{step.description}</p>
                      </>
                    ) : (
                      <>
                        <span className="step-id">{step.id}</span>
                        <div>
                          {step.marker && <span className={"workflow-kind marker " + step.marker}>
                            {step.marker !== "conditional" && <Icon name="vote" />}{markerLabels[step.marker]}
                          </span>}
                          <strong className="workflow-step-title"><span>{step.title}</span>{step.completed && <CompletionMark label={step.id + " completed"} />}</strong>
                          <p className="workflow-description">{step.description}</p>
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
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const tourOrigin = useRef({ view: "dashboard" as View, scroll: 0, chatOpen: false });

  useEffect(() => {
    setState(readProject());
    setWelcomeOpen(needsWelcome(key => localStorage.getItem(key)));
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

  useEffect(() => { if (!tourOpen && view !== "chat") setLastTask(view); }, [view, tourOpen]);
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
  function updatePreferences(patch: Partial<InformationPreferencesValue>) { setState(current => ({ ...current, ...patch })); }
  const navigateTour = useCallback((target: View) => {
    window.history.replaceState(null, "", "#" + target);
    setView(target);
    window.scrollTo(0, 0);
  }, []);
  function startTour() {
    settingsDialog.current?.close();
    setChatOpen(false);
    tourOrigin.current = { view, scroll: window.scrollY, chatOpen };
    setTourOpen(true);
  }
  function finishWelcome(tour: boolean) {
    try {
      localStorage.setItem(projectStorageKey, JSON.stringify(state));
      localStorage.setItem(onboardingStorageKey, "complete");
    } catch { /* The choices still apply for this visit when storage is blocked. */ }
    setWelcomeOpen(false);
    if (tour) startTour();
    else requestAnimationFrame(() => document.getElementById(view + "-title")?.focus({ preventScroll: true }));
  }
  function finishTour() {
    setTourOpen(false);
    setChatOpen(tourOrigin.current.chatOpen);
    navigateTour(tourOrigin.current.view);
    requestAnimationFrame(() => {
      window.scrollTo(0, tourOrigin.current.scroll);
      document.getElementById(tourOrigin.current.view + "-title")?.focus({ preventScroll: true });
    });
  }
  const hasTaskAssistant = view === "workflow" || view === "feasibility" || view === "assessment" || feasibilitySteps.some(step => step.view === view);
  function openChat() { setChatOpen(true); revealChat(); }
  function openStepChat() { setStepChatOpen(true); revealChat("step-chat"); }
  function askQuestion(text: string) { setStepQuestion({ id: crypto.randomUUID(), text }); openStepChat(); }
  const stepChat = <VveChat key={"step-chat-" + view} mode="step" inline expanded={stepChatOpen} onExpand={openStepChat} hidden={false} view={view} detail={state.detail} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} questionRequest={stepQuestion} currentTodo={currentTodo} draftSummary={dirty ? draftTaskSummary(draft) : feasibility?.dirty && feasibility.draft ? JSON.stringify({ feasibility: feasibilityContext(feasibility.draft), unsaved: true }) : ""} onBusyChange={setChatBusy} />;
  const renderAssistant = (children?: ReactNode) => <TaskAssistant key={"guidance-" + view} view={view} state={state} paused={chatBusy || tourOpen || welcomeOpen} onTodo={updateTodo} onAsk={askQuestion} conversation={stepChat} expanded={stepChatOpen} onToggleConversation={() => setStepChatOpen(current => !current)}>{children}</TaskAssistant>;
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
        {view === "workflow" && <Workflow completed={state.completed} assistant={assistant} />}
        {view === "assessment" && <BuildingAssessment detail={state.detail} assistant={renderAssistant} onAskField={text => { setChatFocus("Step 1.3 field help"); askQuestion(text); }} />}
        {view !== "dashboard" && view !== "workflow" && view !== "chat" && view !== "assessment" && (
          <Feasibility key={"page-" + view} view={view} state={state} assistant={assistant} onAskField={text => { setChatFocus("Technical records in the current scenario"); askQuestion(text); }} />
        )}
        <VveChat key="workspace-chat" hidden={hasTaskAssistant || view !== "chat" && !chatOpen} view={view === "chat" ? lastTask : view} detail={state.detail} showSuggestions={state.delivery === "auto"} floating={view !== "chat"} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} onClose={() => setChatOpen(false)} draftSummary={dirty ? draftTaskSummary(draft) : ""} />
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        <ThemeSettings />
        <InformationPreferences value={state} onChange={updatePreferences} prefix="settings" />
        <section className="settings-introduction" aria-labelledby="settings-introduction-title">
          <h3 id="settings-introduction-title">Introduction and tour</h3>
          <p className="muted">Revisit the welcome choices or take a short tour of the workspace.</p>
          <div className="onboarding-actions">
            <button type="button" className="secondary" onClick={() => { settingsDialog.current?.close(); setWelcomeOpen(true); }}>Open introduction</button>
            <button type="button" className="secondary" onClick={startTour}>Restart tour</button>
          </div>
        </section>
        <p className="muted">Your settings are saved in this browser.</p>
      </Dialog>
      {welcomeOpen && <WorkspaceWelcome value={state} onChange={updatePreferences} onFinish={finishWelcome} />}
      {tourOpen && <WorkspaceTour view={view} onNavigate={navigateTour} onFinish={finishTour} />}
    </>
  );
}

export function Workspace() {
  return <AssessmentProvider><FeasibilityProvider><WorkspaceContent /></FeasibilityProvider></AssessmentProvider>;
}

