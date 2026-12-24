import { Icon } from "./icons";
export function TaskHeading({ assessment = false, id, title, titleId }: { assessment?: boolean; id: string; title: string; titleId: string }) {
  return <div className="view-heading"><nav className="task-breadcrumb" aria-label="Task location">
    <a className="phase-context" href="#workflow"><Icon name="arrowLeft" />{assessment ? "Phase 1 Onboarding" : "Phase 2 In-depth"}</a>
    {!assessment && <><span aria-hidden="true">›</span><a href="#workflow?step=2.1">2.1 Study feasibility</a></>}
    <span aria-hidden="true">›</span><h1 id={titleId} tabIndex={-1}>{id} {title}</h1>
  </nav></div>;
}
