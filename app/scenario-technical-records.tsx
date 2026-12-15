"use client";
import type { Component } from "../lib/assessment-model";
import type { RenovationScenario } from "../lib/feasibility-model";
import type { AskFieldHelp } from "../lib/field-help";
import { groupedTechnicalRecords, technicalRecordsQuestion } from "../lib/scenario-technical-records";
import { FieldHelp } from "./assessment-field";
import { Icon, buildingGroupIcons } from "./icons";

export function ScenarioTechnicalRecords({ scenario, components, onAsk, detailed = false }: { scenario: Pick<RenovationScenario, "title" | "measures" | "componentIds">; components: Component[]; onAsk?: AskFieldHelp; detailed?: boolean }) {
  const records = groupedTechnicalRecords(scenario.componentIds, components);
  return <section className="field-wide scenario-technical-records" aria-label="Component technical records">
    <div className="technical-records-heading"><h3>Component technical records</h3>{onAsk && <FieldHelp label="component technical records" controls="step-chat" onClick={() => onAsk(technicalRecordsQuestion(scenario))} />}<span className="count-badge">{records.count}</span></div>
    {!scenario.componentIds.length && <p className="muted">No components linked to this scenario.</p>}
    {!!records.missing.length && <p className="muted">{records.missing.length} linked {records.missing.length === 1 ? "component is" : "components are"} no longer in the saved building record. <a href="#feasibility-2">Review the component selection.</a></p>}
    {records.groups.map(group => <details className="technical-record-group" key={group.id}>
      <summary><Icon name={buildingGroupIcons[group.id]} /><span>{group.label}</span><span className="count-badge">{group.components.length}</span><Icon name="chevron" /></summary>
      <ul className="technical-record-list">{group.components.map(component => {
        const count = [component.insulation, component.notes].filter(text => text.trim()).length;
        if (!count && !detailed) return <li key={component.id}><div className="technical-component-record technical-component-empty"><strong>{component.name || "Unnamed component"}</strong>{component.location && <small>{component.location}</small>}</div>{onAsk && <FieldHelp label={"technical records for " + (component.name || "this component")} controls="step-chat" onClick={() => onAsk(technicalRecordsQuestion(scenario, component))} />}</li>;
        return <li key={component.id}><details className="technical-component-record">
          <summary><span><strong>{component.name || "Unnamed component"}</strong>{component.location && <small>{component.location}</small>}<small>{count ? count + " recorded " + (count === 1 ? "detail" : "details") : "No technical details recorded"}</small></span><Icon name="chevron" /></summary>
          <div className="technical-record-body">{count ? <dl>{component.insulation.trim() && <div><dt>Insulation or installation details</dt><dd>{component.insulation}</dd></div>}{component.notes.trim() && <div><dt>Recorded notes</dt><dd>{component.notes}</dd></div>}</dl> : <p className="muted">No technical information has been recorded for this component.</p>}</div>
        </details>{onAsk && <FieldHelp label={"technical records for " + (component.name || "this component")} controls="step-chat" onClick={() => onAsk(technicalRecordsQuestion(scenario, component))} />}</li>;
      })}</ul>
    </details>)}
  </section>;
}
