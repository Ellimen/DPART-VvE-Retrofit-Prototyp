"use client";

import type { Assessment } from "../lib/assessment-model";
import { energyLabels, energyLabelState } from "../lib/energy-label";
import { fieldHelpQuestion, type AskFieldHelp } from "../lib/field-help";
import { energyTone } from "../lib/ratings";
import { Field } from "./assessment-field";

/** Both tabs edit the same recorded property; no second label is created. */
export function EnergyLabelField({ assessment, onChange, onReviewIndividual, onAsk }: {
  assessment: Assessment; onChange: (value: string) => void; onReviewIndividual: () => void; onAsk?: AskFieldHelp;
}) {
  const label = energyLabelState(assessment);
  return <div>
    <Field label="Energy label (optional)" onHelp={onAsk ? () => onAsk(fieldHelpQuestion("energy-label", "Current label: " + (label.display || "Unknown") + ".")) : undefined}>
      <select className={"rating-select rating-tone-" + energyTone(label.display)} value={label.multiple ? "multiple" : label.value} disabled={label.multiple} onChange={event => onChange(event.target.value)}>
        <option className="rating-tone-unknown" value="">Unknown</option>
        {label.multiple && <option value="multiple">Multiple labels recorded</option>}
        {!label.multiple && label.value && !energyLabels.some(value => value === label.value) && <option value={label.value} disabled>Recorded: {label.value}</option>}
        {energyLabels.map(value => <option className={"rating-tone-" + energyTone(value)} key={value} value={value}>{value}</option>)}
      </select>
    </Field>
    {label.multiple && <button className="quiet" type="button" onClick={onReviewIndividual}>Review individual labels</button>}
  </div>;
}
