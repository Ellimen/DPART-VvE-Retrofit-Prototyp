"use client";
import { useId, useState } from "react";
import type { Component } from "../lib/assessment-model";
import { buildingGroups, componentGroup, groupedComponents } from "../lib/assessment-groups";
import { matchesRecordQuery, componentSearchText } from "../lib/record-search";
import { fieldHelpQuestion, type AskFieldHelp } from "../lib/field-help";
import { FieldHelp, useTaskReadOnly } from "./assessment-field";
import { Icon, buildingGroupIcons } from "./icons";

export function ComponentSelect({ value, components, onChange, onAsk }: { value: string; components: Component[]; onChange: (value: string) => void; onAsk?: AskFieldHelp }) {
  const name = useId(), help = useId();
  const readOnly = useTaskReadOnly();
  const [query, setQuery] = useState("");
  const selected = components.find(row => row.id === value);
  const groups = groupedComponents(components.filter(row => matchesRecordQuery(componentSearchText(row), query)));
  return <fieldset className="component-link-picker" data-field="Applies to which component?" aria-describedby={help}>
    <legend>Applies to which component? {onAsk && <FieldHelp label="component link" controls="step-chat" onClick={() => onAsk(fieldHelpQuestion("component-link", "Current link: " + (selected?.name || "Whole building") + "."))} />}</legend>
    <p id={help} className="field-hint">From this building's components. Open a category and select one component, or choose Whole building.</p>
    <p className="component-link-selection"><strong>Selected:</strong> {selected?.name || (value ? "Component no longer available" : "Whole building")} <span className="muted"> · Category: {selected ? buildingGroups.find(group => group.id === componentGroup(selected))?.label : "Other"}</span></p>
    <label className={"component-link-option" + (!value ? " is-selected" : "")}><input type="radio" name={name} value="" checked={!value} disabled={readOnly} onChange={() => onChange("")} /><Icon name="building" /><span>Whole building<small>General maintenance or information. Category: Other.</small></span></label>
    <label className="list-search"><Icon name="search" /><span className="sr-only">Search available components</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search components" /></label>
    {groups.map(group => <details className="technical-record-group component-link-category" key={group.id} open={Boolean(query.trim()) || Boolean(selected && componentGroup(selected) === group.id)}>
      <summary><Icon name={buildingGroupIcons[group.id]} /><span>{group.label}</span><span className="count-badge">{group.components.length}</span><Icon name="chevron" /></summary>
      {group.components.map(component => <label key={component.id} className={"component-link-option" + (value === component.id ? " is-selected" : "")}><input type="radio" name={name} value={component.id} checked={value === component.id} disabled={readOnly} onChange={() => onChange(component.id)} /><span>{component.name || "Unnamed component"}{component.location && <small>{component.location}</small>}</span>{value === component.id && <Icon name="check" />}</label>)}
    </details>)}
    {!groups.length && <p className="muted">{components.length ? "No components match your search." : "No components recorded yet."}</p>}
  </fieldset>;
}
