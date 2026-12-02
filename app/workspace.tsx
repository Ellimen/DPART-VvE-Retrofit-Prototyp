"use client";

import { useEffect, useRef, useState } from "react";
import { VveChat } from "./chat";
import { Feasibility } from "./feasibility";
import {
  documents, initialProject, nextStep, phases, ui,
  type DocumentId, type ProjectState, type SourcePage, type View,
} from "./prototype";
import { Dialog, focusAfterRender, SourceButton, type OpenDocument } from "./project-ui";

const projectStorageKey = "renovatie-eindhoven-en-v1";
const navigation = [["dashboard", "Dashboard"], ["workflow", "Project workflow"], ["chat", "VvE chat"]] as const;
const settingsGroups = [
  {
    name: "detail",
    label: "Level of detail",
    options: [["compact", "Quick view"], ["detailed", "Detailed view"]],
    description: "You can open the details at any time. Both views show sources next to the information they support.",
  },
  {
    name: "delivery",
    label: "AI suggestions",
    options: [["auto", "Show automatically for the current step"], ["manual", "Show only when requested"]],
  },
  {
    name: "sort",
    label: "Order of comparison",
    options: [["open", "Show open items first"], ["standard", "Standard order"]],
  },
] as const;

function readView(): View {
  const view = window.location.hash.slice(1);
  if (view === "workflow" || view === "feasibility" || view === "chat") return view;
  return "dashboard";
}

function readProject(): ProjectState {
  try {
    return { ...initialProject, ...JSON.parse(localStorage.getItem(projectStorageKey) ?? "{}") };
  } catch {
    return initialProject;
  }
}

function Dashboard({
  hidden, state, showingAdvice, onReveal, onOpen,
}: {
  hidden: boolean;
  state: ProjectState;
  showingAdvice: boolean;
  onReveal: () => void;
  onOpen: OpenDocument;
}) {
  const advice = nextStep(state);
  const detailed = state.detail === "detailed";

  return (
    <section id="dashboard" className="view" aria-labelledby="dashboard-title" hidden={hidden}>
      <p className="eyebrow">VvE DEN HOF · EINDHOVEN</p>
      <h1 id="dashboard-title" tabIndex={-1}>Dashboard</h1>
      <div className="dashboard-project">
        <article className="project-hero">
          <div className="project-intro">
            <span className="status demo">Fictional demo</span>
            <h2>Solar panels for the shared roof</h2>
            <p>The board of a homeowners’ association (VvE) in Eindhoven is comparing two offers for solar panels on a building with 24 flats.</p>
            <a className="primary" href="#workflow">Open project workflow</a>
          </div>
          <div className="graphic" aria-hidden="true">
            <div className="sun" /><div className="panel" /><div className="roof" />
          </div>
        </article>
        <section className="card dashboard-next" aria-labelledby="dashboard-next-title">
          <p className="project-context">Solar project · VvE Den Hof</p>
          <div className="row">
            <h2 id="dashboard-next-title" tabIndex={-1}>Your next to-do</h2>
            <span className="status sim">Simulated AI</span>
          </div>
          <div aria-live="polite">
            <h3>{advice.title}</h3>
            {detailed && showingAdvice && (
              <>
                <p>{advice.text}</p>
                <p>{advice.details}</p>
                <div className="dashboard-sources">
                  {advice.refs.map(([id, page]) => <SourceButton key={id} id={id} page={page} onOpen={onOpen} />)}
                </div>
              </>
            )}
          </div>
          <div className="dashboard-actions">
            {detailed && !showingAdvice && (
              <button className="secondary" type="button" onClick={() => { onReveal(); focusAfterRender("dashboard-next-title"); }}>
                Show reason and sources
              </button>
            )}
            <a className="quiet" href="#feasibility">Open step 2.1</a>
          </div>
        </section>
      </div>
    </section>
  );
}

