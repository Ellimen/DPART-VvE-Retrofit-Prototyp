import type { Maintenance, Component } from "./assessment-model.ts";

export const componentSortOptions = [
  { value: "default", label: "Default order" },
  { value: "date-asc", label: "Maintenance year (oldest first)" },
  { value: "date-desc", label: "Maintenance year (newest first)" },
  { value: "condition-desc", label: "Condition (worst first)" },
  { value: "condition-asc", label: "Condition (best first)" },
  { value: "name-asc", label: "Name (A–Z)" },
  { value: "name-desc", label: "Name (Z–A)" },
] as const;
export type ComponentSort = typeof componentSortOptions[number]["value"];

export const maintenanceSortOptions = componentSortOptions.map(option => ({ value: option.value, label: option.label.replace("Name", "Work title").replace("Condition", "Component condition") }));

export function sortMaintenanceRecords(rows: Maintenance[], components: Component[], order: ComponentSort): Maintenance[] {
  if (order === "default") return [...rows];
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  const conditions = new Map(components.map(component => [component.id, component.condition]));
  const compare = (a: number | null, b: number | null, descending: boolean) => a === null ? b === null ? 0 : 1 : b === null ? -1 : descending ? b - a : a - b;
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const result = order.startsWith("name-") ? collator.compare(a.row.action, b.row.action) * (order === "name-desc" ? -1 : 1)
      : order.startsWith("condition-") ? compare(conditions.get(a.row.componentId) ?? null, conditions.get(b.row.componentId) ?? null, order === "condition-desc")
      : compare(a.row.year, b.row.year, order === "date-desc");
    return result || a.index - b.index;
  }).map(item => item.row);
}

/** Sort a copy; undated work/unknown conditions remain last in either direction. */
export function sortSummaryComponents(components: Component[], maintenance: Maintenance[], order: ComponentSort): Component[] {
  if (order === "default") return [...components];
  const years = new Map<string, number[]>();
  for (const row of maintenance) if (row.componentId && row.year !== null) {
    const values = years.get(row.componentId) ?? []; values.push(row.year); years.set(row.componentId, values);
  }
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  const compare = (a: number | null, b: number | null, descending: boolean) => a === null ? b === null ? 0 : 1 : b === null ? -1 : descending ? b - a : a - b;
  return components.map((row, index) => ({ row, index })).sort((a, b) => {
    let result = 0;
    if (order.startsWith("name-")) result = collator.compare(a.row.name, b.row.name) * (order === "name-desc" ? -1 : 1);
    else if (order.startsWith("condition-")) result = compare(a.row.condition, b.row.condition, order === "condition-desc");
    else {
      const year = (id: string) => { const values = years.get(id); return values?.length ? order === "date-desc" ? Math.max(...values) : Math.min(...values) : null; };
      result = compare(year(a.row.id), year(b.row.id), order === "date-desc");
    }
    return result || a.index - b.index;
  }).map(item => item.row);
}

export function maintenanceHeadline(rows: Maintenance[], year: number) {
  const groups = maintenanceByYear(rows, year);
  if (groups.upcoming.length) return "Next planned work: " + groups.upcoming[0].year + " · " + groups.upcoming.length + (groups.upcoming.length === 1 ? " upcoming item" : " upcoming items");
  if (groups.past.length) return "Latest past planned year: " + groups.past.at(-1)!.year;
  return rows.length ? "Maintenance recorded · year unknown" : "No maintenance recorded";
}

export function maintenanceCalendarYear() {
  return Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Amsterdam" }).format(new Date()));
}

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
