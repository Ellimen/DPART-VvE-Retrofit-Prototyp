"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { VveChat } from "./chat";
import { TaskAssistant, type StepQuestion } from "./task-assistant";
import { stepQuestionForScope, consumeStepQuestion } from "../lib/step-prompts";
import { draftTaskSummary } from "../lib/task-context";
import { Feasibility } from "./feasibility";
import { BuildingAssessment } from "./assessment";
import { AssessmentProvider, useAssessment } from "./assessment-state";
import { FeasibilityProvider, useFeasibility } from "./feasibility-state";
import { feasibilityContext } from "../lib/feasibility-model";
import {
  feasibilitySteps, initialProject, nextWorkflowStep, phaseForView, phases, resolveView, taskLabels, workflowNotes, workflowTargetFromHash,
  type ProjectState, type StepId, type View,
} from "./prototype";
import { Icon, phaseIcons } from "./icons";
import { CompletionMark, FlowArrow } from "./workflow-visuals";
import { ProjectList, ProjectSwitcher, useProjectDirectory, type Directory } from "./projects";
import { useProject } from "./project-context";
import { TaskFooter, WorkflowHint } from "./task-timeline";
import { energyLabelState } from "../lib/energy-label";
import { Dialog, revealChat } from "./project-ui";
import { ThemeSettings } from "./theme-settings";
import { InformationPreferences, type InformationPreferencesValue } from "./information-preferences";
import { WorkspaceWelcome, WorkspaceTour } from "./workspace-onboarding";
import { needsWelcome, onboardingStorageKey, resetWelcome, workspaceOnboardingEnabled } from "../lib/onboarding";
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
    </section>
  );
}

export function Workflow({ completed, assistant, projectName, openStudy = false }: { completed: StepId[]; assistant?: ReactNode; projectName?: string; openStudy?: boolean }) {
  const { record, assessmentComplete } = useAssessment();
  const validCompleted = assessmentComplete ? completed : [];
  const studyComplete = assessmentComplete && feasibilitySteps.every(item => validCompleted.includes(item.id));
  const nextId = nextWorkflowStep(assessmentComplete, completed)?.id;
  const studyCurrent = nextId === "2.1";
  const nextStudyStep = studyCurrent ? feasibilitySteps.find(item => !validCompleted.includes(item.id))?.id : undefined;
  const [studyOpen, setStudyOpen] = useState(studyCurrent || openStudy);
  useEffect(() => { if (studyCurrent || openStudy) setStudyOpen(true); }, [studyCurrent, openStudy]);

  return (
    <section id="workflow" className="view" aria-labelledby="workflow-title">
      <p className="eyebrow">{projectName || record?.building.name || "Your building"} · Retrofit project</p>
      <h1 id="workflow-title" tabIndex={-1}>Project workflow</h1>
      {assistant}
      <div className="phase-grid">
        {phases.map(({ title, steps }, index) => (
          <div className="workflow-phase" key={title}>
            <article className={index === 1 ? "phase active" : "phase"} data-phase={index + 1}>
              <div className="phase-head">
                <div className="phase-label"><Icon name={phaseIcons[index]} /><p>Phase {index + 1}</p></div>
                <h2>{title}</h2>
              </div>
              <ol className="workflow-steps" aria-label={"Phase " + (index + 1) + " steps"}>
                {steps.map((step, stepIndex) => {
                  const isStudy = step.id === "2.1";
                  const active = step.id === nextId && !(isStudy && studyOpen);
                  const done = step.id === "1.3" ? assessmentComplete : isStudy ? studyComplete : Boolean(step.completed);
                  return <li key={step.id} data-workflow-step={step.id} aria-current={active ? "step" : undefined} className={"workflow-row" + (active ? " workflow-next" : "")} data-completed={done} id={"workflow-step-" + step.id} tabIndex={-1}>
                    <span className="step-id">{step.id}</span>
                    <div className="workflow-task-body">
                      {(active || done || step.marker) && <div className="workflow-status-row">
                        {active && <span className="workflow-current-label">{taskLabels.nextOpen}</span>}
                        {done && <CompletionMark label={step.id + " completed"} />}
                        {step.marker && <span className={"workflow-kind marker " + step.marker}>
                          {step.marker !== "conditional" && <Icon name="vote" />}{markerLabels[step.marker]}
                        </span>}
                      </div>}
                      <strong className="workflow-step-title">
                        {isStudy ? <button className="workflow-study-toggle" type="button" aria-expanded={studyOpen} aria-controls="workflow-study-steps" onClick={() => setStudyOpen(value => !value)}><span>{step.title}</span><Icon name="chevron" /></button> : step.id === "1.3" ? <a className="workflow-task-link" href="#assessment"><span>{step.title}</span><span className="open-arrow" aria-hidden="true">→</span></a> : <span>{step.title}</span>}
                        {workflowNotes[step.id] && <WorkflowHint note={workflowNotes[step.id]} phase={index + 1} />}
                      </strong>
                      <p className="workflow-description">{step.description}</p>
                      {isStudy && <p className="workflow-study-progress">{feasibilitySteps.filter(item => validCompleted.includes(item.id)).length} of {feasibilitySteps.length} steps completed</p>}
                    </div>
                    {isStudy && <div className="workflow-study-children" id="workflow-study-steps" hidden={!studyOpen}>
                      {studyOpen && <ol className="workflow-substeps" aria-label="2.1 Study feasibility tasks">
                        {feasibilitySteps.map(task => {
                          const current = task.id === nextStudyStep;
                          const finished = validCompleted.includes(task.id);
                          return <li key={task.id} data-workflow-step={task.id} aria-current={current ? "step" : undefined} className={"workflow-substep" + (current ? " workflow-next" : "")} data-completed={finished} id={"workflow-step-" + task.id} tabIndex={-1}>
                            {(current || finished) && <div className="workflow-status-row">
                              {current && <span className="workflow-current-label">{taskLabels.nextOpen}</span>}
                              {finished && <CompletionMark label={task.id + " completed"} />}
                            </div>}
                            <a className="workflow-substep-link" href={"#" + task.view} title={task.description}><span className="step-id">{task.id}</span><span>{task.title}</span><span className="open-arrow" aria-hidden="true">→</span></a>
                          </li>;
                        })}
                      </ol>}
                    </div>}
                    {stepIndex < steps.length - 1 && <FlowArrow className="workflow-step-connector" />}
                  </li>;
                })}
              </ol>
            </article>
            {index < phases.length - 1 && <FlowArrow className="phase-connector" />}
          </div>
        ))}
      </div>
      <TaskFooter view="workflow" assessmentComplete={assessmentComplete} completed={completed} />
    </section>
  );
}

