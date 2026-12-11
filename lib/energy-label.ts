import type { Assessment, ExtraProperty } from "./assessment-model.ts";

export const energyLabels = ["A++++", "A+++", "A++", "A+", "A", "B", "C", "D", "E", "F", "G"] as const;
const aliases = new Set(["energylabel", "energielabel", "energieklasse", "energyclass", "energielabelklasse", "epclabel"]);
export function isEnergyLabelProperty(row: ExtraProperty) {
  return row.componentId === "" && aliases.has(row.name.toLocaleLowerCase().replace(/[^a-z]/g, ""));
}
export function energyLabelState(a: Assessment) {
  const rows = a.properties.filter(isEnergyLabelProperty);
  const values = [...new Set(rows.map(row => {
    const text = row.valueText?.trim() ?? "";
    return energyLabels.some(label => label === text.toUpperCase()) ? text.toUpperCase() : text;
  }).filter(Boolean))];
  const multiple = rows.length > 1;
  return { rows, multiple, value: values.length > 1 ? "" : values[0] ?? "", display: values.length > 1 ? "Multiple labels recorded" : values[0] ?? "" };
}
/** Reuse existing imported data and preserve its metadata; never infer a class. */
export function withEnergyLabel(a: Assessment, value: string, id: string): Assessment {
  if (value && !energyLabels.some(label => label === value)) throw Error("Choose a recorded energy label.");
  const state = energyLabelState(a);
  if (state.multiple) throw Error("Edit the individual labels in Extra properties.");
  const existing = state.rows[0];
  const other = a.properties.filter(row => row.id !== existing?.id);
  if (!value) return { ...a, properties: other };
  const property: ExtraProperty = existing
    ? { ...existing, valueText: value, valueNumber: null }
    : { id, componentId: "", name: "Energy label", valueText: value, valueNumber: null, unit: "", source: "" };
  return { ...a, properties: existing ? a.properties.map(row => row.id === existing.id ? property : row) : [...a.properties, property] };
}
