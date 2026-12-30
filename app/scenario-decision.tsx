"use client";

import { useId } from "react";
import { scenarioSelectionIds, scenarioSelectionPatch, type FeasibilityData } from "../lib/feasibility-model";

export function ScenarioDecisionChoice({ data, onChange }: { data: FeasibilityData; onChange: (patch: Partial<FeasibilityData>) => void }) {
  const description = useId();
  const ids = scenarioSelectionIds(data);
  return <div className="field-wide" data-field="Scenarios to develop further">
    <fieldset className="scenario-decision-choice" aria-describedby={description}>
      <legend>Scenarios to develop further</legend>
      <p id={description}>Select one or more options to propose to the owners. Selecting several options does not combine their measures or add their budgets together.</p>
      <div className="scenario-decision-options">{data.scenarios.map(row => {
        const checked = ids.includes(row.id), excluded = row.technicalStatus === "Not feasible";
        return <label key={row.id} className="scenario-decision-option" data-selected={checked || undefined}>
          <input type="checkbox" checked={checked} disabled={excluded && !checked} onChange={event => onChange(scenarioSelectionPatch(event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id)))} />
          <span><strong>{row.title || "Unnamed scenario"}</strong>{excluded && <small>Not feasible. Review its technical status before proposing it.</small>}</span>
        </label>;
      })}</div>
      {!data.scenarios.length && <p>Define scenarios in 2.1.2 first.</p>}
    </fieldset>
  </div>;
}
