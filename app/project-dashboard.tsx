"use client";

import { useAssessment } from "./assessment-state";
import { useFeasibility } from "./feasibility-state";
import { nextWorkspaceStep, type ProjectState } from "./prototype";
import { assessmentTaskStatus, noOpenTasks } from "../lib/task-context";
import { assessmentReadiness } from "../lib/assessment-readiness";
import { feasibilityTaskStatus } from "../lib/feasibility-model";
import { EnergyLabelBadge } from "./rating-badges";
import { energyLabelState } from "../lib/energy-label";
import { DemoReset } from "./demo-reset";
import { Icon } from "./icons";

export function Dashboard({ state }: { state: ProjectState }) {
  const { record, loading, assessmentComplete, dirty } = useAssessment();
  const study = useFeasibility();
  const next = nextWorkspaceStep(assessmentComplete, state.completed);
  const building = record?.building;
  const detailed = state.detail === "detailed";
  const task = record && next ? next.id === "1.3"
    ? assessmentTaskStatus(assessmentReadiness(record), Boolean(dirty), assessmentComplete)
    : study?.draft ? feasibilityTaskStatus(study.draft, next.id, record, { completed: state.completed, dirty: study.dirty, buildingDirty: dirty, assessmentComplete }) : next.description : "";
  const missingCheck = record ? assessmentReadiness(record).find(check => !check.done) : undefined;
  const nextTask = task === noOpenTasks ? "Review your saved information and complete this step."
    : task?.replace(/Choose Complete ([\d.]+) above to finish this step\./, "Open $1 and mark it as complete.")
      || (next?.id === "1.3" && missingCheck ? `Add ${missingCheck.missing.join(", ")} in ${missingCheck.target.section}, then save your building data.` : next?.description);

  return <section id="dashboard" className="view" aria-labelledby="dashboard-title">
    <p className="eyebrow">Your renovation workspace</p>
    <h1 id="dashboard-title" tabIndex={-1}>Dashboard</h1>
    <div className="renovation-project">
      <div className="project-identity"><span className="project-symbol"><Icon name="building" /></span><div><p className="eyebrow">Renovation project</p><h2>{building?.name || "Your renovation project"}</h2><p className="muted">{[building?.address, building?.city].filter(Boolean).join(", ") || "Add your building details to get started."}</p></div>{building?.isExample && <span className="status demo">Example data</span>}</div>
      <section className="dashboard-next" aria-labelledby="dashboard-next-title">
        <p className="eyebrow" id="dashboard-next-title">Your next task</p>
        {loading || !record ? <p role="status">Loading your next step.</p> : next ? <>
          <h3>{next.id} · {next.title}</h3><p className="next-task-text">{nextTask}</p>
          {detailed && <p className="muted">{next.description}</p>}
          <a className="primary" href={"#" + next.view}>Continue this task <Icon name="arrowRight" /></a>
        </> : <>
          <h3>Prepare the owners’ scenario vote</h3><p>The feasibility study is complete. Review the decision brief and the next decision in your project workflow.</p><a className="primary" href="#workflow">Open project workflow <Icon name="arrowRight" /></a>
        </>}
      </section>
      <details className="project-background" open={detailed} key={state.detail}>
        <summary><Icon name="layers" /><span>Building details and project context</span><Icon name="chevron" /></summary>
        <dl className="project-facts"><div><dt>Homes</dt><dd>{building?.homes ?? "Unknown"}</dd></div><div><dt>Building record</dt><dd>{record ? record.components.length + " components" : "Loading…"}</dd></div><div><dt>Recorded energy label</dt><dd>{record && <EnergyLabelBadge value={energyLabelState(record).display} />}</dd></div></dl>
        <p>{building?.summary || "No building condition summary recorded yet."}</p>
      </details>
    </div>
    <div className="dashboard-links"><a className="card" href="#workflow"><Icon name="layers" /><span><strong>Project workflow</strong><small>All four phases and the next decisions</small></span><Icon name="arrowRight" /></a><a className="card" href="#chat"><Icon name="chat" /><span><strong>Ask Mr VvE</strong><small>Questions about your building and renovation</small></span><Icon name="arrowRight" /></a></div>
    <DemoReset />
  </section>;
}
