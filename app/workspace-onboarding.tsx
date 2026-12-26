"use client";

import { Icon } from "./icons";
import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { InformationPreferences, type InformationPreferencesValue } from "./information-preferences";
import type { View } from "./prototype";
import { workspaceTourSteps, type WorkspaceTourStep } from "../lib/workspace-tour";

export function WorkspaceWelcome({ value, onChange, onFinish }: {
  value: InformationPreferencesValue;
  onChange: (patch: Partial<InformationPreferencesValue>) => void;
  onFinish: (tour: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="workspace-welcome" aria-labelledby="welcome-title" aria-describedby="welcome-description" onCancel={event => { event.preventDefault(); onFinish(false); }}>
    <p className="eyebrow">LET'S GET STARTED</p>
    <h2 id="welcome-title" tabIndex={-1} autoFocus>Welcome to your VvE workspace</h2>
    <p id="welcome-description">Use the timeline and Current to-do to work through the renovation process.</p>
    <ol className="welcome-guide" aria-label="How to work in this workspace">
      <li><Icon name="layers" /><div><strong>Use the project timeline</strong><p>Open <b>Project workflow</b> to find the next open task. The bottom timeline inside a task shows the previous, current and next task.</p></div></li>
      <li><Icon name="target" /><div><strong>Follow the Current to-do</strong><p>At the top of each task, <b>Current to-do</b> explains what to do next. Use Mr VvE if you need help or want to upload a document. Review any AI suggestions before accepting them.</p></div></li>
      <li><Icon name="check" /><div><strong>Review, save and complete</strong><p>Check any pre-filled information. Save only if you change something, then choose <b>Complete</b> to finish the task. Saving alone does not complete it.</p></div></li>
    </ol>
    <p className="welcome-prepared-note">If the building record (1.3) is already prepared and completed, continue with the next open task. You do not need to fill it in again.</p>
    <details className="welcome-options"><summary>AI assistance options (optional)</summary><InformationPreferences value={value} onChange={onChange} prefix="welcome" /></details>
    <p className="onboarding-settings-note">You can revisit this introduction, restart the tour or change AI suggestions at any time in <strong>Settings</strong>.</p>
    <div className="onboarding-actions">
      <button type="button" className="secondary" onClick={() => onFinish(true)}>Take an optional tour</button>
      <button type="button" className="primary" onClick={() => onFinish(false)}>Understood — get started</button>
    </div>
    <p className="muted onboarding-storage-note">Your preference is saved in this browser.</p>
  </dialog>;
}

export function WorkspaceTour({ view, onNavigate, onFinish }: {
  view: View; onNavigate: (view: View, workflowStep?: string) => void; onFinish: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [highlight, setHighlight] = useState<CSSProperties | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const step = workspaceTourSteps[index];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => { onNavigate(step.view, step.workflowStep); }, [step, onNavigate]);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    if (view !== step.view) { setHighlight(null); return; }
    let target: HTMLElement | null = null;
    function measure() {
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const top = Math.max(8, rect.top - 6), left = Math.max(8, rect.left - 6);
      setHighlight({ top, left, width: Math.max(0, Math.min(window.innerWidth - 8, rect.right + 6) - left), height: Math.max(0, Math.min(window.innerHeight - 8, rect.bottom + 6) - top) });
    }
    const observer = new ResizeObserver(measure);
    function findTarget() {
      const next = document.querySelector<HTMLElement>(step.target) ?? (step.fallbackTarget ? document.querySelector<HTMLElement>(step.fallbackTarget) : null);
      if (next === target) return;
      observer.disconnect();
      target = next;
      if (!target) { setHighlight(null); return; }
      target.scrollIntoView({ block: "start", behavior: "instant" });
      observer.observe(target);
      measure();
    }
    const frame = requestAnimationFrame(findTarget);
    const content = new MutationObserver(findTarget);
    content.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { cancelAnimationFrame(frame); content.disconnect(); observer.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [step, view]);

  return <dialog ref={dialog} className="workspace-tour" aria-labelledby="tour-title" aria-describedby="tour-description" onCancel={event => { event.preventDefault(); onFinish(); }}>
    <div className="tour-shade" aria-hidden="true" />
    {highlight && <div className="tour-highlight" style={highlight} aria-hidden="true" />}
    <WorkspaceTourCard step={step} index={index} titleRef={title} onBack={() => setIndex(current => current - 1)} onNext={() => index === workspaceTourSteps.length - 1 ? onFinish() : setIndex(current => current + 1)} onFinish={onFinish} />
  </dialog>;
}

export function WorkspaceTourCard({ step, index, titleRef, onBack, onNext, onFinish }: {
  step: WorkspaceTourStep; index: number; titleRef?: Ref<HTMLHeadingElement>;
  onBack: () => void; onNext: () => void; onFinish: () => void;
}) {
  return <section className="tour-card">
    <div className="tour-progress"><span>WORKSPACE TOUR · {index + 1} OF {workspaceTourSteps.length}</span><button type="button" className="quiet" onClick={onFinish}>Skip tour</button></div>
    <h2 id="tour-title" ref={titleRef} tabIndex={-1}>{step.title}</h2>
    <p id="tour-description">{step.text}</p>
    {step.showMenuOverview && <dl className="tour-menu-overview">
      <div><dt>Dashboard</dt><dd>Your projects and their next open steps.</dd></div>
      <div><dt>Project workflow</dt><dd>The renovation process, building record and feasibility tasks.</dd></div>
      <div><dt>VvE chat</dt><dd>Your full conversation with Mr VvE.</dd></div>
    </dl>}
    <div className="onboarding-actions">
      <button type="button" className="secondary" disabled={index === 0} onClick={onBack}>Back</button>
      <button type="button" className="primary" onClick={onNext}>{index === workspaceTourSteps.length - 1 ? "Finish tour" : step.nextLabel ?? "Next"}</button>
    </div>
  </section>;
}
