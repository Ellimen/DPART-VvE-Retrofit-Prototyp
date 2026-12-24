"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  componentKinds, energyCarriers, energyScopes, evidenceStatuses,
  type Assessment, type Component, type Maintenance, type EnergyRecord, type BuildingNote, type ExtraProperty,
} from "../lib/assessment-model";
import { assessmentReadiness, type AssessmentCheck, type AssessmentTarget } from "../lib/assessment-readiness";
import { useAssessment } from "./assessment-state";
import { energyLabelState, isEnergyLabelProperty, withEnergyLabel } from "../lib/energy-label";
import { splitAssessmentNotes } from "../lib/assessment-notes";
import { EnergyLabelField } from "./energy-label-field";
import { HeritageStatusField } from "./heritage-status-field";
import { MjopIntake } from "./mjop-intake";
import { MjopImport } from "./mjop-import";
import { Icon, sectionIcons, buildingGroupIcons, type IconName } from "./icons";
import { MoreInformation } from "./more-information";
import { StepExplanation } from "./feasibility-overview";
import { TaskFeedback, DraftEditControls } from "./task-feedback";
import { TaskHeading } from "./task-heading";
import { TaskFooter } from "./task-timeline";
import type { StepId } from "./prototype";
import { RecordList } from "./record-list";
import { ComponentSelect } from "./component-select";
export { ComponentSelect } from "./component-select";
import { Field, TaskEditScope, useTaskReadOnly } from "./assessment-field";
import { OptionalFields } from "./optional-fields";
import { GroupNavigation } from "./assessment-groups";
import { buildingGroups, componentGroup, maintenanceGroup, filterByGroup, groupCounts, groupExamples, withComponentCategory, withMaintenanceComponent, newComponentInGroup, newMaintenanceInGroup, type BuildingGroup, type GroupFilter } from "../lib/assessment-groups";
import { assessmentRecordLimits } from "../lib/record-limits";
import { ConditionBadge, EnergyLabelBadge } from "./rating-badges";
import { conditionDescription, conditionLabels, conditionTone, energyTone, isEnergyRatingName } from "../lib/ratings";
import { componentSortOptions, maintenanceSortOptions, sortSummaryComponents, sortMaintenanceRecords, type ComponentSort } from "../lib/building-summary";
import { componentSearchText, maintenanceSearchText } from "../lib/record-search";
import { fieldHelpQuestion, type AskFieldHelp } from "../lib/field-help";

