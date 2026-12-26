"use client";

import { maintenancePlanLabel, type MjopAvailability } from "../lib/assessment-model";

export function MjopIntakeCard({ answer, loading, saving, error, onAnswer, onUpload, showUpload, onDismiss, embedded = false }: {
  answer: MjopAvailability | null; loading: boolean; saving: boolean; error: string;
  onAnswer: (answer: MjopAvailability) => void; onUpload: () => void; showUpload: boolean; onDismiss: () => void; embedded?: boolean;
}) {
  if (loading) return null;
  if (answer !== null && !showUpload && !error) return null;
  const content = <>
    {answer === null ? <>
      {!embedded && <h2>Do you have a {(maintenancePlanLabel[0].toLowerCase() + maintenancePlanLabel.slice(1))}?</h2>}
      <p className="muted">It lists planned maintenance work and costs. If you have one, you can upload it to fill in building information.</p>
      <div className="assessment-buttons"><button type="button" className="secondary" disabled={saving} onClick={() => onAnswer("yes")}>Yes, I have one</button><button type="button" className="secondary" disabled={saving} onClick={() => onAnswer("no")}>No</button><button type="button" className="quiet" disabled={saving} onClick={() => onAnswer("later")}>Not now</button></div>
    </> : showUpload && <>
      {!embedded && <h2>Upload your {(maintenancePlanLabel[0].toLowerCase() + maintenancePlanLabel.slice(1))}</h2>}
      <p className="muted">Review the extracted information before adding it. Uploading is optional.</p>
      <div className="assessment-buttons"><button type="button" className="primary" disabled={saving} onClick={onUpload}>Upload MJOP</button><button type="button" className="quiet" disabled={saving} onClick={onDismiss}>Continue without upload</button></div>
    </>}
    {error && <p role="alert">{error}</p>}
  </>;
  return embedded ? <div className="mjop-intake-inline">{content}</div> : <section className="card mjop-intake" aria-label={maintenancePlanLabel}>{content}</section>;
}
