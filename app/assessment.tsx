"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  componentKinds, energyCarriers, energyScopes, evidenceStatuses, assessmentGaps, maintenancePlanLabel,
  type Assessment, type Component, type Maintenance, type EnergyRecord, type BuildingNote, type ExtraProperty,
} from "../lib/assessment-model";
import { assessmentReadiness, type AssessmentCheck, type AssessmentTarget } from "../lib/assessment-readiness";
import { useAssessment } from "./assessment-state";
import { energyLabelState, isEnergyLabelProperty, withEnergyLabel } from "../lib/energy-label";
import { splitAssessmentNotes } from "../lib/assessment-notes";
import { EnergyLabelField } from "./energy-label-field";
import { MjopIntake } from "./mjop-intake";
import { MjopImport } from "./mjop-import";
import { Icon, sectionIcons, buildingGroupIcons, type IconName } from "./icons";
import { RecordList } from "./record-list";
import { Field } from "./assessment-field";
import { OptionalFields } from "./optional-fields";
import { GroupNavigation } from "./assessment-groups";
import { buildingGroups, componentGroup, maintenanceGroup, filterByGroup, groupCounts, groupExamples, newComponentInGroup, newMaintenanceInGroup, type BuildingGroup, type GroupFilter } from "../lib/assessment-groups";
import { fieldHelpQuestion, type AskFieldHelp } from "../lib/field-help";

function Text({ label, value, onChange, required = false, multiline = false }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; multiline?: boolean }) {
  const longText = multiline || label.toLowerCase().includes("source");
  return <Field label={label}>{longText
    ? <textarea value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={4000} rows={multiline ? 3 : 2} />
    : <input value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={label === "Name" ? 200 : 300} />}</Field>;
}
function NumberField({ label, value, onChange, min = 0, max = 1e12, integer = false }: { label: string; value: number | null; onChange: (value: number | null) => void; min?: number; max?: number; integer?: boolean }) {
  return <Field label={label}><input type="number" min={min} max={max} step={integer ? 1 : "any"} value={value ?? ""} placeholder="Unknown" onChange={(e) => onChange(e.target.value === "" ? null : e.target.valueAsNumber)} /></Field>;
}
const conditionLabels = ["Excellent", "Good", "Fair", "Moderate", "Poor", "Very poor"] as const;
function conditionDescription(value: number | null) {
  return value === null ? "Unknown" : value + " · " + (conditionLabels[value - 1] ?? "Check original report");
}
export function ConditionScoreField({ value, onChange, onHelp, detailed = true }: { value: number | null; onChange: (value: number | null) => void; onHelp?: () => void; detailed?: boolean }) {
  const helpId = useId();
  return <div>
    <Field label="Condition score (NEN 2767, 1–6)" onHelp={onHelp}><select value={value ?? ""} aria-describedby={detailed ? helpId : undefined} onChange={event => onChange(event.target.value === "" ? null : Number(event.target.value))}>
      <option value="">Unknown</option>
      {conditionLabels.map((label, index) => <option key={index + 1} value={index + 1}>{index + 1} · {label}</option>)}
    </select></Field>
    {detailed && <p id={helpId} className="muted">Use a <a href="https://www.nen.nl/bouw/beheer-en-onderhoud/conditiemeting/achtergrond-conditiemeting" target="_blank" rel="noopener noreferrer">NEN 2767</a> inspection score: 1 is best, 6 is worst. For other scales, leave this unknown and keep the original score in Notes.</p>}
  </div>;
}
function Select<T extends string>({ label, value, options, onChange, onHelp }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void; onHelp?: () => void }) {
  return <Field label={label} onHelp={onHelp}><select value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((option) => <option key={option}>{option}</option>)}</select></Field>;
}
function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <Field label={label}><input type="date" value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
export function ComponentSelect({ value, components, onChange, onAsk }: { value: string; components: Component[]; onChange: (value: string) => void; onAsk?: AskFieldHelp }) {
  const component = components.find(row => row.id === value);
  return <div><Field label="Applies to which component?" onHelp={onAsk ? () => onAsk(fieldHelpQuestion("component-link", "Current link: " + (component?.name || "Whole building") + ".")) : undefined}>
    <select value={value} onChange={event => onChange(event.target.value)}><option value="">Whole building (no specific component)</option>{components.map(row => <option value={row.id} key={row.id}>{[row.name || "Unnamed component", row.location].filter(Boolean).join(" · ")}</option>)}</select>
  </Field><p className="muted field-hint">From this building's components. Linked work follows the component's category.</p></div>;
}
export function CategoryField({ value, automatic, onChange, disabled = false, onAsk }: { value?: BuildingGroup; automatic: BuildingGroup; onChange: (value: BuildingGroup | undefined) => void; disabled?: boolean; onAsk?: AskFieldHelp }) {
  const label = buildingGroups.find(group => group.id === automatic)!.label;
  return <div><Field label="Category" onHelp={onAsk ? () => onAsk(fieldHelpQuestion("category", "Current category: " + (buildingGroups.find(group => group.id === value)?.label || label) + ".")) : undefined}>
    <select disabled={disabled} value={value ?? ""} onChange={event => onChange(event.target.value ? event.target.value as BuildingGroup : undefined)}>
      <option value="">Automatic · {label}</option>{buildingGroups.map(group => <option value={group.id} key={group.id}>{group.label}</option>)}
    </select>
  </Field><p className="muted field-hint">{disabled ? "Category follows the linked component." : groupExamples[value ?? automatic]}</p></div>;
}
function Entry({ id, title, summary, icon, detailed, isNew, onRemove, children }: { id?: string; title: string; summary: string; icon: IconName; detailed: boolean; isNew: boolean; onRemove: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(isNew);
  const entry = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!isNew) return;
    setOpen(true);
    const frame = requestAnimationFrame(() => { entry.current?.scrollIntoView({ block: "center", behavior: "smooth" }); entry.current?.querySelector<HTMLElement>("input,select,textarea")?.focus({ preventScroll: true }); });
    return () => cancelAnimationFrame(frame);
  }, [isNew]);
  return <details ref={entry} id={id} className="record-entry" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><span className="entry-icon"><Icon name={icon} /></span><span className="entry-heading"><strong>{title}</strong><span className="muted">{summary}</span></span><Icon name="chevron" className="entry-chevron" /></summary>
    <fieldset className="assessment-entry"><legend className="sr-only">{title}</legend><div className="assessment-fields">{children}</div><button className="quiet remove-entry" type="button" onClick={onRemove} aria-label={"Remove " + title}>Remove entry</button></fieldset>
  </details>;
}

