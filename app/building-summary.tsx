"use client";
import { useAssessment } from "./assessment-state";
import { Icon, buildingGroupIcons } from "./icons";
import { buildingGroups, componentGroup } from "../lib/assessment-groups";
import { energyLabelState, isEnergyLabelProperty } from "../lib/energy-label";
import { componentReviewChecks, maintenanceByYear } from "../lib/building-summary";
import { splitAssessmentNotes } from "../lib/assessment-notes";
import type { Maintenance } from "../lib/assessment-model";

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const scores = ["Excellent", "Good", "Fair", "Moderate", "Poor", "Very poor"];
function MaintenanceSummary({ rows, detailed, year }: { rows: Maintenance[]; detailed: boolean; year: number }) {
  const groups = maintenanceByYear(rows, year);
  function list(items: Maintenance[]) {
    return <ul className="summary-work">{items.map(row => <li key={row.id}><span>{row.action || "Work not described"}</span><small>{row.year ?? "Year unknown"}{row.cost !== null && " · " + money.format(row.cost)}</small>{detailed && row.cycleYears !== null && <small>Repeat every {row.cycleYears} years</small>}{detailed && row.source && <details className="summary-source"><summary>Source</summary><p>{row.source}</p></details>}</li>)}</ul>;
  }
  return <div className="summary-maintenance">
    {!!groups.upcoming.length && <div><h4>Current and upcoming work</h4>{list(groups.upcoming)}</div>}
    {!!groups.past.length && <details><summary>Past planned work · {groups.past.length}</summary>{list(groups.past)}</details>}
    {!!groups.undated.length && <details><summary>Work without a planned year · {groups.undated.length}</summary>{list(groups.undated)}</details>}
    {!rows.length && <p className="muted">No maintenance recorded for this component.</p>}
  </div>;
}

