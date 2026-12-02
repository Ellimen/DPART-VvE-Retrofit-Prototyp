"use client";

import { useState, type ReactNode } from "react";
import {
  componentKinds, energyCarriers, energyScopes, evidenceStatuses, missingAssessmentInfo,
  type Assessment, type Component, type Maintenance, type EnergyRecord, type BuildingNote, type ExtraProperty,
} from "../lib/assessment-model";
import { useAssessment } from "./assessment-state";
import { MjopImport } from "./mjop-import";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="assessment-field"><span>{label}</span>{children}</label>;
}
function Text({ label, value, onChange, required = false, multiline = false }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; multiline?: boolean }) {
  return <Field label={label}>{multiline
    ? <textarea value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={4000} rows={3} />
    : <input value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={label === "Name" ? 200 : 300} />}</Field>;
}
function NumberField({ label, value, onChange, min = 0, max = 1e12, integer = false }: { label: string; value: number | null; onChange: (value: number | null) => void; min?: number; max?: number; integer?: boolean }) {
  return <Field label={label}><input type="number" min={min} max={max} step={integer ? 1 : "any"} value={value ?? ""} placeholder="Unknown" onChange={(e) => onChange(e.target.value === "" ? null : e.target.valueAsNumber)} /></Field>;
}
function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  return <Field label={label}><select value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((option) => <option key={option}>{option}</option>)}</select></Field>;
}
function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <Field label={label}><input type="date" value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
function ComponentSelect({ value, components, onChange }: { value: string; components: Component[]; onChange: (value: string) => void }) {
  return <Field label="Applies to"><select value={value} onChange={(e) => onChange(e.target.value)}><option value="">Whole building</option>{components.map((c) => <option value={c.id} key={c.id}>{c.name || "Unnamed component"}</option>)}</select></Field>;
}
function Entry({ title, onRemove, children }: { title: string; onRemove: () => void; children: ReactNode }) {
  return <fieldset className="assessment-entry"><legend>{title}</legend><div className="assessment-fields">{children}</div><button className="quiet remove-entry" type="button" onClick={onRemove} aria-label={"Remove " + title}>Remove entry</button></fieldset>;
}

const tabs = ["Building", "Components", "Maintenance", "Energy", "Notes", "Extra properties"] as const;
type Tab = typeof tabs[number];

