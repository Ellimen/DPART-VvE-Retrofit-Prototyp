import type { RenovationScenario } from "./feasibility-model.ts";

export type ScenarioFilter = "all" | "checks" | "feasible";
export type ScenarioSort = "recorded" | "name" | "investment";

export function scenarioNeedsCheck(row: RenovationScenario) {
  return row.technicalStatus === "Not checked" || row.technicalStatus === "Needs specialist"
    || Boolean(row.specialistCheck.trim()) || row.costLow === null || row.costHigh === null
    || row.savingsLow === null || row.savingsHigh === null;
}

/** Display controls never change the saved order, preferred choice or data. */
export function scenarioView<T extends RenovationScenario>(rows: readonly T[], filter: ScenarioFilter, sort: ScenarioSort) {
  const visible = rows.filter(row => filter === "all" || (filter === "checks" ? scenarioNeedsCheck(row) : row.technicalStatus === "Feasible"));
  if (sort === "name") visible.sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
  if (sort === "investment") visible.sort((a, b) => (a.costLow ?? Infinity) - (b.costLow ?? Infinity));
  return visible;
}
