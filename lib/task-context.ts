import { missingAssessmentInfo, type Assessment } from "./assessment-model.ts";
import { splitAssessmentNotes } from "./assessment-notes.ts";
import { energyLabelState } from "./energy-label.ts";
import { assessmentReadiness } from "./assessment-readiness.ts";

export const noOpenTasks = "No to-dos open for this step.";

/** A bounded snapshot for guidance; never marks a step complete or saves data. */
export function taskSnapshot(record: Assessment) {
  const building = Object.fromEntries(Object.entries(record.building).filter(([field]) => field !== "id").map(([field, value]) => [field, typeof value === "string" ? value.slice(0, 500) : value]));
  const gaps = [...missingAssessmentInfo(record)];
  if (!record.building.address) gaps.unshift("Building address is missing.");
  if (record.building.constructionYear === null) gaps.unshift("Construction year is unknown.");
  if (record.building.homes === null) gaps.unshift("Number of homes is unknown.");
  if (record.building.floorAreaM2 === null) gaps.push("Usable floor area is unknown.");
  return {
    building: { ...building, recordedEnergyLabel: energyLabelState(record).display || null }, gaps: gaps.slice(0, 20), gapCount: gaps.length, completionChecks: assessmentReadiness(record),
    counts: { components: record.components.length, maintenance: record.maintenance.length, energy: record.energy.length, notes: splitAssessmentNotes(record).notes.length, properties: record.properties.length },
    components: record.components.slice(0, 12).map(row => ({ name: row.name, kind: row.kind, condition: row.condition, insulation: row.insulation.slice(0, 300), status: row.status, source: row.source.slice(0, 200) })),
    energy: record.energy.slice(0, 6),
    maintenance: record.maintenance.slice(0, 6).map(row => ({ action: row.action, year: row.year, source: row.source.slice(0, 200) })),
    properties: record.properties.slice(0, 12).map(row => ({ name: row.name, valueText: row.valueText?.slice(0, 200) ?? null, valueNumber: row.valueNumber, unit: row.unit })),
  };
}
export function draftTaskSummary(record: Assessment | null) {
  return record ? JSON.stringify(taskSnapshot(record)).slice(0, 12000) : "";
}