const tabs = ["Building", "Components", "Maintenance", "Energy", "Notes", "Extra properties"] as const;
type Tab = typeof tabs[number];

export function AssessmentCompletion({ checks, complete, dirty, saving, onOpen }: { checks: AssessmentCheck[]; complete: boolean; dirty: boolean; saving: boolean; onOpen: (target: AssessmentTarget) => void }) {
  const remaining = checks.filter(check => !check.done);
  if (!remaining.length) return null;
  return <details className="assessment-completion">
    <summary>{complete ? "1.3 completed" : remaining.length ? `Before completing 1.3 · ${remaining.length} ${remaining.length === 1 ? "check" : "checks"} remaining` : dirty ? "All required details entered · save your changes" : "Ready to complete 1.3"}</summary>
    {remaining.length > 0 && <ul className="completion-actions">{remaining.map(check => <li key={check.id}>
      <div><strong>Add {check.missing.map(field => field[0].toLowerCase() + field.slice(1)).join(", ")}</strong></div>
      <button type="button" className="secondary" disabled={saving} onClick={() => onOpen(check.target)}>Open {check.target.section}</button>
    </li>)}</ul>}
  </details>;
}

export function BuildingAssessment({ detail = "compact", assistant, onAskField }: { detail?: "compact" | "detailed"; assistant?: ReactNode | ((checks: ReactNode) => ReactNode); onAskField?: AskFieldHelp }) {
  const detailed = detail === "detailed";
  const { draft, setDraft, record, loading, saving, error, savedMessage, dirty, save, reload, discard, assessmentComplete, completeAssessment } = useAssessment();
  const [tab, setTab] = useState<Tab>("Building");
  const [componentFilter, setComponentFilter] = useState<GroupFilter>("all");
  const [maintenanceFilter, setMaintenanceFilter] = useState<GroupFilter>("all");
  const [newEntryId, setNewEntryId] = useState<string | null>(null);
  const [navigation, setNavigation] = useState<{ target: AssessmentTarget; token: number } | null>(null);
  useEffect(() => {
    if (!navigation) return;
    const root = document.getElementById(navigation.target.id);
    if (!root) return;
    if (root instanceof HTMLDetailsElement) root.open = true;
    const field = Array.from(root.querySelectorAll<HTMLElement>("[data-field]")).find(element => element.dataset.field === navigation.target.field);
    const control = field?.querySelector<HTMLElement>("input,select,textarea") ?? root.querySelector<HTMLElement>("input,select,textarea,button") ?? root;
    control.focus({ preventScroll: true });
    root.scrollIntoView({ block: "center", behavior: "instant" });
  }, [navigation]);
  function openCheck(target: AssessmentTarget) {
    setTab(target.section);
    setNewEntryId(null);
    if (target.section === "Components") setComponentFilter("all");
    setNavigation(current => ({ target, token: (current?.token ?? 0) + 1 }));
  }
  function updateEnergyLabel(value: string) {
    setDraft(current => current && withEnergyLabel(current, value, crypto.randomUUID()));
  }
  function updateBuilding(patch: Partial<Assessment["building"]>) {
    setDraft((current) => current && ({ ...current, building: { ...current.building, ...patch } }));
  }
  function updateRow<K extends "components" | "maintenance" | "energy" | "notes" | "properties">(key: K, id: string, patch: Partial<Assessment[K][number]>) {
    setDraft((current) => current && ({ ...current, [key]: current[key].map((row) => row.id === id ? { ...row, ...patch } : row) }));
  }
  function add<K extends "components" | "maintenance" | "energy" | "notes" | "properties">(key: K, row: Assessment[K][number]) {
    setNewEntryId(row.id);
    setDraft((current) => current && ({ ...current, [key]: [...current[key], row] }));
  }
  function remove(key: "components" | "maintenance" | "energy" | "notes" | "properties", id: string) {
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, [key]: current[key].filter((r) => r.id !== id) };
      if (key === "components") {
        // Keep dependent records and explicitly move them back to the building.
        next.maintenance = current.maintenance.map((r) => r.componentId === id ? { ...r, componentId: "" } : r);
        next.notes = current.notes.map((r) => r.componentId === id ? { ...r, componentId: "" } : r);
        next.properties = current.properties.map((r) => r.componentId === id ? { ...r, componentId: "" } : r);
      }
      return next;
    });
  }

  const visibleNotes = draft ? splitAssessmentNotes(draft) : { notes: [], buildingEvidence: [] };
  const label = draft ? energyLabelState(draft) : null;
  const buildingEvidence = [...visibleNotes.buildingEvidence, ...(label?.rows ?? []).filter(row => row.source.trim()).map(row => ({ id: "label-source-" + row.id, text: "Energy label: " + row.valueText, source: row.source }))];
  const extraProperties = draft?.properties.filter(row => label?.multiple || !isEnergyLabelProperty(row)) ?? [];
  const b = draft?.building;
  const checks = draft ? assessmentReadiness(draft) : [];
  const ready = checks.length > 0 && checks.every(check => check.done);
  const components = draft ? draft.components.filter(row => componentFilter === "all" || componentGroup(row) === componentFilter || row.id === newEntryId) : [];
  const maintenance = draft ? draft.maintenance.filter(row => maintenanceFilter === "all" || maintenanceGroup(row, draft.components) === maintenanceFilter || row.id === newEntryId) : [];
  const activeGroup = tab === "Components" ? componentFilter : tab === "Maintenance" ? maintenanceFilter : "all";
  const activeGroupLabel = buildingGroups.find(group => group.id === activeGroup)?.label;
  const renderToolbar = (id: string) => b ? <div className="assessment-toolbar card" id={id} tabIndex={-1}><div><strong>{b.name || "Building record"}</strong><p className="muted" role="status" aria-live="polite">{saving ? "Saving…" : dirty ? "Unsaved changes — retained while you move between steps" : savedMessage || (b.updatedAt ? "Last saved " + new Date(b.updatedAt).toLocaleString("en-GB") : "Add your building information to get started.")}</p></div><div className="assessment-buttons"><button type="submit" form="building-assessment-form" className="primary" disabled={saving || !dirty}><Icon name="save" />Save building data</button>{dirty && <button className="secondary" type="button" disabled={saving} onClick={discard}>Discard edits</button>}<button type="button" className={assessmentComplete ? "secondary" : "primary"} disabled={saving || dirty || (!assessmentComplete && !ready)} onClick={() => void completeAssessment(!assessmentComplete)}>{assessmentComplete ? "Reopen 1.3" : "Complete 1.3"}</button></div></div> : null;
  return (
    <section id="assessment" className="view phase-view" data-phase="1" aria-labelledby="assessment-title">
      <div className="breadcrumb"><a href="#workflow">Project workflow</a><span aria-hidden="true">/</span><span>Phase 1 · Onboarding</span></div>
      <div className="phase-context"><Icon name="building" /><span>Phase 1 · Onboarding</span></div>
      <div className="view-heading"><div><p className="eyebrow">1.3 · BUILDING RECORD</p><h1 id="assessment-title" tabIndex={-1}>Assess the building</h1><p className="subtitle">Record the building’s condition, maintenance and energy use. Step 2.1.1 uses your saved information.</p></div></div>
      {draft && b && !loading && renderToolbar("building-record-tools")}
      {typeof assistant === "function" ? assistant(<AssessmentCompletion checks={checks} complete={assessmentComplete} dirty={dirty} saving={saving} onOpen={openCheck} />) : <>{assistant}<AssessmentCompletion checks={checks} complete={assessmentComplete} dirty={dirty} saving={saving} onOpen={openCheck} /></>}
      {draft && !loading && <MjopIntake />}
      {loading && <p role="status">Loading building data…</p>}
      {error && <div className="card form-error" role="alert"><p>{error}</p><button className="secondary" type="button" onClick={() => void reload()}>{draft ? "Reload saved record and discard edits" : "Try loading again"}</button></div>}
      {draft && !loading && <MjopImport detail={detail} onApplied={() => { setTab("Building"); requestAnimationFrame(() => { document.getElementById("building-record-tools")?.focus(); document.getElementById("building-record-tools")?.scrollIntoView({ block: "start" }); }); }} />}
      {draft && b && !loading && <form id="building-assessment-form" className="assessment-form" onInvalidCapture={(event) => { const parent = (event.target as HTMLElement).closest("details"); if (parent) parent.open = true; }} onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <fieldset className="assessment-editable" disabled={saving}><legend className="sr-only">Building assessment</legend>
        <div className="assessment-layout">
          <nav className="assessment-tabs" aria-label="Building assessment sections">{tabs.map((name) => {
            const count = name === "Building" ? undefined : name === "Notes" ? visibleNotes.notes.length : name === "Extra properties" ? extraProperties.length : draft[name === "Components" ? "components" : name === "Maintenance" ? "maintenance" : "energy"].length;
            return <Fragment key={name}><button type="button" className={tab === name ? "secondary selected" : "secondary"} aria-current={tab === name ? "true" : undefined} onClick={() => { setNewEntryId(null); setTab(name); if (name === "Components") setComponentFilter("all"); if (name === "Maintenance") setMaintenanceFilter("all"); }}><Icon name={sectionIcons[name]} /><span>{name}</span>{count !== undefined && <span className="count-badge">{count}</span>}</button>
              {tab === name && name === "Components" && <GroupNavigation section="Components" selected={componentFilter} total={draft.components.length} counts={groupCounts(draft.components, componentGroup)} onSelect={group => { setNewEntryId(null); setComponentFilter(group); }} />}
              {tab === name && name === "Maintenance" && <GroupNavigation section="Maintenance" selected={maintenanceFilter} total={draft.maintenance.length} counts={groupCounts(draft.maintenance, row => maintenanceGroup(row, draft.components))} onSelect={group => { setNewEntryId(null); setMaintenanceFilter(group); }} />}
            </Fragment>;
          })}<p className="muted assessment-nav-hint">{detailed ? "Detailed view · open an entry to edit" : "Quick view · open an entry to edit"}</p></nav>
          <section className="card assessment-panel" aria-labelledby="assessment-panel-title">
            <h2 id="assessment-panel-title" className="section-title"><Icon name={activeGroupLabel ? buildingGroupIcons[activeGroup] : sectionIcons[tab]} />{tab}{activeGroupLabel && <span className="assessment-group-title">/ {activeGroupLabel}</span>}</h2>
            {detailed && <p className="muted">{tab === "Building" ? "Start with the building details. Add assessment and source information below." : "Open an entry to edit its details and sources. Leave unknown values empty."}</p>}
            {tab === "Building" && <>
              <div className="assessment-fields building-identity" id="assessment-building-identity">
                <Text label="Name" value={b.name} onChange={(name) => updateBuilding({ name })} />
                <Text label="City" value={b.city} onChange={(city) => updateBuilding({ city })} />
                <Text label="Address" value={b.address} onChange={(address) => updateBuilding({ address })} />
                <NumberField label="Construction year" min={1000} max={2200} integer value={b.constructionYear} onChange={(constructionYear) => updateBuilding({ constructionYear })} />
                <NumberField label="Number of homes" min={1} max={100000} integer value={b.homes} onChange={(homes) => updateBuilding({ homes })} />
                <EnergyLabelField assessment={draft} onChange={updateEnergyLabel} onReviewIndividual={() => setTab("Extra properties")} onAsk={onAskField} />
              </div>
              <details id="assessment-condition" key={detail + "assessment"} className="building-group"><summary><Icon name="note" /><span>{detailed ? "Assessment and sources" : "Condition assessment"}</span><span className="muted">{b.assessmentDate || "Date not recorded"}</span><Icon name="chevron" /></summary><div className="assessment-fields">
                <DateField label="Assessment date" value={b.assessmentDate} onChange={(assessmentDate) => updateBuilding({ assessmentDate })} />
                <OptionalFields detailed={detailed} title="Assessment source (optional)">
                <Text label="Assessment source" value={b.assessmentSource} onChange={(assessmentSource) => updateBuilding({ assessmentSource })} />
                </OptionalFields>
                <div className="field-wide"><Text label="Assessment summary" multiline value={b.summary} onChange={(summary) => updateBuilding({ summary })} /></div>
              </div></details>
              <OptionalFields detailed={detailed} title="More building details">
                <NumberField label="Usable floor area (m²)" value={b.floorAreaM2} onChange={(floorAreaM2) => updateBuilding({ floorAreaM2 })} />
              {!!buildingEvidence.length && <details className="building-group building-evidence"><summary><Icon name="note" /><span>Building sources (optional)</span><Icon name="chevron" /></summary>
                <div className="reading-body"><RecordList rows={buildingEvidence} detailed={detailed} label="Building sources" describe={r => r.text}>{r => <p key={r.id}><strong>{r.text}</strong><br />{r.source}</p>}</RecordList></div>
              </details>}
              </OptionalFields>
            </>}
            {tab === "Components" && <>
              <RecordList key={"components-" + detail + componentFilter + navigation?.token} initialRowId={newEntryId ?? navigation?.target.rowId} rows={components} detailed={detailed} label="Components" describe={(r) => [r.name,r.kind,r.location].join(" ")}>{(r) => <Entry id={"assessment-component-" + r.id} key={r.id + detail} title={r.name || "New component"} summary={[r.kind, r.location, r.condition === null ? "Condition unknown" : "Condition " + conditionDescription(r.condition)].filter(Boolean).join(" · ")} icon={buildingGroupIcons[componentGroup(r)]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("components", r.id)}>
                <Text label="Component name" value={r.name} required onChange={(name) => updateRow("components", r.id, { name })} />
                <CategoryField value={r.group} automatic={componentGroup({ ...r, group: undefined })} onChange={group => updateRow("components", r.id, { group })} onAsk={onAskField} />
                <Select label="Component type" value={r.kind} options={componentKinds} onChange={(kind) => updateRow("components", r.id, { kind })} />
                <Text label="Location" value={r.location} onChange={(location) => updateRow("components", r.id, { location })} />
                <ConditionScoreField detailed={detailed} value={r.condition} onChange={(condition) => updateRow("components", r.id, { condition })} onHelp={onAskField ? () => onAskField(fieldHelpQuestion("condition", "Component: " + (r.name || "Unnamed") + (r.location ? " at " + r.location : "") + ". Current score: " + (r.condition ?? "Unknown") + ".")) : undefined} />
                <OptionalFields detailed={detailed} title="More component details">
                <NumberField label="Area (m²)" value={r.areaM2} onChange={(areaM2) => updateRow("components", r.id, { areaM2 })} />
                <Select label="Evidence status" value={r.status} options={evidenceStatuses} onChange={(status) => updateRow("components", r.id, { status })} />
                <Text label="Insulation or installation details" value={r.insulation} onChange={(insulation) => updateRow("components", r.id, { insulation })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("components", r.id, { source })} />
                <div className="field-wide"><Text label="Open checks and notes" multiline value={r.notes} onChange={(notes) => updateRow("components", r.id, { notes })} /></div>
                </OptionalFields>
              </Entry>}</RecordList>
              {!components.length && <p>{componentFilter === "all" ? "No components recorded yet." : "No components in this group. Choose All to see every component."}</p>}
              <button id="assessment-component-add" type="button" className="secondary" disabled={draft.components.length >= 100} onClick={() => add("components", newComponentInGroup(componentFilter, crypto.randomUUID()))}>Add component</button>
              {detailed && <p className="muted section-help">Add a separate entry for each roof, façade section or installation. Removing a component keeps its related notes and maintenance under the whole building.</p>}
            </>}
            {tab === "Maintenance" && <>
              <RecordList key={"maintenance-" + detail + maintenanceFilter} initialRowId={newEntryId ?? undefined} rows={maintenance} detailed={detailed} label="Maintenance" describe={(r) => [r.action,r.year,r.cost].join(" ")}>{(r) => <Entry id={"assessment-maintenance-" + r.id} key={r.id + detail} title={r.action || "New maintenance item"} summary={["Applies to: " + (draft.components.find(component => component.id === r.componentId)?.name || "Whole building"), r.year ?? "Year unknown", r.cost === null ? "Cost unknown" : euros.format(r.cost)].join(" · ")} icon={buildingGroupIcons[maintenanceGroup(r, draft.components)]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("maintenance", r.id)}>
                <Text label="Work to be done" value={r.action} required onChange={(action) => updateRow("maintenance", r.id, { action })} />
                <ComponentSelect onAsk={onAskField} value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("maintenance", r.id, { componentId })} />
                {(detailed || !r.componentId) && <CategoryField value={r.componentId ? maintenanceGroup(r, draft.components) : r.group} automatic={maintenanceGroup({ ...r, group: undefined }, draft.components)} disabled={Boolean(r.componentId)} onChange={group => updateRow("maintenance", r.id, { group })} onAsk={onAskField} />}
                <NumberField label="Planned year" value={r.year} min={1900} max={2300} integer onChange={(year) => updateRow("maintenance", r.id, { year })} />
                <NumberField label="Estimated cost (€)" value={r.cost} onChange={(cost) => updateRow("maintenance", r.id, { cost })} />
                <OptionalFields detailed={detailed} title="More maintenance details">
                <NumberField label="Repeat every (years)" value={r.cycleYears} min={1} max={200} integer onChange={(cycleYears) => updateRow("maintenance", r.id, { cycleYears })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("maintenance", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!maintenance.length && <p>{maintenanceFilter === "all" ? "No maintenance items recorded yet." : "No maintenance items in this group. Choose All to see every item."}</p>}
              <button type="button" className="secondary" disabled={draft.maintenance.length >= 100} onClick={() => add("maintenance", newMaintenanceInGroup(maintenanceFilter, crypto.randomUUID()))}>Add maintenance item</button>
            </>}
            {tab === "Energy" && <>
              <div className="assessment-fields"><EnergyLabelField assessment={draft} onChange={updateEnergyLabel} onReviewIndividual={() => setTab("Extra properties")} onAsk={onAskField} /></div>
              {detailed && <p className="muted">For 1.3, complete at least one consumption record with its start and end dates and scope. Sources are optional. An energy label or advice text is separate from consumption.</p>}
              <RecordList key={"energy-" + detail + navigation?.token} initialRowId={navigation?.target.rowId} rows={draft.energy} detailed={detailed} label="Energy" describe={(r) => [r.carrier,r.scope,r.periodStart,r.periodEnd].join(" ")}>{(r) => <Entry id={"assessment-energy-" + r.id} key={r.id + detail} title={r.carrier + " · " + r.scope} summary={(r.amount === null ? "Consumption unknown" : r.amount + " " + r.unit) + " · " + (r.periodStart || "Period unknown")} icon={sectionIcons["Energy"]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("energy", r.id)}>
                <Select label="Energy carrier" value={r.carrier} options={energyCarriers} onChange={(carrier) => updateRow("energy", r.id, { carrier, unit: r.unit === "m³" && carrier !== "Gas" ? "kWh" : r.unit })} />
                <Select label="Consumption scope" value={r.scope} options={energyScopes} onChange={(scope) => updateRow("energy", r.id, { scope })} />
                <NumberField label="Consumption" value={r.amount} onChange={(amount) => updateRow("energy", r.id, { amount })} />
                <Select label="Unit" value={r.unit} options={r.carrier === "Gas" ? ["m³", "kWh", "MWh"] : ["kWh", "MWh"]} onChange={(unit) => updateRow("energy", r.id, { unit })} onHelp={onAskField ? () => onAskField(fieldHelpQuestion("energy-unit", "Energy record: " + r.carrier + ", " + r.scope + ". Selected unit: " + r.unit + ". Consumption: " + (r.amount ?? "Unknown") + ". Period: " + (r.periodStart || "Unknown") + " to " + (r.periodEnd || "Unknown") + ".")) : undefined} />
                <DateField label="Period start" value={r.periodStart} onChange={(periodStart) => updateRow("energy", r.id, { periodStart })} />
                <DateField label="Period end" value={r.periodEnd} onChange={(periodEnd) => updateRow("energy", r.id, { periodEnd })} />
                <OptionalFields detailed={detailed} title="More energy record details">
                <Select label="Evidence status" value={r.status} options={evidenceStatuses} onChange={(status) => updateRow("energy", r.id, { status })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("energy", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!draft.energy.length && <p>No energy records available.</p>}
              <button id="assessment-energy-add" type="button" className="secondary" disabled={draft.energy.length >= 100} onClick={() => add("energy", { id: crypto.randomUUID(), carrier: "Electricity", amount: null, unit: "kWh", periodStart: "", periodEnd: "", scope: "Communal installations", source: "", status: "To check" } satisfies EnergyRecord)}>Add energy record</button>
              <details key={detail + "advice"} className={detailed ? "building-group" : "optional-fields"}><summary><Icon name="energy" /><span>{detailed ? "Energy advice (optional)" : "More energy details"}</span><Icon name="chevron" /></summary><div className="assessment-fields">
                <div className="field-wide"><Text label="Available energy advice" multiline value={b.energyAdvice} onChange={(energyAdvice) => updateBuilding({ energyAdvice })} /></div>
                <Text label="Energy advice source" value={b.energyAdviceSource} onChange={(energyAdviceSource) => updateBuilding({ energyAdviceSource })} />
              </div></details>
            </>}
            {tab === "Notes" && <>
              {detailed && <p>Record access restrictions, unusual details and questions that need an answer.</p>}
              <RecordList key={"notes-" + detail} rows={visibleNotes.notes} detailed={detailed} label="Notes" describe={(r) => r.text}>{(r) => <Entry key={r.id + detail} title={r.text || "New note"} summary={draft.components.find((c) => c.id === r.componentId)?.name || "Whole building"} icon={sectionIcons["Notes"]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("notes", r.id)}>
                <ComponentSelect onAsk={onAskField} value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("notes", r.id, { componentId })} />
                <div className="field-wide"><Text label="Note" multiline required value={r.text} onChange={(text) => updateRow("notes", r.id, { text })} /></div>
                <OptionalFields detailed={detailed} title="More note details">
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("notes", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!visibleNotes.notes.length && <p>No building-specific notes yet.</p>}
              <button type="button" className="secondary" disabled={draft.notes.length >= 100} onClick={() => add("notes", { id: crypto.randomUUID(), componentId: "", text: "", source: "" } satisfies BuildingNote)}>Add note</button>
            </>}
            {tab === "Extra properties" && <>
              {detailed && <p>Add a building-specific fact, such as a courtyard width or a special roof access arrangement.</p>}
              <RecordList key={"properties-" + detail} rows={extraProperties} detailed={detailed} label="Extra properties" describe={(r) => [r.name,r.valueText,r.valueNumber,r.unit].join(" ")}>{(r) => <Entry key={r.id + detail} title={r.name || "New extra property"} summary={String(r.valueNumber ?? r.valueText ?? "Value unknown") + (r.unit ? " " + r.unit : "")} icon={sectionIcons["Extra properties"]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("properties", r.id)}>
                <Text label="Property name" value={r.name} required onChange={(name) => updateRow("properties", r.id, { name })} />
                <ComponentSelect onAsk={onAskField} value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("properties", r.id, { componentId })} />
                <Select label="Value type" value={r.valueText === null ? "Number" : "Text"} options={["Text", "Number"] as const} onChange={(type) => updateRow("properties", r.id, type === "Text" ? { valueText: "", valueNumber: null, unit: "" } : { valueText: null, valueNumber: null })} />
                {r.valueText === null ? <NumberField label="Value" min={-1e12} value={r.valueNumber} onChange={(valueNumber) => updateRow("properties", r.id, { valueNumber })} /> : <Text label="Value" required value={r.valueText} onChange={(valueText) => updateRow("properties", r.id, { valueText })} />}
                <Text label="Unit (if applicable)" value={r.unit} onChange={(unit) => updateRow("properties", r.id, { unit })} />
                <OptionalFields detailed={detailed} title="More property details">
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("properties", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!extraProperties.length && <p>No extra properties yet.</p>}
              <button type="button" className="secondary" disabled={draft.properties.length >= 100} onClick={() => add("properties", { id: crypto.randomUUID(), componentId: "", name: "", valueText: "", valueNumber: null, unit: "", source: "" } satisfies ExtraProperty)}>Add extra property</button>
            </>}
          </section>
        </div></fieldset>
      </form>}
      {draft && b && !loading && renderToolbar("building-record-tools-bottom")}
      <nav className="step-navigation" aria-label="Workflow step navigation"><button className="secondary" type="button" disabled>← Previous · 1.2</button><a className="primary" href="#feasibility">2.1 Study feasibility →</a></nav>
    </section>
  );
}

const euros = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function ReviewGroup({ title, icon, count, detailed, children }: { title: string; icon: IconName; count?: number; detailed: boolean; children: ReactNode }) {
  return <details className="reading-group"><summary><Icon name={icon} />{title}{count !== undefined && <span>{count} records</span>}<Icon name="chevron" /></summary><div className="reading-body">{children}</div></details>;
}

export function BuildingReview({ detail = "compact" }: { detail?: "compact" | "detailed" } = {}) {
  const { record, loading, error, dirty, reload } = useAssessment();
  if (loading) return <p role="status">Loading the saved 1.3 building record…</p>;
  if (!record) return <div role="alert"><p>{error || "No building record available."}</p><button type="button" className="secondary" onClick={() => void reload()}>Try again</button></div>;
  const b = record.building;
  const detailed = detail === "detailed";
  const gaps = assessmentGaps(record);
  const componentName = (id: string) => record.components.find((c) => c.id === id)?.name ?? "Whole building";
  const extra = [...splitAssessmentNotes(record).notes.map(r => ({ id: "note-" + r.id, title: componentName(r.componentId), text: r.text, source: r.source })), ...record.properties.filter(r => energyLabelState(record).multiple || !isEnergyLabelProperty(r)).map(r => ({ id: "property-" + r.id, title: r.name + " · " + componentName(r.componentId), text: String(r.valueNumber ?? r.valueText ?? "Unknown") + (r.unit ? " " + r.unit : ""), source: r.source }))];
  return <>
    <div className="record-summary-heading"><p>Review the saved record from <a href="#assessment">1.3 Assess the building</a>, any available multi-year maintenance plan (MJOP) or sustainable version (DMJOP) and any available energy advice.</p><a className="secondary" href="#assessment">Edit building data</a></div>
    {dirty && <p className="example-output">There are unsaved changes in 1.3. This review shows the last saved record.</p>}
    <dl className="building-facts"><div><dt>Building</dt><dd>{b.name}</dd></div><div><dt>Location</dt><dd>{[b.address, b.city].filter(Boolean).join(", ") || "Unknown"}</dd></div><div><dt>Built</dt><dd>{b.constructionYear ?? "Unknown"}</dd></div><div><dt>Homes</dt><dd>{b.homes ?? "Unknown"}</dd></div><div><dt>Recorded energy label</dt><dd>{energyLabelState(record).display || "Unknown"}</dd></div><div><dt>Usable floor area</dt><dd>{b.floorAreaM2 === null ? "Unknown" : b.floorAreaM2 + " m²"}</dd></div><div><dt>Assessment date</dt><dd>{b.assessmentDate || "Unknown"}</dd></div></dl>
    <aside className="example-output"><h3>Missing information and open checks</h3>{gaps.length ? <ul>{gaps.map((gap) => <li key={gap.id}>{gap.text}</li>)}</ul> : <p>No gaps detected in the basic checklist. Review the technical content with your advisor.</p>}</aside>
    <ReviewGroup key={detail + "advice"} title="Assessment and energy advice" icon="note" detailed={detailed}>
      <dl className="evidence-list"><div><dt>Building assessment</dt><dd>{b.summary || "Not yet recorded"}</dd><dd className="muted">Source · {b.assessmentSource || "Not supplied"}</dd></div><div><dt>{maintenancePlanLabel}</dt><dd>{b.maintenancePlan === "Unknown" ? "Not recorded (optional)" : b.maintenancePlan}</dd>{b.maintenanceSource && <dd className="muted">{b.maintenanceSource}</dd>}</div><div><dt>Energy advice</dt><dd>{b.energyAdvice || "Not yet available"}</dd><dd className="muted">Source · {b.energyAdviceSource || "Not supplied"}</dd></div></dl>
    </ReviewGroup>
    <ReviewGroup key={detail + "components"} title="Components and installations" icon="layers" count={record.components.length} detailed={detailed}>
      {!record.components.length ? <p className="muted">None recorded.</p> : <RecordList rows={record.components} detailed={detailed} label="Components" describe={r => [r.name,r.kind,r.location].join(" ")}>{r => <dl className="evidence-list" key={r.id}><div><dt>{r.name} <span className="status">{r.status}</span></dt><dd>{r.kind}{r.location && " · " + r.location} · Area: {r.areaM2 === null ? "unknown" : r.areaM2 + " m²"} · Condition (NEN 2767): {conditionDescription(r.condition)}</dd>{r.insulation && <dd>{r.insulation}</dd>}{r.notes && <dd><strong>Open checks.</strong> {r.notes}</dd>}<dd className="muted">Source · {r.source || "Not supplied"}</dd></div></dl>}</RecordList>}
    </ReviewGroup>
    <ReviewGroup key={detail + "maintenance"} title="Planned maintenance" icon="tool" count={record.maintenance.length} detailed={detailed}>
      {!record.maintenance.length ? <p className="muted">None recorded.</p> : <RecordList rows={record.maintenance} detailed={detailed} label="Maintenance" describe={r => [r.action,r.year,r.cost].join(" ")}>{r => <dl className="evidence-list" key={r.id}><div><dt>{r.action}</dt><dd>{componentName(r.componentId)} · {r.year ?? "Year unknown"} · {r.cost === null ? "Cost unknown" : euros.format(r.cost)}{r.cycleYears !== null && " · Repeats every " + r.cycleYears + " years"}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div></dl>}</RecordList>}
    </ReviewGroup>
    <ReviewGroup key={detail + "energy"} title="Energy records" icon="energy" count={record.energy.length} detailed={detailed}>
      {!record.energy.length ? <p className="muted">None recorded.</p> : <RecordList rows={record.energy} detailed={detailed} label="Energy" describe={r => [r.carrier,r.scope,r.periodStart].join(" ")}>{r => <dl className="evidence-list" key={r.id}><div><dt>{r.carrier} · {r.scope}</dt><dd>{r.amount === null ? "Consumption unknown" : r.amount + " " + r.unit} · {r.periodStart || "Start unknown"} to {r.periodEnd || "End unknown"} · {r.status}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div></dl>}</RecordList>}
    </ReviewGroup>
    <ReviewGroup key={detail + "extra"} title="Notes and extra properties" icon="sliders" count={extra.length} detailed={detailed}>
      {!extra.length ? <p className="muted">No notes or extra properties recorded.</p> : <RecordList rows={extra} detailed={detailed} label="Notes and extra properties" describe={r => r.title + " " + r.text}>{r => <dl className="evidence-list" key={r.id}><div><dt>{r.title}</dt><dd>{r.text}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div></dl>}</RecordList>}
    </ReviewGroup>
  </>;
}
