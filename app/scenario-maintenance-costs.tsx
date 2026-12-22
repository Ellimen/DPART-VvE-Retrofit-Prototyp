import { MoreInformation } from "./more-information";
import type { Assessment, Maintenance } from "../lib/assessment-model";
import { maintenanceReferenceYear, plannedMaintenanceCosts, scenarioMaintenanceCosts } from "../lib/scenario-maintenance";
import { Icon } from "./icons";
import { buildingReviewHref } from "../lib/building-review-navigation";

const money = (amount: number | null) => amount === null ? "Unknown" : new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);

function MaintenanceRows({ rows, detailed }: { rows: Maintenance[]; detailed: boolean }) {
  return <ul className="maintenance-cost-rows">{rows.map(row => <li key={row.id}><div><a className="maintenance-record-link" href={buildingReviewHref(row.componentId, row.id)} title="Open this maintenance entry in 2.1.1">{row.action || "Unnamed maintenance work"}</a>{row.source && <MoreInformation className="summary-source" title="Source" preload={detailed}><p>{row.source}</p></MoreInformation>}</div><span>{row.year ?? "Year unknown"}</span><span>{money(row.cost)}</span></li>)}</ul>;
}

function MaintenanceFilter({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return <label className="maintenance-work-filter"><input type="checkbox" checked={active} onChange={onToggle} />Only upcoming work</label>;
}

export function ScenarioMaintenanceCosts({ building, componentIds, detailed, upcomingOnly = !detailed, onToggleUpcoming, costBasis = "Additional investment", fromYear = maintenanceReferenceYear() }: { building: Assessment | null; componentIds: string[]; detailed: boolean; upcomingOnly?: boolean; onToggleUpcoming?: () => void; costBasis?: string; fromYear?: number }) {
  if (!building) return <p className="field-wide muted" role="status">Loading planned maintenance costs from 1.3.</p>;
  const costs = scenarioMaintenanceCosts(building, componentIds, fromYear);
  const unassigned = building.maintenance.some(row => !row.componentId && (!upcomingOnly || row.year !== null && row.year >= fromYear));
  return <details className="scenario-maintenance-costs field-wide" aria-label="Already planned maintenance for this scenario">
    <summary className="maintenance-cost-disclosure"><h3><Icon name="tool" />Already planned maintenance</h3><Icon name="chevron" /></summary><div className="maintenance-cost-content">
    <div className="maintenance-cost-heading">{costs.count > 0 && (costs.past.length > 0 || costs.undated.length > 0) && onToggleUpcoming ? <MaintenanceFilter active={upcomingOnly} onToggle={onToggleUpcoming} /> : detailed && <span className="muted">Saved in 1.3</span>}</div>
    {!costs.components.length ? <p>No recorded components linked. <a href="#feasibility-2">Link components in 2.1.2</a> to see their planned maintenance costs.</p> : <>
      {costs.count === 0 ? <p className="maintenance-empty">No upcoming maintenance work or costs were found for the components linked to this scenario.</p> : <>
        <div className="maintenance-cost-total"><span>Known scheduled costs from {fromYear} onwards</span><strong>{money(costs.knownCost)}</strong></div>
        <p className="muted">{costs.count} scheduled {costs.count === 1 ? "item" : "items"}{costs.unknownCostCount ? `; ${costs.unknownCostCount} without a recorded cost` : ""}{costs.undated.length ? `; ${costs.undated.length} undated and excluded from this total` : ""}.</p>
      </>}
      {costs.components.filter(group => group.scheduled.length > 0 || !upcomingOnly && (group.past.length > 0 || group.undated.length > 0)).map(group => <details className="maintenance-component-costs" key={group.component.id}><summary><span>{group.component.name || "Unnamed component"}{group.component.location && <small>{group.component.location}</small>}</span><span>{group.count ? money(group.knownCost) : "No dated future work recorded"}{group.unknownCostCount > 0 && <small>Unknown costs: {group.unknownCostCount}</small>}</span><Icon name="chevron" /></summary><div>
        {group.scheduled.length > 0 && <MaintenanceRows rows={group.scheduled} detailed={detailed} />}
        {!upcomingOnly && group.undated.length > 0 && <div><h4>Year unknown - not included in the future total</h4><MaintenanceRows rows={group.undated} detailed={detailed} /></div>}
        {!upcomingOnly && group.past.length > 0 && <details className="maintenance-past"><summary>Past planned entries ({group.past.length})</summary><MaintenanceRows rows={group.past} detailed={detailed} /></details>}
      </div></details>)}
    </>}
    {costs.missingComponentIds.length > 0 && <p className="muted">{costs.missingComponentIds.length} linked {costs.missingComponentIds.length === 1 ? "component is" : "components are"} no longer recorded. Review the links in 2.1.2.</p>}
    {costs.count > 0 && <>
      {unassigned && <p className="muted"><a href="#unassigned-maintenance-costs">Whole-building and unassigned work</a> is shown separately and is not included in these component totals.</p>}
      <p className="maintenance-cost-hint">{costBasis === "Additional investment" ? "Use this as a reference when estimating additional investment. Check which planned work this scenario would actually replace." : "Compare planned maintenance with the scenario budget. These costs are not automatically deducted."}</p>
      <details><summary>How totals are calculated</summary><p className="muted">Only recorded entries are shown, without projecting repeat cycles or adjusting prices. Maintenance totals are not automatically deducted from renovation estimates; timing and scope must match.</p></details>
    </>}
  </div></details>;
}

export function UnassignedMaintenanceCosts({ building, detailed, upcomingOnly = !detailed, onToggleUpcoming, fromYear = maintenanceReferenceYear() }: { building: Assessment | null; detailed: boolean; upcomingOnly?: boolean; onToggleUpcoming?: () => void; fromYear?: number }) {
  if (!building) return null;
  const costs = plannedMaintenanceCosts(building.maintenance.filter(row => !row.componentId), fromYear);
  const count = costs.scheduled.length + (upcomingOnly ? 0 : costs.undated.length + costs.past.length);
  if (!count) return null;
  return <details id="unassigned-maintenance-costs" className="unassigned-maintenance-costs"><summary>Whole-building / unassigned maintenance ({count})</summary>
    <p>These entries are not assigned to a scenario component and are excluded from its totals. <a href="#assessment">Review maintenance links in 1.3</a>.</p>
    {costs.scheduled.length > 0 && onToggleUpcoming && (costs.past.length > 0 || costs.undated.length > 0) && <MaintenanceFilter active={upcomingOnly} onToggle={onToggleUpcoming} />}
    {costs.scheduled.length > 0 && <><p>Known scheduled costs from {fromYear} onwards: {money(costs.knownCost)}{costs.unknownCostCount ? `; unknown costs: ${costs.unknownCostCount}` : ""}.</p><MaintenanceRows rows={costs.scheduled} detailed={detailed} /></>}
    {!upcomingOnly && costs.undated.length > 0 && <><h4>Year unknown - not included in the future total</h4><MaintenanceRows rows={costs.undated} detailed={detailed} /></>}
    {!upcomingOnly && costs.past.length > 0 && <details className="maintenance-past"><summary>Past planned entries ({costs.past.length})</summary><MaintenanceRows rows={costs.past} detailed={detailed} /></details>}
  </details>;
}
