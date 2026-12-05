"use client";

import { useState } from "react";
import { maintenancePlanLabel, type MjopAvailability } from "../lib/assessment-model";
import { useAssessment } from "./assessment-state";

export function MjopIntakeCard({ answer, loading, saving, error, onAnswer, onUpload, showUpload, onDismiss }: {
  answer: MjopAvailability | null; loading: boolean; saving: boolean; error: string;
  onAnswer: (answer: MjopAvailability) => void; onUpload: () => void; showUpload: boolean; onDismiss: () => void;
}) {
  if (loading) return null;
  if (answer !== null && !showUpload && !error) return null;
  return <section className="card mjop-intake" aria-label={maintenancePlanLabel}>
    {answer === null ? <>
      <h2>Do you have a {(maintenancePlanLabel[0].toLowerCase() + maintenancePlanLabel.slice(1))}?</h2>
      <p className="muted">It lists planned maintenance work and costs. If you have one, you can upload it to fill in building information.</p>
      <div className="assessment-buttons"><button type="button" className="secondary" disabled={saving} onClick={() => onAnswer("yes")}>Yes, I have one</button><button type="button" className="secondary" disabled={saving} onClick={() => onAnswer("no")}>No</button><button type="button" className="quiet" disabled={saving} onClick={() => onAnswer("later")}>Not now</button></div>
    </> : showUpload && <>
      <h2>Upload your {(maintenancePlanLabel[0].toLowerCase() + maintenancePlanLabel.slice(1))}</h2>
      <p className="muted">Review the extracted information before adding it. Uploading is optional.</p>
      <div className="assessment-buttons"><button type="button" className="primary" onClick={onUpload}>Upload MJOP</button><button type="button" className="quiet" onClick={onDismiss}>Continue without upload</button></div>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
export function MjopIntake() {
  const { mjopAvailability, mjopLoading, mjopSaving, mjopError, answerMjop } = useAssessment();
  const [showUpload, setShowUpload] = useState(false);
  return <MjopIntakeCard answer={mjopAvailability ?? null} loading={mjopLoading} saving={mjopSaving} error={mjopError}
    showUpload={showUpload} onDismiss={() => setShowUpload(false)}
    onAnswer={answer => { void answerMjop(answer).then(saved => { if (saved) setShowUpload(answer === "yes"); }); }}
    onUpload={() => {
      setShowUpload(false);
      const input = document.getElementById("building-pdf-file");
      const panel = input?.closest<HTMLDetailsElement>("details.mjop-import");
      if (panel) panel.open = true;
      input?.click();
    }} />;
}
