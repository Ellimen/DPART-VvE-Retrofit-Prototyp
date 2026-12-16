"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { InformationPreferences, type InformationPreferencesValue } from "./information-preferences";
import type { View } from "./prototype";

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
    <p id="welcome-description">Keep your building information together and prepare your renovation step by step. Choose how you would like to work.</p>
    <InformationPreferences value={value} onChange={onChange} prefix="welcome" />
    <p className="onboarding-settings-note">You can change these choices at any time in <strong>Settings</strong>. You can also restart this introduction or the tour there.</p>
    <div className="onboarding-actions">
      <button type="button" className="secondary" onClick={() => onFinish(false)}>Get started without a tour</button>
      <button type="button" className="primary" onClick={() => onFinish(true)}>Take a short tour</button>
    </div>
    <p className="muted onboarding-storage-note">Your choices are saved in this browser.</p>
  </dialog>;
}

const tourSteps: { view: View; target: string; title: string; text: string }[] = [
  { view: "dashboard", target: "#dashboard .project-hero", title: "Your building at a glance", text: "The dashboard brings together your building information and progress. Next open step shows where to continue." },
  { view: "workflow", target: '#workflow [data-phase="2"]', title: "Follow the renovation process", text: "The workflow shows the renovation phases and owners' votes. Open 1.3 to record your building, then 2.1 to study renovation options. Completed steps have a green check mark." },
  { view: "assessment", target: "#assessment .view-heading", title: "Start with your building", text: "In 1.3, enter building details, components, maintenance and energy use. If you have a maintenance plan (MJOP), you can upload it and review the extracted information. Save your data before completing the step." },
  { view: "feasibility", target: "#feasibility .view-heading", title: "Compare renovation options", text: "Step 2.1 has five tasks: review the building, define scenarios, check technical feasibility, compare costs and energy benefits, and prepare the scenario decision. The overview shows your progress." },
  { view: "chat", target: "#chat .chat-conversation", title: "Ask Mr VvE for help", text: "Use the VvE chat to ask questions and attach documents. In each project step, Step guidance helps with the current task. If you enable suggestions, you can choose a suggested question or action." },
  { view: "dashboard", target: ".top .settings", title: "Make it work for you", text: "Open Settings to switch between Quick and Detailed view, turn AI suggestions on or off, or change the appearance. You can restart this introduction or tour here whenever you need it." },
];

export function WorkspaceTour({ view, onNavigate, onFinish }: {
  view: View; onNavigate: (view: View) => void; onFinish: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [highlight, setHighlight] = useState<CSSProperties | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const step = tourSteps[index];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => { onNavigate(step.view); }, [step, onNavigate]);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    if (view !== step.view) { setHighlight(null); return; }
    const target = document.querySelector<HTMLElement>(step.target);
    if (!target) { setHighlight(null); return; }
    target.scrollIntoView({ block: "start", behavior: "instant" });
    function measure() {
      const rect = target!.getBoundingClientRect();
      const top = Math.max(8, rect.top - 6), left = Math.max(8, rect.left - 6);
      setHighlight({ top, left, width: Math.max(0, Math.min(window.innerWidth - 8, rect.right + 6) - left), height: Math.max(0, Math.min(window.innerHeight - 8, rect.bottom + 6) - top) });
    }
    const frame = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [step, view]);

  return <dialog ref={dialog} className="workspace-tour" aria-labelledby="tour-title" aria-describedby="tour-description" onCancel={event => { event.preventDefault(); onFinish(); }}>
    <div className="tour-shade" aria-hidden="true" />
    {highlight && <div className="tour-highlight" style={highlight} aria-hidden="true" />}
    <section className="tour-card">
      <div className="tour-progress"><span>WORKSPACE TOUR · {index + 1} OF {tourSteps.length}</span><button type="button" className="quiet" onClick={onFinish}>Skip tour</button></div>
      <h2 id="tour-title" ref={title} tabIndex={-1}>{step.title}</h2>
      <p id="tour-description">{step.text}</p>
      <div className="onboarding-actions">
        <button type="button" className="secondary" disabled={index === 0} onClick={() => setIndex(current => current - 1)}>Back</button>
        <button type="button" className="primary" onClick={() => index === tourSteps.length - 1 ? onFinish() : setIndex(current => current + 1)}>{index === tourSteps.length - 1 ? "Finish tour" : "Next"}</button>
      </div>
    </section>
  </dialog>;
}
