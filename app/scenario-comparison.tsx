"use client";

import { useEffect, useState, type ReactNode } from "react";
import { comparisonRows, type FeasibilityData } from "../lib/feasibility-model";
import { scenarioNeedsCheck, scenarioView, type ScenarioFilter, type ScenarioSort } from "../lib/scenario-view";
import { scenarioMaintenanceCosts, maintenanceReferenceYear } from "../lib/scenario-maintenance";
import type { Assessment } from "../lib/assessment-model";
import { Icon } from "./icons";

const number = (value: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
const range = (low: number | null, high: number | null, unit: string) => low === null || high === null ? "Not estimated" : `${number(low)}–${number(high)} ${unit}`;

export function ScenarioComparison({ data, building, detailed }: { data: FeasibilityData; building: Assessment | null; detailed: boolean }) {
  const [filter, setFilter] = useState<ScenarioFilter>("all");
  const [sort, setSort] = useState<ScenarioSort>("recorded");
  const [extra, setExtra] = useState<boolean | null>(null);
  useEffect(() => setExtra(null), [detailed]);
  const mixedBasis = new Set(data.scenarios.filter(row => row.costLow !== null || row.costHigh !== null).map(row => row.costBasis)).size > 1;
  const activeSort = mixedBasis && sort === "investment" ? "recorded" : sort;
  const rows = scenarioView(comparisonRows(data), filter, activeSort);
  const showDetails = extra ?? detailed;
  const year = maintenanceReferenceYear();
  const matrixRow = (title: string, value: (row: typeof rows[number]) => ReactNode) => <tr key={title}><th scope="row">{title}</th>{rows.map(row => <td key={row.id}>{value(row)}</td>)}</tr>;

  return <section className="scenario-comparison" aria-label="Compare renovation scenarios">
    <div className="comparison-heading"><div><p className="eyebrow">Same criteria, side by side</p><h3>Compare scenarios</h3></div><button className="secondary" type="button" aria-pressed={showDetails} onClick={() => setExtra(!showDetails)}>{showDetails ? "Key figures only" : "Show supporting details"}</button></div>
    <div className="comparison-controls"><label>Show<select value={filter} onChange={event => setFilter(event.target.value as ScenarioFilter)}><option value="all">All scenarios</option><option value="checks">Scenarios with open checks</option><option value="feasible">Marked feasible</option></select></label><label>Sort by<select value={activeSort} onChange={event => setSort(event.target.value as ScenarioSort)}><option value="recorded">Recorded order</option><option value="name">Scenario name</option><option value="investment" disabled={mixedBasis}>Lowest investment estimate</option></select></label><span className="filter-count" role="status">{rows.length} of {data.scenarios.length} scenarios</span>{(filter !== "all" || sort !== "recorded") && <button className="quiet" type="button" onClick={() => { setFilter("all"); setSort("recorded"); }}>Reset comparison view</button>}</div>
    {mixedBasis && <p className="comparison-warning" role="status">Investment figures use different cost bases. Align total and additional investment before sorting by cost or comparing amounts.</p>}
    {rows.length ? <div className="table-wrap" role="region" aria-label="Scenario comparison" tabIndex={0}><table className="comparison-table scenario-matrix" style={{ minWidth: Math.max(600, 185 + rows.length * 220) }}><caption className="sr-only">Renovation scenarios by criterion. Estimates do not select a preferred option.</caption><thead><tr><th scope="col">Criterion</th>{rows.map(row => <th scope="col" key={row.id}>{row.title || "Unnamed scenario"}{row.id === data.selectedScenarioId && <span className="scenario-status done"><Icon name="check" />Proposed for further study</span>}</th>)}</tr></thead><tbody>
      {matrixRow("Technical status", row => <span className={"scenario-status " + (row.technicalStatus === "Feasible" ? "done" : row.technicalStatus === "Not feasible" ? "blocked" : "needs-check")}>{row.technicalStatus}</span>)}
      {matrixRow("Investment estimate", row => <><strong>{range(row.costLow, row.costHigh, "EUR")}</strong><small className="cost-basis-label">{row.costBasis}</small></>)}
      {matrixRow("Annual energy benefit", row => <><strong>{range(row.savingsLow, row.savingsHigh, "kWh/year")}</strong><small className="cost-basis-label">{row.benefitType}</small></>)}
      {matrixRow("Open points", row => <><span>{row.specialistCheck || (scenarioNeedsCheck(row) ? "Check missing estimates or technical information." : "No open technical checks recorded.")}</span>{row.estimateNote && <details className="comparison-source"><summary>Estimate assumptions</summary><p>{row.estimateNote}</p></details>}</>)}
      {matrixRow("Sources", row => row.source ? <details className="comparison-source"><summary><Icon name="note" />View source reference</summary><p>{row.source}</p></details> : <span className="missing-value">Source not recorded</span>)}
      {showDetails && <>
        {matrixRow("Measures and scope", row => row.measures || "Not recorded")}
        {matrixRow("Technical finding", row => row.technicalFinding || "Not recorded")}
        {matrixRow("Share of energy baseline", row => <>{range(row.lowPercent, row.highPercent, "%")}{data.baselineScope && <small className="cost-basis-label">{data.baselineScope}</small>}</>)}
        {matrixRow("Linked planned maintenance", row => {
          if (!building || !row.componentIds.length) return "No recorded components linked";
          const costs = scenarioMaintenanceCosts(building, row.componentIds, year);
          return <>{costs.knownCost === null ? "No priced upcoming work recorded" : `${number(costs.knownCost)} EUR`}<small className="cost-basis-label">From {year}; {costs.unknownCostCount} unknown costs. Not deducted from the investment.</small></>;
        })}
      </>}
    </tbody></table></div> : <p className="empty-results">No scenarios match this filter. <button className="quiet" type="button" onClick={() => setFilter("all")}>Show all scenarios</button></p>}
  </section>;
}
