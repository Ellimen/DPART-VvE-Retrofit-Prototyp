"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { feasibilitySteps, nextWorkflowStep, phases, workflowNotes, type StepId, type View } from "./prototype";
import { Icon } from "./icons";

const phaseSteps = phases.flatMap(phase => phase.steps);
const shortTitles = ["Review building", "Define scenarios", "Technical checks", "Compare costs", "Decision brief"];
const items = phases.flatMap((phase, phaseIndex) => phase.steps.flatMap(step => {
  const overview = {
    id: step.id, title: step.title, phase: phaseIndex + 1,
    label: step.id === "D1" ? "Mandate to investigate" : step.title,
    href: step.id === "1.3" ? "#assessment" : "#workflow?step=" + step.id,
  };
  return step.id === "2.1" ? feasibilitySteps.map((task, index) => ({
    id: task.id, title: task.title, phase: phaseIndex + 1, label: shortTitles[index], href: "#" + task.view,
  })) : [overview];
}));

type TimelineProps = { view: View; assessmentComplete: boolean; completed: StepId[] };

export function TaskTimeline({ view, assessmentComplete, completed }: TimelineProps) {
  const next = nextWorkflowStep(assessmentComplete, completed);
  const current = view === "workflow"
    ? next?.id === "2.1" ? feasibilitySteps.find(item => !completed.includes(item.id))?.id : next?.id
    : view === "feasibility" ? (feasibilitySteps.find(item => !completed.includes(item.id)) ?? feasibilitySteps.at(-1))?.id
      : items.find(item => item.href === "#" + view)?.id;
  const index = items.findIndex(item => item.id === current);
  if (index < 0) return null;
  const done = (id: string) => id === "1.3" ? assessmentComplete : id === "2.1"
    ? assessmentComplete && feasibilitySteps.every(step => completed.includes(step.id))
    : phaseSteps.find(item => item.id === id)?.completed || completed.some(step => step === id);
  return <nav className="task-timeline" aria-label="Project timeline">
    <ol>{items.slice(Math.max(0, index - 1), index + 2).map(item => {
      const active = item.id === current;
      const slot = active ? "current" : item === items[index - 1] ? "previous" : "next";
      const link = !active || view === "workflow";
      const title = active ? (view === "workflow" ? "Next open step" : "Current task") : item === items[index - 1] ? "Previous" : "Next";
      const content = <>
        <span className="timeline-label">{title} {link && <span aria-hidden="true">{item === items[index - 1] ? "←" : "→"}</span>}{done(item.id) && <span role="img" aria-label="Completed" title="Completed" className="timeline-check"><Icon name="check" /></span>}</span>
        <span className="timeline-task"><strong>{item.id}</strong> {item.label}</span>
      </>;
      return <li key={item.id} data-phase={item.phase} data-task={item.id} aria-current={active ? "step" : undefined} data-slot={slot}>
        {link ? <a href={item.href} title={item.title}>{content}</a> : <div className="timeline-current" title={item.title}>{content}</div>}
        {workflowNotes[item.id] && <WorkflowHint note={workflowNotes[item.id]} phase={item.phase} />}
      </li>;
    })}</ol>
  </nav>;
}

export function TaskFooter({ view, assessmentComplete, completed, children, id }: TimelineProps & { children?: ReactNode; id?: string }) {
  const footer = useRef<HTMLElement>(null);

  // The actual height may change when actions wrap, a font loads or the viewport
  // is resized. Reserve exactly that space in the page and in scroll targets.
  useLayoutEffect(() => {
    const element = footer.current;
    if (!element) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--task-footer-height", Math.ceil(element.getBoundingClientRect().height) + "px");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { observer.disconnect(); root.style.removeProperty("--task-footer-height"); };
  }, []);

  const substep = view.startsWith("feasibility-");
  return <footer className="task-footer" id={id} ref={footer} tabIndex={-1} role="region" aria-label="Task navigation and actions">
    <div className="task-footer-inner">
      <nav className="task-footer-links" aria-label="Return to project workflow" aria-hidden={view === "workflow" || undefined}>
        {view !== "workflow" && <a className="secondary task-back" href="#workflow" data-slot="workflow" title="Back to project workflow"><Icon name="arrowLeft" />Project workflow</a>}
        {substep && <a className="secondary task-back" href="#workflow?step=2.1" data-slot="study" title="Back to the 2.1 tasks in Project workflow">2.1 tasks</a>}
      </nav>
      <div className="task-footer-timeline"><TaskTimeline view={view} assessmentComplete={assessmentComplete} completed={completed} /></div>
      <div className="task-footer-actions">{children}</div>
    </div>
  </footer>;
}

type Anchor = { top: number; bottom: number; right: number };
export function hintPosition(anchor: Anchor, size: { width: number; height: number }, viewport: { width: number; height: number }) {
  const margin = 12, gap = 6;
  const below = anchor.bottom + gap;
  const above = anchor.top - size.height - gap;
  return {
    left: Math.max(margin, Math.min(anchor.right - size.width, viewport.width - size.width - margin)),
    top: Math.max(margin, Math.min(below + size.height <= viewport.height - margin || above < margin ? below : above, viewport.height - size.height - margin)),
  };
}

export function WorkflowHint({ note, phase }: { note: { title: string; text: string }; phase: number }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinned = useRef(false);
  const [open, setOpen] = useState(false);

  function cancelClose() {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }
  function show() {
    cancelClose();
    // Pinning by click or touch must not leave an old hint open behind a new one.
    document.dispatchEvent(new CustomEvent("vve:workflow-info-open", { detail: id }));
    setOpen(true);
  }
  function dismiss() { cancelClose(); pinned.current = false; setOpen(false); }
  function leave() {
    cancelClose();
    if (!pinned.current && !button.current?.matches(":focus-visible")) closeTimer.current = setTimeout(dismiss, 180);
  }

  useEffect(() => cancelClose, []);
  useLayoutEffect(() => {
    if (!open || !button.current || !popup.current) return;
    const trigger = button.current, box = popup.current;
    const position = () => {
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) { dismiss(); return; }
      const { left, top } = hintPosition(rect, box.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: window.innerHeight });
      box.style.left = left + "px";
      box.style.top = top + "px";
      box.style.visibility = "visible";
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.contains(target) && !box.contains(target)) dismiss();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") dismiss(); };
    const anotherHint = (event: Event) => { if ((event as CustomEvent<string>).detail !== id) dismiss(); };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(box);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    document.addEventListener("vve:workflow-info-open", anotherHint);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("vve:workflow-info-open", anotherHint);
    };
  }, [open, id]);

  return <span className="workflow-hint">
    <button ref={button} className="workflow-info-button" type="button" aria-label={"More information: " + note.title}
      aria-expanded={open} aria-describedby={open ? id : id + "-description"} aria-controls={open ? id : undefined}
      onPointerEnter={event => { if (event.pointerType === "mouse" || event.pointerType === "pen") show(); }}
      onPointerLeave={leave}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) show(); }}
      onBlur={() => { if (!pinned.current) dismiss(); }}
      onClick={() => { if (pinned.current) dismiss(); else { pinned.current = true; show(); } }}>
      <span aria-hidden="true">i</span>
    </button>
    <span className="sr-only" id={id + "-description"}>{note.text}</span>
    {open && createPortal(<div className="workflow-info-popover" id={id} ref={popup} data-phase={phase} role="tooltip"
      onPointerEnter={cancelClose} onPointerLeave={leave}>
      <strong>{note.title}</strong><p>{note.text}</p>
    </div>, document.body)}
  </span>;
}
