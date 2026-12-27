"use client";
import type { Component, Maintenance, BuildingNote, ExtraProperty } from "../lib/assessment-model";
import type { RenovationScenario } from "../lib/feasibility-model";
import { groupedTechnicalRecords } from "../lib/scenario-technical-records";
import { Icon, buildingGroupIcons } from "./icons";
import { ConditionBadge } from "./rating-badges";
import { MoreInformation } from "./more-information";
import { WorkflowHint } from "./task-timeline";

const recordsHelp = {
  title: "Component technical records",
  text: "These are the saved building components from the summary reviewed in 2.1.1, linked to this scenario in 2.1.2. Open a component below to read its recorded condition, installation details, maintenance and other saved information. You can also read the building summary again in 2.1.1. These records support your technical assessment; they do not confirm feasibility.",
};
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

type Props = {
  scenario: Pick<RenovationScenario, "title" | "measures" | "componentIds">;
  components: Component[];
  maintenance?: Maintenance[];
  notes?: BuildingNote[];
  properties?: ExtraProperty[];
  detailed?: boolean;
};

export function ScenarioTechnicalRecords({ scenario, components, maintenance = [], notes = [], properties = [], detailed = false }: Props) {
  const records = groupedTechnicalRecords(scenario.componentIds, components);
  return <section className="field-wide scenario-technical-records" aria-label="Component technical records">
    <div className="technical-records-heading">
      <h3>Component technical records</h3>
      <WorkflowHint note={recordsHelp} phase={2} symbol="?" />
      <span className="count-badge">{records.count}</span>
    </div>
    {!scenario.componentIds.length && <p className="muted">No components linked to this scenario.</p>}
    {!!records.missing.length && <p className="muted">{records.missing.length} linked {records.missing.length === 1 ? "component is" : "components are"} no longer in the saved building record. <a href="#feasibility-2">Review the component selection.</a></p>}
    {records.groups.map(group => <details className="technical-record-group" key={group.id}>
      <summary><Icon name={buildingGroupIcons[group.id]} /><span>{group.label}</span><span className="count-badge">{group.components.length}</span><Icon name="chevron" /></summary>
      <ul className="technical-record-list">{group.components.map(component => {
        const work = maintenance.filter(row => row.componentId === component.id);
        const extraNotes = notes.filter(row => row.componentId === component.id && row.text.trim() && row.text.trim() !== component.notes.trim());
        const values = properties.filter(row => row.componentId === component.id);
        const years = [...new Set(work.flatMap(row => row.year === null ? [] : [row.year]))].sort((a, b) => a - b);
        return <li key={component.id}><details className="technical-component-record">
          <summary>
            <span className="technical-component-heading">
              <strong>{component.name || "Unnamed component"}</strong>
              <small>{[component.kind, component.location].filter(Boolean).join(" · ")}</small>
              <span className="technical-component-meta">
                <ConditionBadge value={component.condition} inline />
                <small>{work.length ? work.length + " maintenance " + (work.length === 1 ? "item" : "items") + (years.length ? " · " + years.join(", ") : " · Year not recorded") : "No maintenance recorded"}</small>
              </span>
            </span>
            <Icon name="chevron" />
          </summary>
          <div className="technical-record-body">
            <dl>
              {component.areaM2 !== null && <div><dt>Recorded area</dt><dd>{component.areaM2} m²</dd></div>}
              <div><dt>Insulation or installation details</dt><dd>{component.insulation.trim() || "No insulation or installation details recorded."}</dd></div>
              {component.notes.trim() && <div><dt>Recorded notes</dt><dd>{component.notes}</dd></div>}
              {!!extraNotes.length && <div><dt>Additional component notes</dt><dd>{extraNotes.map(note => <div key={note.id}><p>{note.text}</p>{note.source && <MoreInformation title="Note source" className="summary-source" preload={detailed}><p>{note.source}</p></MoreInformation>}</div>)}</dd></div>}
              {values.map(property => <div key={property.id}><dt>{property.name}</dt><dd>{property.valueNumber ?? (property.valueText?.trim() || "Not recorded")}{(property.valueNumber !== null || property.valueText?.trim()) && property.unit ? " " + property.unit : ""}{property.source && <MoreInformation title="Value source" className="summary-source" preload={detailed}><p>{property.source}</p></MoreInformation>}</dd></div>)}
              <div><dt>Evidence status</dt><dd>{component.status}</dd></div>
            </dl>
            <section className="technical-record-maintenance" aria-label={"Planned maintenance for " + (component.name || "this component")}>
              <h4>Planned maintenance</h4>
              {work.length ? <ul>{work.map(row => <li key={row.id}>
                <strong>{row.action || "Work not described"}</strong>
                <span>{row.year ?? "Year not recorded"}{row.cost !== null ? " · " + money.format(row.cost) : ""}{row.cycleYears !== null ? " · Every " + row.cycleYears + " years" : ""}</span>
                {row.source && <MoreInformation title="Maintenance source" className="summary-source" preload={detailed}><p>{row.source}</p></MoreInformation>}
              </li>)}</ul> : <p className="muted">No maintenance recorded for this component.</p>}
            </section>
            {component.source && <MoreInformation title="Component source" className="summary-source" preload={detailed}><p>{component.source}</p></MoreInformation>}
          </div>
        </details></li>;
      })}</ul>
    </details>)}
  </section>;
}