export function BuildingSummary({ detail = "compact", year = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Amsterdam" }).format(new Date())) }: { detail?: "compact" | "detailed"; year?: number }) {
  const { record, loading, error, dirty, reload } = useAssessment();
  if (loading) return <p role="status">Loading the saved building summary.</p>;
  if (!record) return <div role="alert"><p>{error || "No building record available."}</p><button type="button" className="secondary" onClick={() => void reload()}>Try again</button></div>;
  const b = record.building, detailed = detail === "detailed";
  const notes = splitAssessmentNotes(record).notes;
  const buildingEvidence = splitAssessmentNotes(record).buildingEvidence;
  const buildingNotes = notes.filter(row => !row.componentId);
  const properties = record.properties.filter(row => energyLabelState(record).multiple || !isEnergyLabelProperty(row));
  const generalWork = record.maintenance.filter(row => !row.componentId || !record.components.some(component => component.id === row.componentId));
  return <div className="building-summary">
    <h2>Saved building summary</h2>
    {dirty && <p className="example-output">There are unsaved changes in 1.3. This summary shows the last saved record; save those changes before confirming the review.</p>}
    <dl className="building-facts"><div><dt>Building</dt><dd>{b.name || "Unknown"}</dd></div><div><dt>Location</dt><dd>{[b.address, b.city].filter(Boolean).join(", ") || "Unknown"}</dd></div><div><dt>Built</dt><dd>{b.constructionYear ?? "Unknown"}</dd></div><div><dt>Homes</dt><dd>{b.homes ?? "Unknown"}</dd></div><div><dt>Recorded energy label</dt><dd>{energyLabelState(record).display || "Unknown"}</dd></div>{(detailed || b.floorAreaM2 !== null) && <div><dt>Usable floor area</dt><dd>{b.floorAreaM2 === null ? "Unknown" : b.floorAreaM2 + " m²"}</dd></div>}</dl>
    <section className="summary-section"><h3>Building condition{b.assessmentDate && <small> · {b.assessmentDate}</small>}</h3><p>{b.summary || "No condition summary recorded."}</p>{detailed && b.assessmentSource && <details className="summary-source"><summary>Assessment source</summary><p>{b.assessmentSource}</p></details>}</section>
    <section className="summary-section"><h3>Energy</h3>{record.energy.length ? <ul className="summary-energy">{record.energy.map(row => <li key={row.id}><strong>{row.carrier} · {row.scope}</strong><span>{row.amount === null ? "Consumption unknown" : row.amount + " " + row.unit} · {row.periodStart || "Start unknown"} – {row.periodEnd || "End unknown"}</span>{detailed && row.source && <details className="summary-source"><summary>Source</summary><p>{row.source}</p></details>}</li>)}</ul> : <p>No energy consumption recorded.</p>}{b.energyAdvice && <p><strong>Energy advice: </strong>{b.energyAdvice}</p>}{detailed && b.energyAdviceSource && <details className="summary-source"><summary>Energy advice source</summary><p>{b.energyAdviceSource}</p></details>}</section>
    <section className="summary-section"><h3>Components and their maintenance</h3>{detailed && <p className="muted">Work is grouped by its planned year relative to {year}. A past year does not confirm that the work was completed.</p>}
      {record.components.map(component => {
        const group = componentGroup(component);
        const checks = [...componentReviewChecks(component), ...notes.filter(row => row.componentId === component.id).map(row => row.text)];
        return <article className="summary-component" key={component.id}><div className="summary-component-heading"><Icon name={buildingGroupIcons[group]} /><div><h4>{component.name || "Unnamed component"}</h4><p className="muted">{[buildingGroups.find(item => item.id === group)!.label, component.location].filter(Boolean).join(" · ")}{component.condition !== null && " · Condition " + component.condition + " · " + scores[component.condition - 1]}</p></div></div>
          {detailed && component.insulation && <p>{component.insulation}</p>}
          {!!checks.length && <div className="summary-checks"><strong>Information to check</strong><ul>{[...new Set(checks)].map((text, index) => <li key={index}>{text}</li>)}</ul></div>}
          <MaintenanceSummary rows={record.maintenance.filter(row => row.componentId === component.id)} detailed={detailed} year={year} />
          {detailed && component.source && <details className="summary-source"><summary>Component source</summary><p>{component.source}</p></details>}
          {detailed && notes.filter(row => row.componentId === component.id && row.source).map(row => <details className="summary-source" key={row.id}><summary>Note source</summary><p>{row.source}</p></details>)}
          {!!properties.filter(row => row.componentId === component.id).length && <details className="summary-extra"><summary>Other recorded values</summary><ul>{properties.filter(row => row.componentId === component.id).map(row => <li key={row.id}>{row.name}: {row.valueNumber ?? row.valueText ?? "Unknown"} {row.unit}{detailed && row.source && <small>{row.source}</small>}</li>)}</ul></details>}
        </article>;
      })}
      {!record.components.length && <p>No components recorded.</p>}
      {!!generalWork.length && <article className="summary-component"><h4>Whole-building maintenance</h4><MaintenanceSummary rows={generalWork} detailed={detailed} year={year} /></article>}
    </section>
    {(buildingNotes.length > 0 || properties.some(row => !row.componentId)) && <details className="summary-extra"><summary>Other building notes and values</summary><ul>{buildingNotes.map(row => <li key={row.id}>{row.text}{detailed && row.source && <small>{row.source}</small>}</li>)}{properties.filter(row => !row.componentId).map(row => <li key={row.id}>{row.name}: {row.valueNumber ?? row.valueText ?? "Unknown"} {row.unit}{detailed && row.source && <small>{row.source}</small>}</li>)}</ul></details>}
    {detailed && (buildingEvidence.length > 0 || b.maintenanceSource || b.maintenancePlan !== "Unknown") && <details className="summary-source"><summary>Building documents and sources</summary>{b.maintenancePlan !== "Unknown" && <p>Maintenance plan: {b.maintenancePlan}</p>}{b.maintenanceSource && <p>{b.maintenanceSource}</p>}{buildingEvidence.map(row => <p key={row.id}>{row.text}{row.source && " · " + row.source}</p>)}</details>}
  </div>;
}