function Workflow({ hidden }: { hidden: boolean }) {
  const milestoneLabels: Record<string, string> = ui.headings;

  return (
    <section id="workflow" className="view" aria-labelledby="workflow-title" hidden={hidden}>
      <p className="eyebrow">VvE DEN HOF · SOLAR PROJECT</p>
      <h1 id="workflow-title" tabIndex={-1}>Project workflow</h1>
      <p className="subtitle">These four phases show the full process. You can work through step 2.1 in this demo.</p>
      <div className="phase-grid">
        {phases.map(([title, steps], index) => (
          <article key={title} className={index === 1 ? "phase active" : "phase"}>
            <div className="phase-head">
              <p>Phase {index + 1}</p>
              {index === 0 && <span className="status done phase-status">✓ {ui.done}</span>}
              <h2>{title}</h2>
            </div>
            <ol>
              {steps.map(([id, name]) => {
                if (id === "2.1") {
                  return (
                    <li key={id} className="current">
                      <a href="#feasibility"><span>{id}</span><span>{name}<small>{ui.stepCaption}</small></span></a>
                    </li>
                  );
                }
                const conditional = id === "C1";
                const milestone = id.startsWith("D") || conditional;
                const markerLabel = conditional ? ui.conditional : id === "D2" || id === "D4" ? ui.vote : ui.decision;
                return (
                  <li key={id} className={milestone ? "workflow-row milestone" : "workflow-row"}>
                    {milestone ? (
                      <span className={conditional ? "milestone-icon conditional" : "milestone-icon"} role="img" aria-label={markerLabel} title={markerLabel}>
                        {conditional ? "◇" : "🗳︎"}
                      </span>
                    ) : <span className="step-id">{id}</span>}
                    <div>
                      <span>{milestoneLabels[id] ?? name}</span>
                      {conditional && <small>{ui.conditional}</small>}
                      {index === 0 && <span className="row-completed"><span aria-hidden="true">✓</span> {ui.done}</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </article>
        ))}
      </div>
    </section>
  );
}

export function Workspace() {
  const [view, setView] = useState<View>("dashboard");
  const [state, setState] = useState(initialProject);
  const [loaded, setLoaded] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [source, setSource] = useState<{ id: DocumentId; page: SourcePage }>({ id: "energy", page: 2 });
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const documentDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setState(readProject());
    setLoaded(true);
    setView(readView());

    function navigate() {
      const current = readView();
      setView(current);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.getElementById(current + "-title")?.focus({ preventScroll: true }));
    }

    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(projectStorageKey, JSON.stringify(state));
    } catch {
      // The demo still works when browser storage is unavailable.
    }
  }, [loaded, state]);

  function update(changes: Partial<ProjectState>) {
    setState((current) => ({ ...current, ...changes }));
  }

  function changeProject(changes: Partial<ProjectState>) {
    setRevealed(false);
    update(changes);
  }

  const openDocument: OpenDocument = (id, page) => {
    setSource({ id, page });
    documentDialog.current?.showModal();
  };

  const showingAdvice = state.delivery === "auto" || revealed;
  const navigationView = view === "feasibility" ? "workflow" : view;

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
      <main className="shell">
        <Dashboard hidden={view !== "dashboard"} state={state} showingAdvice={showingAdvice} onReveal={() => setRevealed(true)} onOpen={openDocument} />
        <Workflow hidden={view !== "workflow"} />
        <Feasibility
          hidden={view !== "feasibility"} state={state} showingAdvice={showingAdvice}
          detailed={expanded ?? state.detail === "detailed"}
          onToggleDetail={() => setExpanded(!(expanded ?? state.detail === "detailed"))}
          onReveal={() => setRevealed(true)} onOpen={openDocument}
          onUpdate={update} onChangeProject={changeProject}
          onReset={() => {
            setExpanded(null);
            changeProject({ supplement: false, confirmed: false, quoteAdded: false, manualValues: {} });
          }}
        />
        <VveChat hidden={view !== "chat"} state={state} onOpen={openDocument} onImport={() => update({ quoteAdded: true })} />
      </main>
      <Dialog id="preferences" title="Settings" dialogRef={settingsDialog}>
        {settingsGroups.map((group) => (
          <fieldset key={group.name}>
            <legend>{group.label}</legend>
            {group.options.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name={group.name} value={value} checked={state[group.name] === value} onChange={() => {
                  if (group.name === "detail") setExpanded(null);
                  if (group.name === "delivery") setRevealed(false);
                  update({ [group.name]: value });
                }} /> {label}
              </label>
            ))}
            {"description" in group && <p className="muted">{group.description}</p>}
          </fieldset>
        ))}
        <p className="muted">Your settings are saved in this browser.</p>
      </Dialog>
      <Dialog id="document" title={documents[source.id].name} dialogRef={documentDialog}>
        <p className="eyebrow">Page {source.page}</p>
        <p className="doc-text">{documents[source.id].text}</p>
        <p className="muted">Fictional document extract</p>
      </Dialog>
    </>
  );
}