function WorkspaceContent() {
  const [view, setView] = useState<View>("dashboard");
  const [workflowTarget, setWorkflowTarget] = useState("");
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
  const [welcomeRequested, setWelcomeOpen] = useState(false);
  const [introductionReset, setIntroductionReset] = useState(false), [introductionError, setIntroductionError] = useState("");
  const [tourRequested, setTourOpen] = useState(false);
  const welcomeOpen = workspaceOnboardingEnabled && welcomeRequested, tourOpen = workspaceOnboardingEnabled && tourRequested;
  const tourOrigin = useRef({ view: "dashboard" as View, scroll: 0, workflowTarget: "" });

  useEffect(() => {
    setState(readProject());
    setWelcomeOpen(needsWelcome(key => localStorage.getItem(key)));
    setLoaded(true);
    navigate();

    function navigate() {
      const hash = window.location.hash;
      const current = resolveView(hash);
      const step = workflowTargetFromHash(hash);
      if (hash.replace(/^#/, "").split("?")[0] === "feasibility") window.history.replaceState(null, "", "#workflow?step=2.1");
      setView(current);
      setWorkflowTarget(step);
      if (current !== "chat") setChatFocus("");
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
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
  useEffect(() => { setStepChatOpen(false); setStepQuestion(current => stepQuestionForScope(current, { projectId: project.id, view })); setChatBusy(false); }, [view, project.id]);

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
  const navigateTour = useCallback((target: View, targetStep = "") => {
    const hash = "#" + target + (targetStep ? "?step=" + encodeURIComponent(targetStep) : "");
    const step = workflowTargetFromHash(hash);
    const nextView = resolveView(hash);
    window.history.replaceState(null, "", target === "feasibility" ? "#workflow?step=2.1" : hash);
    setView(nextView);
    setWorkflowTarget(step);
    window.scrollTo(0, 0);
  }, []);
  function startTour() {
    if (!workspaceOnboardingEnabled) return;
    settingsDialog.current?.close();
    tourOrigin.current = { view, scroll: window.scrollY, workflowTarget };
    setTourOpen(true);
  }
  function showIntroduction() {
    if (!workspaceOnboardingEnabled) return;
    settingsDialog.current?.close();
    setIntroductionReset(false);
    setIntroductionError("");
    setWelcomeOpen(true);
  }
  function resetIntroductionForParticipant() {
    if (!workspaceOnboardingEnabled) return;
    try {
      resetWelcome(localStorage);
      setIntroductionReset(true);
      setIntroductionError("");
    } catch {
      setIntroductionError("The introduction could not be reset because browser storage is unavailable. Allow storage and try again.");
    }
  }
  function finishWelcome(tour: boolean) {
    setIntroductionReset(false);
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
    navigateTour(tourOrigin.current.view, tourOrigin.current.workflowTarget);
    requestAnimationFrame(() => {
      window.scrollTo(0, tourOrigin.current.scroll);
      document.getElementById(tourOrigin.current.view + "-title")?.focus({ preventScroll: true });
    });
  }
  const hasTaskAssistant = view === "workflow" || view === "feasibility" || view === "assessment" || feasibilitySteps.some(step => step.view === view);
  function openStepChat() { setStepChatOpen(true); revealChat("step-chat"); }
  function askQuestion(text: string) { setStepQuestion({ id: crypto.randomUUID(), text, projectId: project.id, view }); openStepChat(); }
  const handleStepQuestion = useCallback((id: string) => setStepQuestion(current => consumeStepQuestion(current, id)), []);
  const stepChat = <VveChat key={"step-chat-" + project.id + ":" + view} mode="step" inline expanded={stepChatOpen} onExpand={openStepChat} hidden={false} view={view} detail={state.detail} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} questionRequest={stepQuestionForScope(stepQuestion, { projectId: project.id, view })} onQuestionHandled={handleStepQuestion} reviewConfirmation={view === "feasibility-1" && feasibility?.draft ? { checked: feasibility.draft.reviewed, dirty: feasibility.dirty } : undefined} currentTodo={currentTodo} draftSummary={dirty ? draftTaskSummary(draft) : feasibility?.dirty && feasibility.draft ? JSON.stringify({ feasibility: feasibilityContext(feasibility.draft), unsaved: true }) : ""} onBusyChange={setChatBusy} />;
  const renderAssistant = (children?: ReactNode) => <TaskAssistant key={"guidance-" + view} view={view} state={state} paused={chatBusy || tourOpen || welcomeOpen} onTodo={updateTodo} onAsk={askQuestion} conversation={stepChat} expanded={stepChatOpen} onToggleConversation={() => setStepChatOpen(current => !current)}>{children}</TaskAssistant>;
  const assistant = hasTaskAssistant ? renderAssistant() : undefined;

  return (
    <>
      <header className="top" data-phase={phaseForView(view)}>
        <div className="top-inner">
          <a className="brand" href="#dashboard">
            <span className="brand-mark" aria-hidden="true"><img src="/icon.png" width={40} height={40} alt="" /></span>
            <span>Renovation Compass<small>Guiding VvEs through renovation</small></span>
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
        {view === "workflow" && <Workflow openStudy={workflowTarget === "2.1" || workflowTarget.startsWith("2.1.")} projectName={projectName} completed={state.completed} assistant={assistant} />}
        {view === "assessment" && <BuildingAssessment introductionBlocked={!loaded || welcomeOpen || tourOpen} completed={state.completed} detail={state.detail} assistant={renderAssistant} onAskField={text => { setChatFocus("Step 1.3 field help"); askQuestion(text); }} />}
        {view !== "dashboard" && view !== "workflow" && view !== "chat" && view !== "assessment" && view !== "feasibility" && (
          <Feasibility introductionBlocked={!loaded || welcomeOpen || tourOpen} assistantBusy={chatBusy} projectName={projectName} key={"page-" + view} view={view} state={state} assistant={assistant} onAskField={text => { setChatFocus("Technical records in the current scenario"); askQuestion(text); }} />
        )}
        {view !== "dashboard" && <VveChat key="workspace-chat" hidden={view !== "chat"} view={view === "chat" ? lastTask : view} detail={state.detail} showSuggestions={state.delivery === "auto"} focus={chatFocus} unsaved={dirty || Boolean(feasibility?.dirty)} draftSummary={dirty ? draftTaskSummary(draft) : ""} />}
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        <ThemeSettings />
        <InformationPreferences value={state} onChange={updatePreferences} prefix="settings" />
        {workspaceOnboardingEnabled && <section className="settings-introduction" aria-labelledby="settings-introduction-title">
          <h3 id="settings-introduction-title">Introduction and tour</h3>
          <p className="muted">Read the quick guide to the timeline and Current to-do, or take the full tour.</p>
          <div className="onboarding-actions">
            <button type="button" className="secondary" onClick={showIntroduction}>View introduction</button>
            <button type="button" className="secondary" onClick={startTour}>Restart tour</button>
          </div>
          <div className="introduction-reset">
            <h4>Prepare for the next participant</h4>
            <p>Reset the introduction so it appears when this workspace is next opened or reloaded in this browser. Your saved building information, completed tasks and chats are kept.</p>
            <button type="button" className="secondary" disabled={introductionReset} onClick={resetIntroductionForParticipant}>Reset introduction for next participant</button>
            {introductionReset && <p className="introduction-reset-status" role="status"><Icon name="check" />Ready for the next participant. The introduction will appear next time this workspace is opened or reloaded.</p>}
            {introductionError && <p className="form-error" role="alert">{introductionError}</p>}
          </div>
        </section>}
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