export function BuildingAssessment() {
  const { draft, setDraft, record, loading, saving, error, savedMessage, dirty, save, reload, discard } = useAssessment();
  const [tab, setTab] = useState<Tab>("Building");
  function updateBuilding(patch: Partial<Assessment["building"]>) {
    setDraft((current) => current && ({ ...current, building: { ...current.building, ...patch } }));
  }
  function updateRow<K extends "components" | "maintenance" | "energy" | "notes" | "properties">(key: K, id: string, patch: Partial<Assessment[K][number]>) {
    setDraft((current) => current && ({ ...current, [key]: current[key].map((row) => row.id === id ? { ...row, ...patch } : row) }));
  }
  function add<K extends "components" | "maintenance" | "energy" | "notes" | "properties">(key: K, row: Assessment[K][number]) {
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

  const b = draft?.building;
  return (
    <section id="assessment" className="view" aria-labelledby="assessment-title">
      <div className="breadcrumb"><a href="#workflow">Project workflow</a><span aria-hidden="true">/</span><span>Phase 1 · Onboarding</span></div>
      <div className="view-heading"><div><p className="eyebrow">1.3 · BUILDING RECORD</p><h1 id="assessment-title" tabIndex={-1}>Assess the building</h1><p className="subtitle">Record the building’s condition, maintenance and energy use. Step 2.1.1 uses your saved information.</p></div><span className="status">{record?.building.isExample ? "Example starting record" : "Building record"}</span></div>
      {loading && <p role="status">Loading building data…</p>}
      {error && <div className="card form-error" role="alert"><p>{error}</p><button className="secondary" type="button" onClick={() => void reload()}>{draft ? "Reload saved record and discard edits" : "Try loading again"}</button></div>}
      {draft && !loading && <MjopImport onApplied={() => setTab("Building")} />}
      {draft && b && !loading && <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="assessment-toolbar card"><div><strong>{b.name || "Building record"}</strong><p className="muted" role="status" aria-live="polite">{saving ? "Saving…" : dirty ? "Unsaved changes — retained while you move between steps" : savedMessage || (b.updatedAt ? "Last saved " + new Date(b.updatedAt).toLocaleString("en-GB") : "Fictional example data. Edit and save to start your record.")}</p></div><div className="assessment-buttons"><button type="submit" className="primary" disabled={saving || !dirty}>Save building data</button>{dirty && <button className="secondary" type="button" disabled={saving} onClick={discard}>Discard edits</button>}<a className="secondary" href="#feasibility-1">Review in 2.1.1</a></div></div>
        <fieldset className="assessment-editable" disabled={saving}>
          <nav className="assessment-tabs" aria-label="Building assessment sections">{tabs.map((name) => <button key={name} type="button" className={tab === name ? "secondary selected" : "secondary"} aria-current={tab === name ? "true" : undefined} onClick={() => setTab(name)}>{name}</button>)}</nav>
          <section className="card assessment-panel" aria-labelledby="assessment-panel-title">
            <h2 id="assessment-panel-title">{tab}</h2>
            <p className="muted">Leave unknown values empty. Add a document name and page or another source reference where available.</p>
            {tab === "Building" && <div className="assessment-fields">
              <Text label="Name" value={b.name} required onChange={(name) => updateBuilding({ name })} />
              <Text label="City" value={b.city} onChange={(city) => updateBuilding({ city })} />
              <Text label="Address" value={b.address} onChange={(address) => updateBuilding({ address })} />
              <NumberField label="Construction year" min={1000} max={2200} integer value={b.constructionYear} onChange={(constructionYear) => updateBuilding({ constructionYear })} />
              <NumberField label="Number of homes" min={1} max={100000} integer value={b.homes} onChange={(homes) => updateBuilding({ homes })} />
              <NumberField label="Usable floor area (m²)" value={b.floorAreaM2} onChange={(floorAreaM2) => updateBuilding({ floorAreaM2 })} />
              <DateField label="Assessment date" value={b.assessmentDate} onChange={(assessmentDate) => updateBuilding({ assessmentDate })} />
              <Text label="Assessment source" value={b.assessmentSource} onChange={(assessmentSource) => updateBuilding({ assessmentSource })} />
              <div className="field-wide"><Text label="Assessment summary" multiline value={b.summary} onChange={(summary) => updateBuilding({ summary })} /></div>
              <Select label="Available maintenance plan" value={b.maintenancePlan} options={["MJOP", "DMJOP", "Not available", "Unknown"] as const} onChange={(maintenancePlan) => updateBuilding({ maintenancePlan })} />
              <Text label="Maintenance plan source" value={b.maintenanceSource} onChange={(maintenanceSource) => updateBuilding({ maintenanceSource })} />
              <div className="field-wide"><Text label="Available energy advice" multiline value={b.energyAdvice} onChange={(energyAdvice) => updateBuilding({ energyAdvice })} /></div>
              <Text label="Energy advice source" value={b.energyAdviceSource} onChange={(energyAdviceSource) => updateBuilding({ energyAdviceSource })} />
            </div>}
            {tab === "Components" && <>
              {draft.components.map((r, i) => <Entry key={r.id} title={"Component " + (i + 1)} onRemove={() => remove("components", r.id)}>
                <Text label="Component name" value={r.name} required onChange={(name) => updateRow("components", r.id, { name })} />
                <Select label="Component type" value={r.kind} options={componentKinds} onChange={(kind) => updateRow("components", r.id, { kind })} />
                <Text label="Location" value={r.location} onChange={(location) => updateRow("components", r.id, { location })} />
                <NumberField label="Area (m²)" value={r.areaM2} onChange={(areaM2) => updateRow("components", r.id, { areaM2 })} />
                <NumberField label="Condition score (1–6)" min={1} max={6} integer value={r.condition} onChange={(condition) => updateRow("components", r.id, { condition })} />
                <Select label="Evidence status" value={r.status} options={evidenceStatuses} onChange={(status) => updateRow("components", r.id, { status })} />
                <Text label="Insulation or installation details" value={r.insulation} onChange={(insulation) => updateRow("components", r.id, { insulation })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("components", r.id, { source })} />
                <div className="field-wide"><Text label="Open checks and notes" multiline value={r.notes} onChange={(notes) => updateRow("components", r.id, { notes })} /></div>
              </Entry>)}
              {!draft.components.length && <p>No components recorded yet.</p>}
              <button type="button" className="secondary" disabled={draft.components.length >= 100} onClick={() => add("components", { id: crypto.randomUUID(), name: "", kind: "Other", location: "", areaM2: null, condition: null, insulation: "", source: "", status: "To check", notes: "" } satisfies Component)}>Add component</button>
              <p className="muted section-help">Add a separate entry for each roof, façade section or installation. Condition: 1 = excellent; 6 = very poor. Removing a component keeps its related notes and maintenance under the whole building.</p>
            </>}
            {tab === "Maintenance" && <>
              <p>Use the existing MJOP or DMJOP. A DMJOP is optional at this stage.</p>
              {draft.maintenance.map((r, i) => <Entry key={r.id} title={"Maintenance item " + (i + 1)} onRemove={() => remove("maintenance", r.id)}>
                <Text label="Work to be done" value={r.action} required onChange={(action) => updateRow("maintenance", r.id, { action })} />
                <ComponentSelect value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("maintenance", r.id, { componentId })} />
                <NumberField label="Planned year" value={r.year} min={1900} max={2300} integer onChange={(year) => updateRow("maintenance", r.id, { year })} />
                <NumberField label="Estimated cost (€)" value={r.cost} onChange={(cost) => updateRow("maintenance", r.id, { cost })} />
                <NumberField label="Repeat every (years)" value={r.cycleYears} min={1} max={200} integer onChange={(cycleYears) => updateRow("maintenance", r.id, { cycleYears })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("maintenance", r.id, { source })} />
              </Entry>)}
              {!draft.maintenance.length && <p>No maintenance items recorded yet.</p>}
              <button type="button" className="secondary" disabled={draft.maintenance.length >= 100} onClick={() => add("maintenance", { id: crypto.randomUUID(), componentId: "", action: "", year: null, cost: null, cycleYears: null, source: "" } satisfies Maintenance)}>Add maintenance item</button>
            </>}
            {tab === "Energy" && <>
              {draft.energy.map((r, i) => <Entry key={r.id} title={"Energy record " + (i + 1)} onRemove={() => remove("energy", r.id)}>
                <Select label="Energy carrier" value={r.carrier} options={energyCarriers} onChange={(carrier) => updateRow("energy", r.id, { carrier, unit: r.unit === "m³" && carrier !== "Gas" ? "kWh" : r.unit })} />
                <Select label="Consumption scope" value={r.scope} options={energyScopes} onChange={(scope) => updateRow("energy", r.id, { scope })} />
                <NumberField label="Consumption" value={r.amount} onChange={(amount) => updateRow("energy", r.id, { amount })} />
                <Select label="Unit" value={r.unit} options={r.carrier === "Gas" ? ["m³", "kWh", "MWh"] : ["kWh", "MWh"]} onChange={(unit) => updateRow("energy", r.id, { unit })} />
                <DateField label="Period start" value={r.periodStart} onChange={(periodStart) => updateRow("energy", r.id, { periodStart })} />
                <DateField label="Period end" value={r.periodEnd} onChange={(periodEnd) => updateRow("energy", r.id, { periodEnd })} />
                <Select label="Evidence status" value={r.status} options={evidenceStatuses} onChange={(status) => updateRow("energy", r.id, { status })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("energy", r.id, { source })} />
              </Entry>)}
              {!draft.energy.length && <p>No energy records available.</p>}
              <button type="button" className="secondary" disabled={draft.energy.length >= 100} onClick={() => add("energy", { id: crypto.randomUUID(), carrier: "Electricity", amount: null, unit: "kWh", periodStart: "", periodEnd: "", scope: "Communal installations", source: "", status: "To check" } satisfies EnergyRecord)}>Add energy record</button>
            </>}
            {tab === "Notes" && <>
              <p>Record access restrictions, unusual details and questions that need an answer.</p>
              {draft.notes.map((r, i) => <Entry key={r.id} title={"Note " + (i + 1)} onRemove={() => remove("notes", r.id)}>
                <ComponentSelect value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("notes", r.id, { componentId })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("notes", r.id, { source })} />
                <div className="field-wide"><Text label="Note" multiline required value={r.text} onChange={(text) => updateRow("notes", r.id, { text })} /></div>
              </Entry>)}
              {!draft.notes.length && <p>No building-specific notes yet.</p>}
              <button type="button" className="secondary" disabled={draft.notes.length >= 100} onClick={() => add("notes", { id: crypto.randomUUID(), componentId: "", text: "", source: "" } satisfies BuildingNote)}>Add note</button>
            </>}
            {tab === "Extra properties" && <>
              <p>Add a building-specific fact, such as a courtyard width or a special roof access arrangement.</p>
              {draft.properties.map((r, i) => <Entry key={r.id} title={"Extra property " + (i + 1)} onRemove={() => remove("properties", r.id)}>
                <Text label="Property name" value={r.name} required onChange={(name) => updateRow("properties", r.id, { name })} />
                <ComponentSelect value={r.componentId} components={draft.components} onChange={(componentId) => updateRow("properties", r.id, { componentId })} />
                <Select label="Value type" value={r.valueText === null ? "Number" : "Text"} options={["Text", "Number"] as const} onChange={(type) => updateRow("properties", r.id, type === "Text" ? { valueText: "", valueNumber: null, unit: "" } : { valueText: null, valueNumber: null })} />
                {r.valueText === null ? <NumberField label="Value" min={-1e12} value={r.valueNumber} onChange={(valueNumber) => updateRow("properties", r.id, { valueNumber })} /> : <Text label="Value" required value={r.valueText} onChange={(valueText) => updateRow("properties", r.id, { valueText })} />}
                <Text label="Unit (if applicable)" value={r.unit} onChange={(unit) => updateRow("properties", r.id, { unit })} />
                <Text label="Source reference" value={r.source} onChange={(source) => updateRow("properties", r.id, { source })} />
              </Entry>)}
              {!draft.properties.length && <p>No extra properties yet.</p>}
              <button type="button" className="secondary" disabled={draft.properties.length >= 100} onClick={() => add("properties", { id: crypto.randomUUID(), componentId: "", name: "", valueText: "", valueNumber: null, unit: "", source: "" } satisfies ExtraProperty)}>Add extra property</button>
            </>}
          </section>
        </fieldset>
      </form>}
    </section>
  );
}

