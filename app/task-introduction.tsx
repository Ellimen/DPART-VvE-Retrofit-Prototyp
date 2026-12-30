"use client";
import { useEffect, useId, useRef } from "react";
import { useProject } from "./project-context";
import { MoreInformation } from "./more-information";
import { StepExplanation } from "./feasibility-overview";
import { feasibilitySteps } from "./prototype";
import { introductionNeeded, rememberIntroduction, taskIntroductionSessionKey, taskIntroductionStorageKey, type IntroductionStep } from "../lib/task-introduction";

const seenWithoutStorage = new Set<string>();
export function TaskIntroduction({ step, blocked = false, detailed = false }: { step: IntroductionStep; blocked?: boolean; detailed?: boolean }) {
  const project = useProject(), heading = useId();
  const dialog = useRef<HTMLDialogElement>(null), previousFocus = useRef<HTMLElement | null>(null);
  const title = step === "1.3" ? "Assess the building" : feasibilitySteps.find(item => item.id === step)?.title;
  const persistentKey = project.key(taskIntroductionStorageKey), sessionKey = project.key(taskIntroductionSessionKey);
  useEffect(() => {
    if (blocked || !dialog.current) return;
    let remembered: string | null = null, legacySession: string | null = null;
    try { remembered = localStorage.getItem(persistentKey); } catch { /* Use session or in-memory history if browser storage is restricted. */ }
    try { legacySession = sessionStorage.getItem(sessionKey); } catch { /* A missing session store does not block the explanation. */ }
    const recordShown = () => {
      seenWithoutStorage.add(project.id + ":" + step);
      try { localStorage.setItem(persistentKey, rememberIntroduction(localStorage.getItem(persistentKey), step, legacySession)); } catch { /* The fallback still prevents repeats during this visit. */ }
      try { sessionStorage.setItem(sessionKey, rememberIntroduction(sessionStorage.getItem(sessionKey), step)); } catch { /* Closing remains possible without storage. */ }
    };
    if (!introductionNeeded(step, remembered, legacySession) || seenWithoutStorage.has(project.id + ":" + step)) { recordShown(); return; }
    const element = dialog.current;
    const frame = requestAnimationFrame(() => {
      if (!element.open) {
        previousFocus.current = document.activeElement as HTMLElement;
        element.showModal();
        recordShown();
      }
    });
    return () => { cancelAnimationFrame(frame); if (element.open) element.close(); };
  }, [step, blocked, project.id, persistentKey, sessionKey]);
  function dismiss() {
    dialog.current?.close();
    if (previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true });
  }
  return <>
    <MoreInformation title="Purpose and requirements of this step" preload={detailed}><StepExplanation id={step} /></MoreInformation>
    <dialog ref={dialog} className="task-introduction-dialog" aria-labelledby={heading} onCancel={event => { event.preventDefault(); dismiss(); }}>
      <p className="eyebrow">About this task · {step}</p><h2 id={heading}>{title}</h2>
      <StepExplanation id={step} />
      <p className="muted task-introduction-note">You can read this explanation again under “Purpose and requirements of this step”.</p>
      <div className="task-introduction-actions"><button type="button" className="primary" autoFocus onClick={dismiss}>Understood</button></div>
    </dialog>
  </>;
}
