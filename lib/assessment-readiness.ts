import type { Assessment } from "./assessment-model.ts";

export function assessmentReadiness(a: Assessment) {
  const b = a.building;
  return [
    { label: "Building name, address and city", done: Boolean(b.name.trim() && b.address.trim() && b.city.trim()) },
    { label: "Construction year and number of homes", done: b.constructionYear !== null && b.homes !== null },
    { label: "Dated condition assessment with a source", done: Boolean(b.summary.trim() && b.assessmentDate && b.assessmentSource.trim()) },
    { label: "At least one building component with a source", done: a.components.some(c => c.name.trim() && c.source.trim()) },
    { label: "Maintenance plan availability checked", done: b.maintenancePlan !== "Unknown" && Boolean(b.maintenanceSource.trim()) },
    { label: "Energy use with period, scope and source", done: a.energy.some(e => e.amount !== null && e.periodStart && e.periodEnd && e.source.trim()) },
  ];
}