function Text({ label, value, onChange, required = false, multiline = false, className }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; multiline?: boolean; className?: string }) {
  const longText = multiline || label.toLowerCase().includes("source");
  return <Field label={label}>{longText
    ? <textarea className={className} value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={4000} rows={multiline ? 3 : 2} />
    : <input className={className} value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={label === "Name" ? 200 : 300} />}</Field>;
}
function NumberField({ label, value, onChange, min = 0, max = 1e12, integer = false, hint }: { label: string; value: number | null; onChange: (value: number | null) => void; min?: number; max?: number; integer?: boolean; hint?: string }) {
  const hintId = useId();
  const field = <Field label={label}><input type="number" min={min} max={max} step={integer ? 1 : "any"} value={value ?? ""} placeholder="Unknown" aria-describedby={hint ? hintId : undefined} onChange={(e) => onChange(e.target.value === "" ? null : e.target.valueAsNumber)} /></Field>;
  return hint ? <div>{field}<p id={hintId} className="muted field-hint">{hint}</p></div> : field;
}
export function ConditionScoreField({ value, onChange, onHelp, detailed = true }: { value: number | null; onChange: (value: number | null) => void; onHelp?: () => void; detailed?: boolean }) {
  const helpId = useId();
  return <div>
    <Field label="Condition score (1–6)" onHelp={onHelp}><select className={"rating-select rating-tone-" + conditionTone(value)} data-rating="condition" value={value ?? ""} aria-describedby={detailed ? helpId : undefined} onChange={event => onChange(event.target.value === "" ? null : Number(event.target.value))}>
      <option className="rating-tone-unknown" value="">Unknown</option>
      {conditionLabels.map((_, index) => <option className={"rating-tone-" + conditionTone(index + 1)} key={index + 1} value={index + 1}>{conditionDescription(index + 1)}</option>)}
    </select></Field>
    <details className="step-about"><summary>Condition scale</summary><p id={helpId} className="muted">1 is excellent and 6 is very poor. Use an inspection score, or leave this Unknown. Keep ratings from another scale in Notes.</p></details>
  </div>;
}
function Select<T extends string>({ label, value, options, onChange, onHelp }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void; onHelp?: () => void }) {
  return <Field label={label} onHelp={onHelp}><select value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((option) => <option key={option}>{option}</option>)}</select></Field>;
}
function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <Field label={label}><input type="date" value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
export function CategoryField({ value, automatic, onChange, disabled = false, onAsk }: { value?: BuildingGroup; automatic: BuildingGroup; onChange: (value: BuildingGroup | undefined) => void; disabled?: boolean; onAsk?: AskFieldHelp }) {
  const label = buildingGroups.find(group => group.id === automatic)!.label;
  return <div><Field label="Category" onHelp={onAsk ? () => onAsk(fieldHelpQuestion("category", "Current category: " + (buildingGroups.find(group => group.id === value)?.label || label) + ".")) : undefined}>
    <select disabled={disabled} value={value ?? ""} onChange={event => onChange(event.target.value ? event.target.value as BuildingGroup : undefined)}>
      <option value="">Automatic · {label}</option>{buildingGroups.map(group => <option value={group.id} key={group.id}>{group.label}</option>)}
    </select>
  </Field><p className="muted field-hint">{disabled ? "Category follows the linked component." : groupExamples[value ?? automatic]}</p></div>;
}
export function MaintenanceFields({ item, components, onChange, onAsk }: { item: Maintenance; components: Component[]; onChange: (item: Maintenance) => void; onAsk?: AskFieldHelp }) {
  return <>
    <div className="field-wide"><Text label="Work to be done" value={item.action} required onChange={action => onChange({ ...item, action })} /></div>
    <div className="field-wide"><ComponentSelect onAsk={onAsk} value={item.componentId} components={components} onChange={componentId => onChange(withMaintenanceComponent(item, componentId, components))} /></div>
    <NumberField label="Planned year" value={item.year} min={1900} max={2300} integer hint="You can also enter a past year to record previous maintenance." onChange={year => onChange({ ...item, year })} />
    <NumberField label="Estimated cost (€)" value={item.cost} onChange={cost => onChange({ ...item, cost })} />
    <OptionalFields title="More maintenance details">
      <NumberField label="Repeat every (years)" value={item.cycleYears} min={1} max={200} integer onChange={cycleYears => onChange({ ...item, cycleYears })} />
      <Text label="Source reference" value={item.source} onChange={source => onChange({ ...item, source })} />
    </OptionalFields>
  </>;
}
function Entry({ id, title, summary, icon, detailed, isNew, onRemove, children }: { id?: string; title: string; summary: ReactNode; icon: IconName; detailed: boolean; isNew: boolean; onRemove: () => void; children: ReactNode }) {
  const readOnly = useTaskReadOnly();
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
    <fieldset className="assessment-entry"><legend className="sr-only">{title}</legend><div className="assessment-fields">{children}</div><button className="quiet remove-entry action-danger" type="button" disabled={readOnly} onClick={onRemove} aria-label={"Remove " + title}>Remove entry</button></fieldset>
  </details>;
}

const tabs = ["Building", "Components", "Maintenance", "Energy", "Notes", "Extra properties"] as const;
const assessmentComponentSortOptions = componentSortOptions.filter(option => !option.value.startsWith("date-"));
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

