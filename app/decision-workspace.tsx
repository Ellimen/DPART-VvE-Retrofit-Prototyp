"use client";

import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export const decisionSections = [
  { id: "choice", label: "Choice and reason", icon: "check" },
  { id: "remarks", label: "Benefits and remarks", icon: "note" },
  { id: "comparison", label: "Scenario comparison", icon: "layers" },
  { id: "brief", label: "Decision brief", icon: "arrowDown" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
export type DecisionSection = typeof decisionSections[number]["id"];

export function DecisionWorkspace({ value, onChange, panels }: {
  value: DecisionSection; onChange: (section: DecisionSection) => void;
  panels: Record<DecisionSection, ReactNode>;
}) {
  return <div className="decision-workspace scenario-workspace">
    <nav className="scenario-sidebar" aria-label="Scenario decision sections">
      <ul>{decisionSections.map(section => <li key={section.id}>
        <button id={"decision-section-" + section.id} type="button" className="scenario-choice" aria-current={value === section.id ? "true" : undefined} aria-controls={"decision-panel-" + section.id} onClick={() => onChange(section.id)}>
          <Icon name={section.icon} /><span><strong>{section.label}</strong></span>
        </button>
      </li>)}</ul>
    </nav>
    {decisionSections.map(section => <section key={section.id} id={"decision-panel-" + section.id} className="scenario-panel" role="region" aria-labelledby={"decision-section-" + section.id} hidden={value !== section.id}>
      <h2>{section.label}</h2>
      {panels[section.id]}
    </section>)}
  </div>;
}
