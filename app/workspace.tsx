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
import { ProjectList, ProjectSwitcher, useProjectDirectory, type Directory } from "./projects";
import { useProject } from "./project-context";
import { TaskTimeline, WorkflowHint } from "./task-timeline";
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
      ...initialProject,
      delivery: saved?.delivery === "manual" ? "manual" : "auto",
    };
  } catch {
    return initialProject;
  }
}

export function Dashboard({ state, directory }: { state: ProjectState; directory?: Directory }) {
  const { record, loading, assessmentComplete, error } = useAssessment();
  const study = useFeasibility();
  const { id } = useProject();
  const name = directory?.active?.name || record?.building.name.trim() || "Renovation project";
  return (
    <section id="dashboard" className="view" aria-labelledby="dashboard-title">
      <ProjectList directory={directory} loading={loading || Boolean(study?.loading)} loadError={error || study?.error}
        active={{ id, name, buildingName: record?.building.name ?? "", city: record?.building.city ?? "",
          homes: record?.building.homes ?? null, componentCount: record?.components.length ?? 0,
          energyLabel: record ? energyLabelState(record).display : "", assessmentComplete, completed: state.completed }} />
      <DemoReset name={name} />
    </section>
  );
}

export function Workflow({ completed, assistant, projectName }: { completed: StepId[]; assistant?: ReactNode; projectName?: string }) {
  const [hoveredStep, setHoveredStep] = useState("");
  const { record, assessmentComplete } = useAssessment();
  const studyComplete = assessmentComplete && feasibilitySteps.every(item => completed.includes(item.id));
  const nextId = nextWorkflowStep(assessmentComplete, completed)?.id;
  return (
    <section id="workflow" className="view" aria-labelledby="workflow-title">
      <p className="eyebrow">{projectName || record?.building.name || "Your building"} · Retrofit project</p>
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
                  <li key={step.id} data-workflow-step={step.id} aria-current={step.id === nextId ? "step" : undefined} className={(step.id === "2.1" || step.id === "1.3" ? "workflow-available" : "workflow-row") + (step.id === nextId ? " workflow-next" : "")} id={"workflow-step-" + step.id} tabIndex={-1}
                    onPointerEnter={event => { if (workflowNotes[step.id] && event.pointerType === "mouse") setHoveredStep(step.id); }}
                    onPointerLeave={() => setHoveredStep("")}>
                    {step.id === "2.1" || step.id === "1.3" ? (
                      <>
                        <a className="workflow-task-link" href={step.id === "2.1" ? "#feasibility" : "#assessment"}>
                          <span className="step-id">{step.id}</span><span>{step.title}</span><span className="open-arrow" aria-hidden="true">→</span>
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
                          {workflowNotes[step.id] && <WorkflowHint note={workflowNotes[step.id]} hover={hoveredStep === step.id} dismiss={() => setHoveredStep("")} />}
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
    </section>
  );
}

function WorkspaceContent() {
  const [view, setView] = useState<View>("dashboard");
  const [preferences, setState] = useState(initialProject);
  const feasibility = useFeasibility();
  const state = { ...preferences, completed: feasibility?.completed ?? preferences.completed };
  const [loaded, setLoaded] = useState(false);
  const directory = useProjectDirectory(view === "dashboard");
  const project = useProject();
  const [stepChatOpen, setStepChatOpen] = useState(false);
  const [chatFocus, setChatFocus] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [stepQuestion, setStepQuestion] = useState<StepQuestion | null>(null);
  const [taskMessage, setTaskMessage] = useState({ view: "", text: "" });
  const currentTodo = taskMessage.view === view ? taskMessage.text : "";
  const updateTodo = useCallback((text: string) => setTaskMessage(current => current.view === view && current.text === text ? current : { view, text }), [view]);
  const [lastTask, setLastTask] = useState<View>("dashboard");
  const { dirty, draft, record, assessmentComplete } = useAssessment();
  const projectName = directory.active?.name || record?.building.name.trim() || "Renovation project";
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const tourOrigin = useRef({ view: "dashboard" as View, scroll: 0 });

  useEffect(() => {
    setState(readProject());
    setWelcomeOpen(needsWelcome(key => localStorage.getItem(key)));
    setLoaded(true);
    navigate();

    function navigate() {
      const current = resolveView(window.location.hash);
      setView(current);
      if (current !== "chat") setChatFocus("");
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        const step = current === "workflow" && new URLSearchParams(window.location.hash.split("?")[1]).get("step");
        const target = step && document.getElementById("workflow-step-" + step);
        if (target) { target.scrollIntoView({ block: "center" }); target.focus({ preventScroll: true }); }
        else document.getElementById(current + "-title")?.focus({ preventScroll: true });
      });
    }

    window.addEventListener("hashchange", navigate);
    function resetFromAnotherTab(event: StorageEvent) {
      if (event.key === project.key(demoResetStorageKey) && event.newValue) {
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
      localStorage.setItem(projectStorageKey, JSON.stringify({ delivery: state.delivery }));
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
    tourOrigin.current = { view, scroll: window.scrollY };
    setTourOpen(true);
  }
  function finishWelcome(tour: boolean) {
    try {
      localStorage.setItem(projectStorageKey, JSON.stringify({ delivery: state.delivery }));
      localStorage.setItem(onboardingStorageKey, "complete");
    } catch { /* The choices still apply for this visit when storage is blocked. */ }
    setWelcomeOpen(false);
    if (tour) startTour();
    else requestAnimationFrame(() => document.getElementById(view + "-title")?.focus({ preventScroll: true }));
  }
  function finishTour() {
    setTourOpen(false);
    navigateTour(tourOrigin.current.view);
    requestAnimationFrame(() => {
      window.scrollTo(0, tourOrigin.current.scroll);
      document.getElementById(tourOrigin.current.view + "-title")?.focus({ preventScroll: true });
    });
  }
  const hasTaskAssistant = view === "workflow" || view === "feasibility" || view === "assessment" || feasibilitySteps.some(step => step.view === view);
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
          <ProjectSwitcher directory={directory} name={projectName} view={view} />
          <button className="secondary settings" type="button" aria-haspopup="dialog" onClick={() => settingsDialog.current?.showModal()}>
            Settings
          </button>
        </div>
      </header>
      <main className={"shell detail-" + state.detail} onFocusCapture={event => {
        const target = event.target as HTMLElement;
        if (target.closest("#chat, #step-chat, .task-assistant")) return;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
          const label = target.labels?.[0]?.textContent?.trim() ?? target.getAttribute("aria-label") ?? target.name;
          setChatFocus((label + (target.value ? " · Current field value: " + target.value : "")).slice(0, 500));
        }
      }}>
        {view === "dashboard" && <Dashboard state={state} directory={directory} />}
        {hasTaskAssistant && <TaskTimeline view={view} assessmentComplete={assessmentComplete} completed={state.completed} />}
        {view === "workflow" && <Workflow projectName={projectName} completed={state.completed} assistant={assistant} />}
        {view === "assessment" && <BuildingAssessment detail={state.detail} assistant={renderAssistant} onAskField={text => { setChatFocus("Step 1.3 field help"); askQuestion(text); }} />}
        {view !== "dashboard" && view !== "workflow" && view !== "chat" && view !== "assessment" && (
          <Feasibility projectName={projectName} key={"page-" + view} view={view} state={state} assistant={assistant} onAskField={text => { setChatFocus("Technical records in the current scenario"); askQuestion(text); }} />
        )}
        {view !== "dashboard" && <VveChat key="workspace-chat" hidden={view !== "chat"} view={view === "chat" ? lastTask : view} detail={state.detail} showSuggestions={state.delivery === "auto"} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} draftSummary={dirty ? draftTaskSummary(draft) : ""} />}
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        <ThemeSettings />
        <InformationPreferences value={state} onChange={updatePreferences} prefix="settings" />
        <section className="settings-introduction" aria-labelledby="settings-introduction-title">
          <h3 id="settings-introduction-title">Workspace tour</h3>
          <p className="muted">Take a tour of the main menu and project steps.</p>
          <div className="onboarding-actions">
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

