"use client";

import type { ReactNode } from "react";
import type { RenovationScenario } from "../lib/feasibility-model";
import { Icon } from "./icons";

export function ScenarioWorkspace({ scenarios, selectedId, onSelect, describe, onAdd, addDisabled = false, children, empty }: {
  scenarios: RenovationScenario[]; selectedId: string; onSelect: (id: string) => void;
  describe: (scenario: RenovationScenario) => string; onAdd?: () => void; addDisabled?: boolean;
  children: (scenario: RenovationScenario, index: number) => ReactNode; empty?: ReactNode;
}) {
  const selected = scenarios.find(row => row.id === selectedId) ?? scenarios[0];
  return <div className="scenario-workspace">
    <nav className="scenario-sidebar" aria-label="Scenarios">
      <ul>{scenarios.map((row, index) => <li key={row.id}><button id={"scenario-choice-" + row.id} type="button" className="scenario-choice" aria-current={row.id === selected?.id ? "true" : undefined} aria-controls="scenario-panel" onClick={() => onSelect(row.id)}>
        <Icon name="layers" /><span><strong>{row.title || "New scenario " + (index + 1)}</strong><small>{describe(row)}</small></span>
      </button></li>)}</ul>
      {onAdd && <button id="scenario-add" className="secondary scenario-add" type="button" disabled={addDisabled} onClick={onAdd}>Add scenario</button>}
    </nav>
    {selected ? <section key={selected.id} id="scenario-panel" className="scenario-panel" role="region" aria-labelledby={"scenario-choice-" + selected.id} tabIndex={-1}>
      <h3>{selected.title || "New scenario " + (scenarios.indexOf(selected) + 1)}</h3>
      {children(selected, scenarios.indexOf(selected))}
    </section> : <div className="scenario-empty">{empty ?? <p>No scenarios defined yet.</p>}</div>}
  </div>;
}
