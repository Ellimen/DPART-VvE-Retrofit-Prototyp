import { useRef, useState } from "react";
import {
  feasibilitySteps,
  type FeasibilityStep, type FeasibilityView, type ProjectState, type StepId,
} from "./prototype";
import { Dialog } from "./project-ui";
import {
  baselineDocuments, costRange, guidance, preferredScenario, project, scenarioProposal, scenarios,
} from "./story";

function BuildingReview() {
  const [document, setDocument] = useState<(typeof baselineDocuments)[number]>(baselineDocuments[0]);
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <p>The board starts with three records for {project.name}, a building with {project.homes} homes in {project.city}.</p>
      <dl className="evidence-list">
        {baselineDocuments.map((item) => (
          <div key={item.id}>
            <dt>{item.title}</dt>
            <dd>{item.summary}</dd>
            <dd><button className="source" type="button" onClick={() => {
              setDocument(item);
              dialog.current?.showModal();
            }}>Read sample extract<span className="sr-only"> from {item.title}</span></button></dd>
          </div>
        ))}
      </dl>
      <p className="example-output"><strong>Board note.</strong> The planned roof work creates an opportunity to add insulation. The board will also consider wall insulation and glazing.</p>
      <Dialog id="building-record" title={document.title} dialogRef={dialog}>
        <p>{document.text}</p>
        <p className="muted">Fictional document extract</p>
      </Dialog>
    </>
  );
}

function ScenarioDefinition() {
  return (
    <>
      <p>The board keeps the planned roof replacement as the maintenance baseline. It defines three packages for the energy improvements.</p>
      <div className="scenario-grid">
        {scenarios.map((scenario) => (
          <article className="scenario" key={scenario.id}>
            <p className="eyebrow">Scenario {scenario.id}</p>
            <h3>{scenario.title}</h3>
            <p>{scenario.measures}</p>
            <p className="muted">{scenario.reason}</p>
          </article>
        ))}
      </div>
      <p className="example-output"><strong>Board note.</strong> Compare the packages as a whole, since measures can affect how much energy the other measures save.</p>
    </>
  );
}

function TechnicalChecks() {
  return (
    <>
      <p>The board uses the 1.3 assessment to record what appears feasible and what still needs expert input.</p>
      <dl className="evidence-list">
        {scenarios.map((scenario) => (
          <div key={scenario.id}>
            <dt>{scenario.id} · {scenario.title}</dt>
            <dd>{scenario.evidence}</dd>
            <dd><strong>Open check.</strong> {scenario.checks}</dd>
          </div>
        ))}
      </dl>
      <p className="example-output"><strong>Handoff to C2.</strong> Flag possible specialist assessments now. After D2, complete any assessments required for the selected scenario and update its scope and cost estimate.</p>
    </>
  );
}

