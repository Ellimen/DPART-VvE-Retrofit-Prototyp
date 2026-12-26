import { MoreInformation } from "./more-information";
import { Icon, type IconName } from "./icons";
import { FlowArrow } from "./workflow-visuals";
import { feasibilitySteps, taskLabels, type StepId } from "./prototype";
import { feasibilityGuide, assessmentGuide } from "../lib/feasibility-guide";
import { feasibilityMissing, selectedScenarios, type FeasibilityData } from "../lib/feasibility-model";
import type { Assessment } from "../lib/assessment-model";

const icons: IconName[] = ["note", "layers", "tool", "wallet", "check"];
export function StepExplanation({ id }: { id: StepId | "1.3" }) {
  const guide = id === "1.3" ? assessmentGuide : feasibilityGuide[id];
  return <dl className="step-explanation"><div><dt><Icon name="note" />Purpose</dt><dd>{guide.purpose}</dd></div><div><dt><Icon name="target" />Goal</dt><dd>{guide.goal}</dd></div><div><dt><Icon name="check" />How to do it</dt><dd>{guide.approach}</dd></div><div><dt><Icon name="info" />Good to know</dt><dd>{guide.consideration}</dd></div></dl>;
}
export function FeasibilityOverview({ data, building, completed: savedCompleted, detailed, dirty, assessmentComplete }: { data: FeasibilityData; building: Assessment | null; completed: StepId[]; detailed: boolean; dirty: boolean; assessmentComplete: boolean }) {
  const completed = assessmentComplete ? savedCompleted : [];
  const preferred = selectedScenarios(data);
  const next = assessmentComplete ? feasibilitySteps.find(item => !completed.includes(item.id)) : undefined;
  const outputs = [
    `${building?.components.length ?? 0} components · ${building?.maintenance.length ?? 0} maintenance items`,
    `${data.scenarios.length} scenarios defined`,
    `${data.scenarios.filter(row => row.technicalStatus !== "Not checked" && row.technicalFinding).length} / ${data.scenarios.length} scenarios screened`,
    `${data.scenarios.filter(row => row.costLow !== null && row.costHigh !== null).length} / ${data.scenarios.length} investment ranges recorded`,
    preferred.length ? `Proposed: ${preferred.map(row => row.title).join(", ")}` : "No scenarios proposed yet",
  ];
  return <div className="feasibility-dashboard">
    <section className="card feasibility-progress"><div className="feasibility-progress-heading"><div><p className="eyebrow">YOUR FEASIBILITY STUDY</p><h2>{!assessmentComplete ? "Complete the building assessment first" : completed.length === 5 && !dirty ? "Ready for the scenario decision" : "Build your renovation comparison"}</h2><p className="muted">{building?.building.name || "Your building"}</p></div><a className="primary" href={"#" + (!assessmentComplete ? "assessment" : next?.view ?? "feasibility-5")}>{!assessmentComplete ? "Return to 1.3" : next ? "Continue with " + next.id : "Review decision brief"}<span aria-hidden="true"> →</span></a></div>
      <div className="feasibility-progress-count"><strong>{completed.length} of 5 steps completed</strong><span>{data.scenarios.length} scenarios</span></div><progress max={5} value={completed.length} aria-label="Feasibility study completion" />
      {dirty && <p role="status" className="muted">Unsaved feasibility edits are retained. Open a step to save or discard them.</p>}
    </section>
    <ol className="feasibility-stage-cards" aria-label="Feasibility study steps" tabIndex={0}>{feasibilitySteps.map((item, index) => {
      const done = completed.includes(item.id), current = next?.id === item.id, missing = feasibilityMissing(data, item.id, building ?? undefined);
      return <li className={"card feasibility-stage-card" + (done ? " is-complete" : current ? " is-current" : "")} key={item.id}>
        <div className="feasibility-stage-status"><span className="feasibility-stage-id">{item.id}</span><span className="status">{!assessmentComplete ? "Waiting for 1.3" : done ? <><Icon name="check" />Completed</> : current ? taskLabels.nextOpen : "Not started"}</span></div>
        <a className="feasibility-stage-link" aria-current={current ? "step" : undefined} href={"#" + item.view}><Icon name={icons[index]} /><h3>{item.title}</h3><span aria-hidden="true">→</span></a>
        <p className="feasibility-stage-output">{outputs[index]}</p>{current && <p className="muted feasibility-stage-next">{missing[0] || "Save your data and complete this step."}</p>}
        <MoreInformation title="Purpose and requirements" preload={detailed}><StepExplanation id={item.id} /></MoreInformation>
        {index < feasibilitySteps.length - 1 && <FlowArrow className="feasibility-step-connector" />}
      </li>;
    })}</ol>
  </div>;
}