const euros = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export function BuildingReview() {
  const { record, loading, error, dirty, reload } = useAssessment();
  if (loading) return <p role="status">Loading the saved 1.3 building record…</p>;
  if (!record) return <div role="alert"><p>{error || "No building record available."}</p><button type="button" className="secondary" onClick={() => void reload()}>Try again</button></div>;
  const b = record.building;
  const gaps = missingAssessmentInfo(record);
  const componentName = (id: string) => record.components.find((c) => c.id === id)?.name ?? "Whole building";
  return <>
    <div className="record-summary-heading"><p>Review the saved record from <a href="#assessment">1.3 Assess the building</a>, the existing MJOP or DMJOP and any available energy advice.</p><a className="secondary" href="#assessment">Edit building data</a></div>
    {dirty && <p className="example-output">There are unsaved changes in 1.3. This review shows the last saved record.</p>}
    <dl className="building-facts"><div><dt>Building</dt><dd>{b.name}</dd></div><div><dt>Location</dt><dd>{[b.address, b.city].filter(Boolean).join(", ") || "Unknown"}</dd></div><div><dt>Built</dt><dd>{b.constructionYear ?? "Unknown"}</dd></div><div><dt>Homes</dt><dd>{b.homes ?? "Unknown"}</dd></div><div><dt>Usable floor area</dt><dd>{b.floorAreaM2 === null ? "Unknown" : b.floorAreaM2 + " m²"}</dd></div><div><dt>Assessment date</dt><dd>{b.assessmentDate || "Unknown"}</dd></div></dl>
    <dl className="evidence-list"><div><dt>Building assessment</dt><dd>{b.summary || "Not yet recorded"}</dd><dd className="muted">Source · {b.assessmentSource || "Not supplied"}</dd></div><div><dt>Maintenance plan · {b.maintenancePlan}</dt><dd>{b.maintenanceSource || "No source supplied"}</dd></div><div><dt>Energy advice</dt><dd>{b.energyAdvice || "Not yet available"}</dd><dd className="muted">Source · {b.energyAdviceSource || "Not supplied"}</dd></div></dl>
    <h3>Components and installations</h3>
    {!record.components.length ? <p className="muted">None recorded.</p> : <dl className="evidence-list">{record.components.map((r) => <div key={r.id}><dt>{r.name} <span className="status">{r.status}</span></dt><dd>{r.kind}{r.location && " · " + r.location} · Area: {r.areaM2 === null ? "unknown" : r.areaM2 + " m²"} · Condition: {r.condition ?? "unknown"}</dd>{r.insulation && <dd>{r.insulation}</dd>}{r.notes && <dd><strong>Open checks.</strong> {r.notes}</dd>}<dd className="muted">Source · {r.source || "Not supplied"}</dd></div>)}</dl>}
    <h3>Planned maintenance</h3>
    {!record.maintenance.length ? <p className="muted">None recorded.</p> : <dl className="evidence-list">{record.maintenance.map((r) => <div key={r.id}><dt>{r.action}</dt><dd>{componentName(r.componentId)} · {r.year ?? "Year unknown"} · {r.cost === null ? "Cost unknown" : euros.format(r.cost)}{r.cycleYears !== null && " · Repeats every " + r.cycleYears + " years"}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div>)}</dl>}
    <h3>Energy records</h3>
    {!record.energy.length ? <p className="muted">None recorded.</p> : <dl className="evidence-list">{record.energy.map((r) => <div key={r.id}><dt>{r.carrier} · {r.scope}</dt><dd>{r.amount === null ? "Consumption unknown" : r.amount + " " + r.unit} · {r.periodStart || "Start unknown"} to {r.periodEnd || "End unknown"} · {r.status}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div>)}</dl>}
    <h3>Building-specific information</h3>
    {!record.notes.length && !record.properties.length && <p className="muted">No notes or extra properties recorded.</p>}
    <dl className="evidence-list">{record.notes.map((r) => <div key={r.id}><dt>{componentName(r.componentId)}</dt><dd>{r.text}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div>)}{record.properties.map((r) => <div key={r.id}><dt>{r.name} · {componentName(r.componentId)}</dt><dd>{r.valueNumber ?? r.valueText}{r.unit && " " + r.unit}</dd><dd className="muted">Source · {r.source || "Not supplied"}</dd></div>)}</dl>
    <aside className="example-output"><h3>Missing information and open checks</h3>{gaps.length ? <ul>{gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul> : <p>No gaps detected in the basic checklist. Review the technical content with your advisor.</p>}</aside>
  </>;
}
