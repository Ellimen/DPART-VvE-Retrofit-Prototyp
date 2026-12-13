import type { Assessment, Maintenance } from "./assessment-model.ts";

export function maintenanceCostTotals(rows: Maintenance[]) {
  const priced = rows.filter(row => row.cost !== null);
  return { count: rows.length, pricedCount: priced.length, unknownCostCount: rows.length - priced.length, knownCost: priced.length ? priced.reduce((sum, row) => sum + row.cost!, 0) : null };
}

export function plannedMaintenanceCosts(rows: Maintenance[], fromYear: number) {
  const sorted = [...rows].sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity));
  const scheduled = sorted.filter(row => row.year !== null && row.year >= fromYear);
  return { scheduled, past: sorted.filter(row => row.year !== null && row.year < fromYear), undated: sorted.filter(row => row.year === null), ...maintenanceCostTotals(scheduled) };
}

/** Use explicit component links and recorded plan entries only; never project repeats. */
export function scenarioMaintenanceCosts(building: Assessment, componentIds: readonly string[], fromYear: number) {
  const ids = new Set(componentIds);
  const components = building.components.filter(component => ids.has(component.id)).map(component => ({ component, ...plannedMaintenanceCosts(building.maintenance.filter(row => row.componentId === component.id), fromYear) }));
  const linkedRows = components.flatMap(group => [...group.scheduled, ...group.past, ...group.undated]);
  return { components, missingComponentIds: [...ids].filter(id => !building.components.some(component => component.id === id)), ...plannedMaintenanceCosts(linkedRows, fromYear) };
}

export function maintenanceReferenceYear() {
  return Number(new Intl.DateTimeFormat("en", { timeZone: "Europe/Amsterdam", year: "numeric" }).format(new Date()));
}
