"use client";
import { useProject } from "./project-context";
import { useEffect, useId, useRef, useState } from "react";
import { buildingGroups, componentGroup, groupedComponents, type GroupFilter } from "../lib/assessment-groups";
import type { Component } from "../lib/assessment-model";
import type { RenovationScenario } from "../lib/feasibility-model";
import { Icon, buildingGroupIcons } from "./icons";
import { useTaskReadOnly } from "./assessment-field";

export function ScenarioComponents({ scenario, components, buildingRevision, buildingDirty = false, showAiSuggestions = false, onChange }: { scenario: RenovationScenario; components: Component[]; buildingRevision: number; buildingDirty?: boolean; showAiSuggestions?: boolean; onChange: (ids: string[]) => void }) {
  const project = useProject();
  const scopeHelpId = useId();
  const [scopeHelpOpen, setScopeHelpOpen] = useState(false);
  const readOnly = useTaskReadOnly();
  const [query, setQuery] = useState(""), [group, setGroup] = useState<GroupFilter>("all"), [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  const [matches, setMatches] = useState<{ id: string; reason: string }[]>([]);
  const pending = useRef<AbortController | null>(null);
  const aiEnabled = useRef(showAiSuggestions && !readOnly);
  aiEnabled.current = showAiSuggestions && !readOnly;
  const selected = useRef(scenario.componentIds);
  selected.current = scenario.componentIds;
  useEffect(() => {
    pending.current?.abort(); pending.current = null; setBusy(false); setMessage(""); setMatches([]); setError("");
    return () => { pending.current?.abort(); pending.current = null; };
  }, [scenario.id, scenario.title, scenario.measures, buildingRevision, showAiSuggestions, readOnly]);
  const chosen = components.filter(row => scenario.componentIds.includes(row.id));
  const visible = components.filter(row => (group === "all" || componentGroup(row) === group) && [row.name, row.location, row.kind].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  async function findMatches() {
    if (!showAiSuggestions || readOnly) return;
    pending.current?.abort();
    const controller = new AbortController(); pending.current = controller;
    setBusy(true); setError(""); setMessage(""); setMatches([]);
    try {
      const response = await project.request("/api/feasibility/components", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ title: scenario.title, measures: scenario.measures, buildingRevision }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Component matching failed.");
      if (pending.current !== controller || controller.signal.aborted || !aiEnabled.current) return;
      const verified = (result.matches as { id: string; reason: string }[]).filter(row => components.some(component => component.id === row.id));
      setMatches(verified); setMessage(result.message);
      if (verified.length) onChange([...new Set([...selected.current, ...verified.map(row => row.id)])]);
    } catch (error) {
      if (!controller.signal.aborted && pending.current === controller) setError(error instanceof Error ? error.message : "Component matching failed.");
    } finally { if (pending.current === controller) { pending.current = null; setBusy(false); } }
  }
  return <fieldset className="field-wide scenario-component-picker" onKeyDown={event => { if (event.key === "Escape" && scopeHelpOpen) { event.stopPropagation(); setScopeHelpOpen(false); } }}>
    <legend><span>Building components in scope (optional)</span><button type="button" className="field-help" aria-label="Why link building components?" aria-expanded={scopeHelpOpen} aria-controls={scopeHelpId} onClick={() => setScopeHelpOpen(open => !open)}>?</button></legend>
    <p id={scopeHelpId} className="component-scope-help" hidden={!scopeHelpOpen} role="note">Select the parts this scenario changes, such as the roof or heating system. Linking them brings their recorded condition and maintenance into the technical checks and cost comparison, so you can see which planned work may overlap. Leave this empty if the relevant components are not recorded yet.</p>
    {showAiSuggestions && !readOnly && <><div className="component-match-actions"><button type="button" className="secondary" disabled={busy || buildingDirty || !scenario.measures.trim() || !components.length} onClick={() => void findMatches()}>{busy ? "Finding components…" : "Ask AI to find matching components"}</button>{busy && <button type="button" className="quiet" onClick={() => { pending.current?.abort(); pending.current = null; setBusy(false); }}>Cancel</button>}</div>
      <p className="muted field-hint">{buildingDirty ? "Save the building changes in 1.3 before matching." : "Describe the measures and scope clearly so AI can choose accurately. Review its selection before saving."}</p>
      {message && <p className="component-match-status" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}</>}
    {!!chosen.length && <div className="component-selected" role="group" aria-label="Selected components"><div className="component-selected-heading"><Icon name="check" /><strong>Selected components</strong><span className="count-badge">{chosen.length}</span></div>{groupedComponents(chosen).map(category => <details className="technical-record-group selected-component-group" key={category.id}><summary><Icon name={buildingGroupIcons[category.id]} /><span>{category.label}</span><span className="count-badge">{category.components.length}</span><Icon name="chevron" /></summary><ul className="component-selected-items">{category.components.map(row => <li key={row.id}><Icon name="check" /><span>{row.name || "Unnamed component"}{row.location && <small>{row.location}</small>}</span></li>)}</ul></details>)}</div>}
    <details className="component-picker-disclosure"><summary><Icon name="chevron" /><span>{readOnly ? "View component selection" : chosen.length ? "Change component selection" : "Choose components"}</span><span className="count-badge">{chosen.length} selected / {components.length}</span></summary>
      <div className="component-picker-filters"><label>Category<select value={group} onChange={event => setGroup(event.target.value as GroupFilter)}><option value="all">All categories</option>{buildingGroups.map(item => <option key={item.id} value={item.id}>{item.label} ({components.filter(row => componentGroup(row) === item.id).length})</option>)}</select></label><label>Search components<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, location or type" /></label></div>
      <div className="component-picker-list">{groupedComponents(visible).map(category => <fieldset className="component-picker-category" key={category.id}><legend><Icon name={buildingGroupIcons[category.id]} />{category.label}<span className="count-badge">{category.components.length}</span></legend>{category.components.map(component => <label key={component.id} className={scenario.componentIds.includes(component.id) ? "is-selected" : undefined}><input type="checkbox" disabled={readOnly} checked={scenario.componentIds.includes(component.id)} onChange={event => onChange(event.target.checked ? [...scenario.componentIds, component.id] : scenario.componentIds.filter(id => id !== component.id))} /><span>{component.name || "Unnamed component"}{component.location && <small className="muted">{component.location}</small>}</span>{scenario.componentIds.includes(component.id) && <span className="component-selected-label" aria-hidden="true">Selected</span>}</label>)}</fieldset>)}{!visible.length && <p className="muted">{components.length ? "No components match this filter." : "No components recorded in 1.3."}</p>}</div>
    </details>
    {showAiSuggestions && matches.length > 0 && <details className="component-match-reasons"><summary>Why these components?</summary><ul>{matches.map(row => <li key={row.id}><strong>{components.find(component => component.id === row.id)?.name}</strong>: {row.reason}</li>)}</ul></details>}
    {scenario.componentIds.filter(id => !components.some(component => component.id === id)).map(id => <button key={id} type="button" className="quiet action-danger" disabled={readOnly} onClick={() => onChange(scenario.componentIds.filter(item => item !== id))}>Remove link to deleted component</button>)}
  </fieldset>;
}
