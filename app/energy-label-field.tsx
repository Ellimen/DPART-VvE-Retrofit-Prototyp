"use client";

import type { Assessment } from "../lib/assessment-model";
import { energyLabels, energyLabelState } from "../lib/energy-label";

/** Both tabs edit the same recorded property; no second label is created. */
export function EnergyLabelField({ assessment, onChange, onReviewIndividual }: {
  assessment: Assessment; onChange: (value: string) => void; onReviewIndividual: () => void;
}) {
  const label = energyLabelState(assessment);
  return <div>
    <label className="assessment-field" data-field="Energy label (optional)"><span>Energy label (optional)</span>
      <select value={label.multiple ? "multiple" : label.value} disabled={label.multiple} onChange={event => onChange(event.target.value)}>
        <option value="">Unknown</option>
        {label.multiple && <option value="multiple">Multiple labels recorded</option>}
        {!label.multiple && label.value && !energyLabels.some(value => value === label.value) && <option value={label.value} disabled>Recorded: {label.value}</option>}
        {energyLabels.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>
    {label.multiple && <button className="quiet" type="button" onClick={onReviewIndividual}>Review individual labels</button>}
  </div>;
}
