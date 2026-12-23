"use client";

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
    <p id="welcome-description">Keep your building information together and prepare your renovation step by step. Choose whether to see suggested questions while you work.</p>
    <InformationPreferences value={value} onChange={onChange} prefix="welcome" />
    <p className="onboarding-settings-note">You can change this choice at any time in <strong>Settings</strong>. You can also restart the tour there.</p>
    <div className="onboarding-actions">
      <button type="button" className="secondary" onClick={() => onFinish(false)}>Get started without a tour</button>
      <button type="button" className="primary" onClick={() => onFinish(true)}>Take a short tour</button>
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
