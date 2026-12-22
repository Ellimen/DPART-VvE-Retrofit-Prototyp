"use client";

import { useId, useState } from "react";
import { feasibilitySteps, nextWorkflowStep, phases, type StepId, type View } from "./prototype";
import { Icon } from "./icons";

const phaseSteps = phases.flatMap(phase => phase.steps);
const shortTitles = ["Review building", "Define scenarios", "Technical checks", "Compare costs", "Decision brief"];
const items = phaseSteps.flatMap(step => {
  const overview = {
    id: step.id, title: step.title,
    label: step.id === "D1" ? "Mandate to investigate" : step.title,
    href: step.id === "1.3" ? "#assessment" : step.id === "2.1" ? "#feasibility" : "#workflow?step=" + step.id,
  };
  return step.id === "2.1" ? [overview, ...feasibilitySteps.map((task, index) => ({
    id: task.id, title: task.title, label: shortTitles[index], href: "#" + task.view,
  }))] : [overview];
});

export function TaskTimeline({ view, assessmentComplete, completed }: { view: View; assessmentComplete: boolean; completed: StepId[] }) {
  const next = nextWorkflowStep(assessmentComplete, completed);
  const current = view === "workflow"
    ? next?.id === "2.1" ? feasibilitySteps.find(item => !completed.includes(item.id))?.id : next?.id
    : items.find(item => item.href === "#" + view)?.id;
  const index = items.findIndex(item => item.id === current);
  if (index < 0) return null;
  const done = (id: string) => id === "1.3" ? assessmentComplete : id === "2.1"
    ? assessmentComplete && completed.length === feasibilitySteps.length
    : phaseSteps.find(item => item.id === id)?.completed || completed.some(step => step === id);
  return <nav className="task-timeline" aria-label="Project timeline">
    <ol>{items.slice(Math.max(0, index - 1), index + 2).map(item => {
      const active = item.id === current;
      const link = !active || view === "workflow";
      const title = active ? (view === "workflow" ? "Next open step" : "Current task") : item === items[index - 1] ? "Previous" : "Next";
      const content = <>
        <span className="timeline-label">{title} {link && <span aria-hidden="true">{item === items[index - 1] ? "←" : "→"}</span>}</span>
        <span className="timeline-task"><strong>{item.id}</strong> {item.label}{done(item.id) && <span aria-label="Completed" className="timeline-check"><Icon name="check" /></span>}</span>
      </>;
      return <li key={item.id} aria-current={active ? "step" : undefined} title={item.title}>
        {link ? <a href={item.href}>{content}</a> : <div>{content}</div>}
      </li>;
    })}</ol>
  </nav>;
}

export function WorkflowHint({ note, hover, dismiss }: { note: { title: string; text: string }; hover: boolean; dismiss: () => void }) {
  const id = useId();
  const [pinned, setPinned] = useState(false);
  const open = pinned || hover;
  return <div className="workflow-hint" data-open={open}
    onKeyDown={event => { if (event.key === "Escape") { setPinned(false); dismiss(); } }}
    onBlur={() => setPinned(false)}>
    <button className="quiet" type="button" aria-expanded={open} aria-controls={id} onClick={() => { setPinned(!pinned); dismiss(); }}>
      <span aria-hidden="true">ⓘ</span> {note.title}
    </button>
    <p id={id}>{note.text}</p>
  </div>;
}