function CostAndEnergy() {
  return (
    <>
      <p>The advisor uses the same space-heating baseline of {project.heatingBaselineMwh} MWh/year for each package. Estimated investments are additional to the {project.plannedRoofMaintenance} already planned for roof replacement.</p>
      <div className="table-wrap" role="region" aria-label="Estimated costs and energy benefits" tabIndex={0}>
        <table className="scenario-estimates">
          <thead>
            <tr>
              <th scope="col">Scenario</th>
              <th scope="col">Extra investment</th>
              <th scope="col">Estimated heating savings</th>
            </tr>
          </thead>
          <tbody>
            {scenarios.map((scenario) => (
              <tr key={scenario.id}>
                <th scope="row">{scenario.id} · {scenario.title}</th>
                <td>{costRange(scenario)}</td>
                <td>{scenario.lowSavings}–{scenario.highSavings} MWh/year</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted calculation-note">Source · Fictional advisor’s screening estimate and indicative contractor prices. Confirm the scope, technical assumptions and costs before preparing the final budget.</p>
    </>
  );
}

function DecisionBrief() {
  return (
    <>
      <div className="brief-question">
        <p className="eyebrow">D2 · Vote on a scenario</p>
        <h3>Which package should the VvE work out in more detail?</h3>
      </div>
      <dl className="evidence-list">
        {scenarios.map((scenario) => (
          <div key={scenario.id}>
            <dt>{scenario.id} · {scenario.title}</dt>
            <dd>{scenario.tradeoff}</dd>
            <dd>{costRange(scenario)} extra · {scenario.lowSavings}–{scenario.highSavings} MWh/year estimated heating savings</dd>
          </div>
        ))}
      </dl>
      <p><strong>Draft board proposal.</strong> {scenarioProposal}</p>
      <p><strong>Open before the plan is finalised.</strong> {scenarios[0].checks} {preferredScenario.checks} Update the scope and estimates using the C2 findings.</p>
      <p className="example-output"><strong>Decision scope.</strong> D2 selects an option to study further. D4 is where owners approve the renovation work and project expenditure.</p>
    </>
  );
}

const stepContent: Record<StepId, () => React.JSX.Element> = {
  "2.1.1": BuildingReview,
  "2.1.2": ScenarioDefinition,
  "2.1.3": TechnicalChecks,
  "2.1.4": CostAndEnergy,
  "2.1.5": DecisionBrief,
};

const exampleTitles: Record<StepId, string> = {
  "2.1.1": "What the board already knows",
  "2.1.2": "Three renovation scenarios",
  "2.1.3": "Checks for each scenario",
  "2.1.4": "Rough costs and annual savings",
  "2.1.5": "Draft decision brief for the owners’ meeting",
};

function StepNavigation({
  current, completed,
}: {
  current?: FeasibilityStep;
  completed: StepId[];
}) {
  return (
    <nav className="card feasibility-nav" aria-label="Feasibility steps">
      <div className="row">
        <h2>Study feasibility</h2>
        <span className="status">{completed.length} / {feasibilitySteps.length} done</span>
      </div>
      <ol>
        {feasibilitySteps.map((step) => (
          <li key={step.id}>
            <a href={"#" + step.view} aria-current={current?.id === step.id ? "page" : undefined}>
              <span className="step-id">{step.id}</span>
              <span>{step.title}</span>
              {completed.includes(step.id) && <span className="completion-tick" aria-label="Completed">✓</span>}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Feasibility({
  view, state, onToggle, onReset,
}: {
  view: "feasibility" | FeasibilityView;
  state: ProjectState;
  onToggle: (id: StepId) => void;
  onReset: () => void;
}) {
  const step = feasibilitySteps.find((item) => item.view === view);
  const position = step ? feasibilitySteps.indexOf(step) : -1;
  const previous = feasibilitySteps[position - 1];
  const next = feasibilitySteps[position + 1];
  const Content = step && stepContent[step.id];
  const done = step && state.completed.includes(step.id);
  const [showHint, setShowHint] = useState(false);

  return (
    <section id={view} className="view" aria-labelledby={view + "-title"}>
      <div className="breadcrumb">
        <a href="#workflow">Project workflow</a><span aria-hidden="true">/</span>
        {step ? <a href="#feasibility">2.1 Study feasibility</a> : <span>Phase 2 · In-depth</span>}
      </div>
      <div className="view-heading">
        <div>
          <p className="eyebrow">{step?.id ?? "2.1 · PHASE 2"}</p>
          <h1 id={view + "-title"} tabIndex={-1}>{step?.title ?? "Study feasibility"}</h1>
          <p className="subtitle">{step?.description ?? "Compare renovation scenarios and prepare the decision on which option to study in more detail."}</p>
        </div>
        <span className="status demo">Fictional example</span>
      </div>
      <div className="feasibility-grid">
        <div className="feasibility-main">
          {step && Content ? (
            <>
              <section className="card example-card" aria-labelledby="example-title">
                <p className="eyebrow">{project.name} · {project.city}</p>
                <h2 id="example-title">{exampleTitles[step.id]}</h2>
                <Content />
              </section>
              <section className="card attention" aria-labelledby="guidance-title">
                <div className="row"><h2 id="guidance-title">What to do in this step</h2><span className="status sim">Simulated AI</span></div>
                {state.delivery === "auto" || showHint ? <p>{guidance[step.id]}</p> : (
                  <button className="secondary" type="button" onClick={() => setShowHint(true)}>Show suggestion</button>
                )}
                {state.detail === "detailed" && (
                  <p className="muted">Record the evidence you used and any items to pass to the next step.</p>
                )}
              </section>
              <div className="feasibility-actions">
                <button className={done ? "secondary" : "primary"} type="button" onClick={() => onToggle(step.id)}>
                  {done ? "Mark as not completed" : "Mark as complete"}
                </button>
                <nav aria-label="Previous and next feasibility steps">
                  {previous && <a className="quiet" href={"#" + previous.view}>← {previous.id}</a>}
                  {next ? <a className="secondary" href={"#" + next.view}>Next · {next.id} →</a> : (
                    <a className="secondary" href="#workflow">Back to project workflow</a>
                  )}
                </nav>
              </div>
            </>
          ) : (
            <section className="card example-card" aria-labelledby="case-title">
              <p className="eyebrow">{project.name} · {project.city}</p>
              <h2 id="case-title">Insulating a shared apartment building</h2>
              <p>The board of a VvE with {project.homes} homes is planning to replace the roof covering. It wants to see whether adding roof insulation, wall insulation or insulating glazing would make sense.</p>
              <p>Work through the five steps to follow the board from its building records to a draft decision brief for D2.</p>
              <a className="primary" href="#feasibility-1">Open 2.1.1</a>
            </section>
          )}
        </div>
        <div className="feasibility-side">
          <StepNavigation current={step} completed={state.completed} />
          {state.completed.length > 0 && <button className="quiet" type="button" onClick={onReset}>Reset step progress</button>}
        </div>
      </div>
    </section>
  );
}
