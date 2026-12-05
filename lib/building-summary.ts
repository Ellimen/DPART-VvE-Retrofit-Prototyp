import type { Maintenance, Component } from "./assessment-model.ts";

/** Planning dates do not establish that work has actually been completed. */
export function maintenanceByYear(rows: Maintenance[], year: number) {
  const sorted = [...rows].sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity));
  return {
    past: sorted.filter(row => row.year !== null && row.year < year),
    upcoming: sorted.filter(row => row.year !== null && row.year >= year),
    undated: sorted.filter(row => row.year === null),
  };
}

export function componentReviewChecks(component: Component) {
  return [
    ...(!component.name.trim() ? ["Component name is missing."] : []),
    ...(component.condition === null ? ["Condition score is unknown."] : []),
    ...(component.status === "To check" ? ["The recorded details still need verification."] : []),
    ...(component.notes.trim() ? [component.notes.trim()] : []),
  ];
}