export function BuildingAssessment({ completed = [], detail = "compact", assistant, onAskField }: { completed?: StepId[]; detail?: "compact" | "detailed"; assistant?: ReactNode | ((checks: ReactNode) => ReactNode); onAskField?: AskFieldHelp }) {
  const detailed = detail === "detailed";
  const { draft, setDraft, record, loading, saving, error, dirty, undo, redo, canUndo, canRedo, save, reload, discard, assessmentComplete, completeAssessment } = useAssessment();
  const [tab, setTab] = useState<Tab>("Building");
  const [listOpen, setListOpen] = useState(true);
  const [groupsOpen, setGroupsOpen] = useState(true);
  const [componentFilter, setComponentFilter] = useState<GroupFilter>("all");
  const [maintenanceFilter, setMaintenanceFilter] = useState<GroupFilter>("all");
  const [componentSort, setComponentSort] = useState<ComponentSort>("default");
  const [maintenanceSort, setMaintenanceSort] = useState<ComponentSort>("default");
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
    setListOpen(true);
    setTab(target.section);
    setGroupsOpen(true);
    setNewEntryId(null);
    if (target.section === "Components") setComponentFilter("all");
    setNavigation(current => ({ target, token: (current?.token ?? 0) + 1 }));
  }
  useEffect(() => { const navigate = (event: Event) => { const target = (event as CustomEvent).detail; if (target?.assessment) openCheck(target.assessment); }; window.addEventListener("open-task-target", navigate); return () => window.removeEventListener("open-task-target", navigate); }, []);
  function updateEnergyLabel(value: string) {
    if (assessmentComplete) return;
    setDraft(current => current && withEnergyLabel(current, value, crypto.randomUUID()));
  }
  function updateBuilding(patch: Partial<Assessment["building"]>) {
    if (assessmentComplete) return;
    setDraft((current) => current && ({ ...current, building: { ...current.building, ...patch } }));
  }
  function updateRow<K extends "components" | "maintenance" | "energy" | "notes" | "properties">(key: K, id: string, patch: Partial<Assessment[K][number]>) {
    if (assessmentComplete) return;
    setDraft((current) => current && ({ ...current, [key]: current[key].map((row) => row.id === id ? { ...row, ...patch } : row) }));
  }
  function add<K extends "components" | "maintenance" | "energy" | "notes" | "properties">(key: K, row: Assessment[K][number]) {
    if (assessmentComplete) return;
    setListOpen(true);
    setNewEntryId(row.id);
    setDraft((current) => current && ({ ...current, [key]: [...current[key], row] }));
  }
  function remove(key: "components" | "maintenance" | "energy" | "notes" | "properties", id: string) {
    if (assessmentComplete) return;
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
  const components = draft ? sortSummaryComponents(draft.components.filter(row => componentFilter === "all" || componentGroup(row) === componentFilter || row.id === newEntryId), [], componentSort) : [];
  const maintenance = draft ? sortMaintenanceRecords(draft.maintenance.filter(row => maintenanceFilter === "all" || maintenanceGroup(row, draft.components) === maintenanceFilter || row.id === newEntryId), draft.components, maintenanceSort) : [];
  const sortControl = (section: "Components" | "Maintenance") => <label className="record-sort">Sort {section.toLowerCase()}<select value={section === "Components" ? componentSort : maintenanceSort} onChange={event => (section === "Components" ? setComponentSort : setMaintenanceSort)(event.target.value as ComponentSort)}>{(section === "Components" ? assessmentComponentSortOptions : maintenanceSortOptions).map(option => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>;
  const activeGroup = tab === "Components" ? componentFilter : tab === "Maintenance" ? maintenanceFilter : "all";
  const activeGroupLabel = buildingGroups.find(group => group.id === activeGroup)?.label;
  return (
    <section id="assessment" className="view phase-view" data-phase="1" aria-labelledby="assessment-title">
      <TaskHeading assessment id="1.3" title="Assess the building" titleId="assessment-title" />
      {typeof assistant === "function" ? assistant(<AssessmentCompletion checks={checks} complete={assessmentComplete} dirty={dirty} saving={saving} onOpen={openCheck} />) : <>{assistant}<AssessmentCompletion checks={checks} complete={assessmentComplete} dirty={dirty} saving={saving} onOpen={openCheck} /></>}
      <MoreInformation title="Purpose and requirements of this step" preload={detailed}><StepExplanation id="1.3" /></MoreInformation>
      {draft && !loading && !assessmentComplete && <MjopIntake />}
      {loading && <p role="status">Loading building data…</p>}
      {error && <div className="card form-error" role="alert"><p>{error}</p><button className={draft ? "secondary action-danger" : "secondary"} type="button" onClick={() => void reload()}>{draft ? "Reload saved record and discard edits" : "Try loading again"}</button></div>}
      {draft && !loading && !assessmentComplete && <MjopImport detail={detail} onApplied={() => { setTab("Building"); requestAnimationFrame(() => { document.getElementById("building-record-tools")?.focus({ preventScroll: true }); }); }} />}
      {draft && b && !loading && <TaskEditScope readOnly={assessmentComplete}><form id="building-assessment-form" className="assessment-form" onInvalidCapture={(event) => { setListOpen(true); const parent = (event.target as HTMLElement).closest("details"); if (parent) parent.open = true; }} onSubmit={(event) => { event.preventDefault(); if (!assessmentComplete) void save(); }}>
        <fieldset className="assessment-editable" disabled={saving}><legend className="sr-only">Building assessment</legend>
        <div className="card assessment-layout">
          <nav className="assessment-tabs" aria-label="Building assessment sections">{tabs.map((name) => {
            const count = name === "Building" ? undefined : name === "Notes" ? visibleNotes.notes.length : name === "Extra properties" ? extraProperties.length : draft[name === "Components" ? "components" : name === "Maintenance" ? "maintenance" : "energy"].length;
            const grouped = name === "Components" || name === "Maintenance";
            return <Fragment key={name}><button type="button" aria-expanded={grouped ? tab === name && groupsOpen : undefined} className={tab === name ? "secondary selected" : "secondary"} aria-current={tab === name ? "true" : undefined} onClick={() => {
              if (grouped && tab === name) { setGroupsOpen(open => !open); return; }
              setGroupsOpen(true); setListOpen(true); setNewEntryId(null); setTab(name); if (name === "Components") setComponentFilter("all"); if (name === "Maintenance") setMaintenanceFilter("all"); }}><Icon name={sectionIcons[name]} /><span>{name}</span>{count !== undefined && <span className="count-badge">{count}</span>}{grouped && <Icon name="chevron" className="group-toggle" />}</button>
              {groupsOpen && tab === name && name === "Components" && <GroupNavigation section="Components" selected={componentFilter} total={draft.components.length} counts={groupCounts(draft.components, componentGroup)} onSelect={group => { setListOpen(true); setNewEntryId(null); setComponentFilter(group); }} />}
              {groupsOpen && tab === name && name === "Maintenance" && <GroupNavigation section="Maintenance" selected={maintenanceFilter} total={draft.maintenance.length} counts={groupCounts(draft.maintenance, row => maintenanceGroup(row, draft.components))} onSelect={group => { setListOpen(true); setNewEntryId(null); setMaintenanceFilter(group); }} />}
            </Fragment>;
          })}</nav>
          <section className="assessment-panel" aria-labelledby="assessment-panel-title">
            <h2 id="assessment-panel-title" className="section-title"><Icon name={activeGroupLabel ? buildingGroupIcons[activeGroup] : sectionIcons[tab]} />{tab}{activeGroupLabel && <span className="assessment-group-title">/ {activeGroupLabel}</span>}{(tab === "Components" || tab === "Maintenance") && <button className="quiet list-disclosure" type="button" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>{listOpen ? "Collapse list" : "Show list"}<Icon name="chevron" /></button>}</h2>
            {tab === "Building" && <>
              <div className="assessment-fields building-identity" id="assessment-building-identity">
                <Text label="Name" value={b.name} onChange={(name) => updateBuilding({ name })} />
                <Text label="City" value={b.city} onChange={(city) => updateBuilding({ city })} />
                <Text label="Address" value={b.address} onChange={(address) => updateBuilding({ address })} />
                <NumberField label="Construction year" min={1000} max={2200} integer value={b.constructionYear} onChange={(constructionYear) => updateBuilding({ constructionYear })} />
                <HeritageStatusField value={b.heritageStatus ?? "Unknown"} onChange={heritageStatus => updateBuilding({ heritageStatus })} />
                <NumberField label="Number of homes" min={1} max={100000} integer value={b.homes} onChange={(homes) => updateBuilding({ homes })} />
                <NumberField label="Usable floor area (m²)" value={b.floorAreaM2} onChange={(floorAreaM2) => updateBuilding({ floorAreaM2 })} />
                <EnergyLabelField assessment={draft} onChange={updateEnergyLabel} onReviewIndividual={() => setTab("Extra properties")} onAsk={onAskField} />
              </div>
              <details id="assessment-condition" key={detail + "assessment"} className="building-group"><summary><Icon name="note" /><span>{detailed ? "Assessment and sources" : "Condition assessment"}</span><span className="muted">{b.assessmentDate || "Date not recorded"}</span><Icon name="chevron" /></summary><div className="assessment-fields">
                <DateField label="Assessment date" value={b.assessmentDate} onChange={(assessmentDate) => updateBuilding({ assessmentDate })} />
                <OptionalFields title="Assessment source (optional)">
                <Text label="Assessment source" value={b.assessmentSource} onChange={(assessmentSource) => updateBuilding({ assessmentSource })} />
                </OptionalFields>
                <div className="field-wide"><Text label="Assessment summary (optional)" multiline value={b.summary} onChange={(summary) => updateBuilding({ summary })} /></div>
              </div></details>
              {!!buildingEvidence.length && <details className="building-group building-evidence"><summary><Icon name="note" /><span>Building sources (optional)</span><Icon name="chevron" /></summary>
                <div className="reading-body"><RecordList rows={buildingEvidence} detailed={detailed} label="Building sources" describe={r => r.text}>{r => <p key={r.id}><strong>{r.text}</strong><br />{r.source}</p>}</RecordList></div>
              </details>}
            </>}
            {tab === "Components" && <>
              <div hidden={!listOpen}><RecordList key={"components-" + detail + componentFilter + navigation?.token} initialRowId={newEntryId ?? navigation?.target.rowId} rows={components} detailed={detailed} label="Components" alwaysSearch toolbar={sortControl("Components")} describe={componentSearchText}>{(r) => <Entry id={"assessment-component-" + r.id} key={r.id + detail} title={r.name || "New component"} summary={<><span className="component-meta">{[buildingGroups.find(group => group.id === componentGroup(r))!.label, r.location].filter(Boolean).join(" · ")}</span>{" "}<ConditionBadge value={r.condition} inline /></>} icon={buildingGroupIcons[componentGroup(r)]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("components", r.id)}>
                <Text label="Component name" value={r.name} required onChange={(name) => updateRow("components", r.id, { name })} />
                <CategoryField value={r.group} automatic={componentGroup({ ...r, group: undefined })} onChange={group => updateRow("components", r.id, group ? withComponentCategory(r, group) : { group: undefined })} onAsk={onAskField} />
                <Text label="Location" value={r.location} onChange={(location) => updateRow("components", r.id, { location })} />
                <ConditionScoreField detailed={detailed} value={r.condition} onChange={(condition) => updateRow("components", r.id, { condition })} onHelp={onAskField ? () => onAskField(fieldHelpQuestion("condition", "Component: " + (r.name || "Unnamed") + (r.location ? " at " + r.location : "") + ". Current score: " + (r.condition ?? "Unknown") + ".")) : undefined} />
                <OptionalFields title="More component details">
                <NumberField label="Area (m²)" value={r.areaM2} onChange={(areaM2) => updateRow("components", r.id, { areaM2 })} />
                <Select label="Evidence status" value={r.status} options={evidenceStatuses} onChange={(status) => updateRow("components", r.id, { status })} />
                <Text label="Insulation or installation details" value={r.insulation} onChange={(insulation) => updateRow("components", r.id, { insulation })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("components", r.id, { source })} />
                <div className="field-wide"><Text label="Open checks and notes" multiline value={r.notes} onChange={(notes) => updateRow("components", r.id, { notes })} /></div>
                </OptionalFields>
              </Entry>}</RecordList></div>
              {!components.length && <p>{componentFilter === "all" ? "No components recorded yet." : "No components in this group. Choose All to see every component."}</p>}
              <button id="assessment-component-add" type="button" className="secondary" disabled={assessmentComplete || draft.components.length >= assessmentRecordLimits.components} onClick={() => add("components", newComponentInGroup(componentFilter, crypto.randomUUID()))}>Add component</button>
              <details className="step-about"><summary>How to record components</summary><p className="muted section-help">Add a separate entry for each roof, façade section or installation. Removing a component keeps its related notes and maintenance under the whole building.</p></details>
            </>}
            {tab === "Maintenance" && <>
              <div hidden={!listOpen}><RecordList key={"maintenance-" + detail + maintenanceFilter} initialRowId={newEntryId ?? undefined} rows={maintenance} detailed={detailed} label="Maintenance" alwaysSearch toolbar={sortControl("Maintenance")} describe={r => maintenanceSearchText(r, draft.components)}>{(r) => <Entry id={"assessment-maintenance-" + r.id} key={r.id + detail} title={r.action || "New maintenance item"} summary={["Applies to: " + (draft.components.find(component => component.id === r.componentId)?.name || "Whole building / unassigned"), r.year ?? "Year unknown", r.cost === null ? "Cost unknown" : euros.format(r.cost)].join(" · ")} icon={buildingGroupIcons[maintenanceGroup(r, draft.components)]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("maintenance", r.id)}>
                <MaintenanceFields item={r} components={draft.components} onAsk={onAskField} onChange={item => updateRow("maintenance", r.id, item)} />
              </Entry>}</RecordList></div>
              {!maintenance.length && <p>{maintenanceFilter === "all" ? "No maintenance items recorded yet." : "No maintenance items in this group. Choose All to see every item."}</p>}
              <button type="button" className="secondary" disabled={assessmentComplete || draft.maintenance.length >= assessmentRecordLimits.maintenance} onClick={() => add("maintenance", newMaintenanceInGroup(maintenanceFilter, crypto.randomUUID()))}>Add maintenance item</button>
            </>}
            {tab === "Energy" && <>
              <div className="assessment-fields"><EnergyLabelField assessment={draft} onChange={updateEnergyLabel} onReviewIndividual={() => setTab("Extra properties")} onAsk={onAskField} /></div>
              <details className="step-about"><summary>What counts as an energy record?</summary><p className="muted">For 1.3, complete at least one consumption record with its start and end dates and scope. Sources are optional. An energy label or advice text is separate from consumption.</p></details>
              <RecordList key={"energy-" + detail + navigation?.token} initialRowId={navigation?.target.rowId} rows={draft.energy} detailed={detailed} label="Energy" describe={(r) => [r.carrier,r.scope,r.periodStart,r.periodEnd].join(" ")}>{(r) => <Entry id={"assessment-energy-" + r.id} key={r.id + detail} title={r.carrier + " · " + r.scope} summary={(r.amount === null ? "Consumption unknown" : r.amount + " " + r.unit) + " · " + (r.periodStart || "Period unknown")} icon={sectionIcons["Energy"]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("energy", r.id)}>
                <Select label="Energy carrier" value={r.carrier} options={energyCarriers} onChange={(carrier) => updateRow("energy", r.id, { carrier, unit: r.unit === "m³" && carrier !== "Gas" ? "kWh" : r.unit })} />
                <Select label="Consumption scope" value={r.scope} options={energyScopes} onChange={(scope) => updateRow("energy", r.id, { scope })} />
                <NumberField label="Consumption" value={r.amount} onChange={(amount) => updateRow("energy", r.id, { amount })} />
                <Select label="Unit" value={r.unit} options={r.carrier === "Gas" ? ["m³", "kWh", "MWh"] : ["kWh", "MWh"]} onChange={(unit) => updateRow("energy", r.id, { unit })} onHelp={onAskField ? () => onAskField(fieldHelpQuestion("energy-unit", "Energy record: " + r.carrier + ", " + r.scope + ". Selected unit: " + r.unit + ". Consumption: " + (r.amount ?? "Unknown") + ". Period: " + (r.periodStart || "Unknown") + " to " + (r.periodEnd || "Unknown") + ".")) : undefined} />
                <DateField label="Period start" value={r.periodStart} onChange={(periodStart) => updateRow("energy", r.id, { periodStart })} />
                <DateField label="Period end" value={r.periodEnd} onChange={(periodEnd) => updateRow("energy", r.id, { periodEnd })} />
                <OptionalFields title="More energy record details">
                <Select label="Evidence status" value={r.status} options={evidenceStatuses} onChange={(status) => updateRow("energy", r.id, { status })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("energy", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!draft.energy.length && <p>No energy records available.</p>}
              <button id="assessment-energy-add" type="button" className="secondary" disabled={assessmentComplete || draft.energy.length >= assessmentRecordLimits.energy} onClick={() => add("energy", { id: crypto.randomUUID(), carrier: "Electricity", amount: null, unit: "kWh", periodStart: "", periodEnd: "", scope: "Communal installations", source: "", status: "To check" } satisfies EnergyRecord)}>Add energy record</button>
              <details key={detail + "advice"} className={detailed ? "building-group" : "optional-fields"}><summary><Icon name="energy" /><span>{detailed ? "Energy advice (optional)" : "More energy details"}</span><Icon name="chevron" /></summary><div className="assessment-fields">
                <div className="field-wide"><Text label="Available energy advice" multiline value={b.energyAdvice} onChange={(energyAdvice) => updateBuilding({ energyAdvice })} /></div>
                <Text label="Energy advice source" value={b.energyAdviceSource} onChange={(energyAdviceSource) => updateBuilding({ energyAdviceSource })} />
              </div></details>
            </>}
            {tab === "Notes" && <>
              <details className="step-about"><summary>What to include</summary><p>Record access restrictions, unusual details and questions that need an answer.</p></details>
              <RecordList key={"notes-" + detail} rows={visibleNotes.notes} detailed={detailed} label="Notes" describe={(r) => r.text}>{(r) => <Entry key={r.id + detail} title={r.text || "New note"} summary={draft.components.find((c) => c.id === r.componentId)?.name || "Whole building"} icon={sectionIcons["Notes"]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("notes", r.id)}>
                <ComponentSelect onAsk={onAskField} value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("notes", r.id, { componentId })} />
                <div className="field-wide"><Text label="Note" multiline required value={r.text} onChange={(text) => updateRow("notes", r.id, { text })} /></div>
                <OptionalFields title="More note details">
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("notes", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!visibleNotes.notes.length && <p>No building-specific notes yet.</p>}
              <button type="button" className="secondary" disabled={assessmentComplete || draft.notes.length >= assessmentRecordLimits.notes} onClick={() => add("notes", { id: crypto.randomUUID(), componentId: "", text: "", source: "" } satisfies BuildingNote)}>Add note</button>
            </>}
            {tab === "Extra properties" && <>
              <details className="step-about"><summary>Which properties can I add?</summary><p>Add a building-specific fact, such as a courtyard width or a special roof access arrangement.</p></details>
              <RecordList key={"properties-" + detail} rows={extraProperties} detailed={detailed} label="Extra properties" describe={(r) => [r.name,r.valueText,r.valueNumber,r.unit].join(" ")}>{(r) => <Entry key={r.id + detail} title={r.name || "New extra property"} summary={isEnergyRatingName(r.name) ? <><EnergyLabelBadge value={r.valueText ?? r.valueNumber} />{r.unit && " " + r.unit}</> : String(r.valueNumber ?? r.valueText ?? "Value unknown") + (r.unit ? " " + r.unit : "")} icon={sectionIcons["Extra properties"]} detailed={detailed} isNew={r.id === newEntryId} onRemove={() => remove("properties", r.id)}>
                <Text label="Property name" value={r.name} required onChange={(name) => updateRow("properties", r.id, { name })} />
                <ComponentSelect onAsk={onAskField} value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("properties", r.id, { componentId })} />
                <Select label="Value type" value={r.valueText === null ? "Number" : "Text"} options={["Text", "Number"] as const} onChange={(type) => updateRow("properties", r.id, type === "Text" ? { valueText: "", valueNumber: null, unit: "" } : { valueText: null, valueNumber: null })} />
                {r.valueText === null ? <NumberField label="Value" min={-1e12} value={r.valueNumber} onChange={(valueNumber) => updateRow("properties", r.id, { valueNumber })} /> : <Text label="Value" className={isEnergyRatingName(r.name) ? "rating-select rating-tone-" + energyTone(r.valueText) : undefined} required value={r.valueText} onChange={(valueText) => updateRow("properties", r.id, { valueText })} />}
                <Text label="Unit (if applicable)" value={r.unit} onChange={(unit) => updateRow("properties", r.id, { unit })} />
                <OptionalFields title="More property details">
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("properties", r.id, { source })} />
                </OptionalFields>
              </Entry>}</RecordList>
              {!extraProperties.length && <p>No extra properties yet.</p>}
              <button type="button" className="secondary" disabled={assessmentComplete || draft.properties.length >= assessmentRecordLimits.properties} onClick={() => add("properties", { id: crypto.randomUUID(), componentId: "", name: "", valueText: "", valueNumber: null, unit: "", source: "" } satisfies ExtraProperty)}>Add extra property</button>
            </>}
          </section>
        </div></fieldset>
      </form></TaskEditScope>}
      <TaskFooter id="building-record-tools" view="assessment" assessmentComplete={assessmentComplete} completed={completed} feedback={<TaskFeedback dirty={dirty} saving={saving} loading={loading} error={error} hint={dirty ? "Save or discard your changes before finishing this task." : !ready && !assessmentComplete ? "Complete the required building information to enable Complete 1.3." : ""} />}>
        <button type="submit" form="building-assessment-form" className="primary action-save" data-slot="save" disabled={!draft || loading || assessmentComplete || saving || !dirty} title={assessmentComplete ? "Choose Reopen this step to edit this task." : saving ? "Saving data." : !dirty ? "There are no unsaved changes." : "Save the building record."}><Icon name="save" />Save building data</button>
        <DraftEditControls dirty={dirty} saving={saving} loading={loading} locked={assessmentComplete} undo={undo} redo={redo} canUndo={canUndo} canRedo={canRedo} discard={discard} />
        <button type="button" className={assessmentComplete ? "primary action-danger" : "primary action-save"} data-slot="complete" disabled={!draft || loading || saving || dirty || (!assessmentComplete && !ready)} title={dirty ? "Save or discard your edits first." : !assessmentComplete && !ready ? "Fill in the required building information first." : undefined} onClick={() => void completeAssessment(!assessmentComplete)}>{assessmentComplete ? "Reopen this step" : "Complete 1.3"}</button>
      </TaskFooter>
    </section>
  );
}

const euros = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export { BuildingSummary as BuildingReview } from "./building-summary";
