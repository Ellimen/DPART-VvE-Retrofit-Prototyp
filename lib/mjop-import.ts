import { parseAssessment, type Assessment } from "./assessment-model.ts";
import { emptyBuildingRecord, factLabels, factSources, buildingFactConflicts, type ImportPreview, type BuildingFact, type FactSource } from "./mjop-schema.ts";

export type ImportCandidate = { id: string; section: string; title: string; proposed: string; existing: string; page: number; quote: string; selected: boolean; field?: BuildingFact["field"]; conflict?: boolean; sources?: FactSource[] };
const norm = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const display = (value: unknown) => value === null || value === "" || value === undefined ? "Not recorded" : String(value);
const rowId = (preview: ImportPreview, group: string, index: number) => "mjop-" + preview.document.sha256.slice(0, 16) + "-" + group + "-" + index;
const source = (preview: ImportPreview, row: { page: number; quote: string }) => preview.document.filename + ", PDF p. " + row.page + " — " + row.quote;
const matchesProperty = (a: { name: string; valueText: string | null }, b: { name: string; valueText: string | null }) => norm(a.name) === norm(b.name) && (norm(b.name) !== "document / plan description" && !norm(b.name).endsWith(" (original text, review required)") || norm(a.valueText ?? "") === norm(b.valueText ?? ""));

function factSourceChunks(preview: ImportPreview, fact: BuildingFact): string[] {
  const chunks: string[] = [];
  for (const evidence of factSources(fact)) {
    const text = source(preview, evidence), last = chunks.at(-1);
    if (last && last.length + 1 + text.length <= 4000) chunks[chunks.length - 1] = last + "\n" + text;
    else chunks.push(text);
  }
  return chunks;
}

export function toggleImportCandidate(checked: string[], candidates: ImportCandidate[], id: string, selected: boolean): string[] {
  const candidate = candidates.find((r) => r.id === id);
  const remaining = checked.filter((current) => current !== id && !(selected && candidate?.field && candidates.some((r) => r.id === current && r.field === candidate.field)));
  return selected ? [...remaining, id] : remaining;
}

function componentMatch(a: Assessment, r: ImportPreview["extraction"]["components"][number]) {
  return a.components.find((c) => c.kind === r.kind && norm(c.name) === norm(r.name) && norm(c.location) === norm(r.location));
}

export function importCandidates(current: Assessment, preview: ImportPreview, fresh = false): ImportCandidate[] {
  const a = fresh ? emptyBuildingRecord(current) : current;
  const e = preview.extraction;
  const conflicts = new Set(buildingFactConflicts(e.facts).map((r) => r.field));
  const result: ImportCandidate[] = e.facts.map((r, i) => {
    const value = a.building[r.field];
    return { id: "facts-" + i, section: "Building", title: factLabels[r.field], proposed: display(r.valueNumber ?? r.valueText), existing: display(value), page: r.page, quote: r.quote, field: r.field, conflict: conflicts.has(r.field), sources: factSources(r), selected: !conflicts.has(r.field) && (fresh || value === null || value === "" || value === "Unknown") };
  });
  e.components.forEach((r, i) => {
    const existing = componentMatch(a, r) ?? a.components.find((c) => c.id === rowId(preview, "component", i));
    result.push({ id: "components-" + i, section: "Components", title: r.name, proposed: [r.kind, r.location, r.areaM2 === null ? "Area unknown" : r.areaM2 + " m²", r.condition === null ? "Condition unknown" : "Condition " + r.condition, r.insulation, r.notes].filter(Boolean).join(" · "), existing: existing ? "Existing component: " + existing.name + ". Only empty fields will be filled." : "New component", page: r.page, quote: r.quote, selected: !existing });
  });
  e.maintenance.forEach((r, i) => result.push({ id: "maintenance-" + i, section: "Maintenance", title: r.action, proposed: [r.year ?? "Year unknown", r.cost === null ? "Cost unknown" : "€" + r.cost + " · " + r.costBasis, r.cycleYears === null ? "" : "Cycle " + r.cycleYears + " years"].filter(Boolean).join(" · "), existing: a.maintenance.some((c) => c.id === rowId(preview, "maintenance", i) || norm(c.action) === norm(r.action) && c.year === r.year) ? "A matching action and year already exist; an existing entry will be kept." : "New maintenance item", page: r.page, quote: r.quote, selected: !a.maintenance.some((c) => c.id === rowId(preview, "maintenance", i) || norm(c.action) === norm(r.action) && c.year === r.year) }));
  e.energy.forEach((r, i) => result.push({ id: "energy-" + i, section: "Energy", title: r.carrier + " · " + r.scope, proposed: display(r.amount) + " " + r.unit + " · " + (r.periodStart || "Start unknown") + " to " + (r.periodEnd || "End unknown"), existing: a.energy.some((c) => c.id === rowId(preview, "energy", i)) ? "Already imported" : "New energy record", page: r.page, quote: r.quote, selected: !a.energy.some((c) => c.id === rowId(preview, "energy", i)) }));
  e.notes.forEach((r, i) => result.push({ id: "notes-" + i, section: "Notes", title: "Building note", proposed: r.text, existing: a.notes.some((c) => c.id === rowId(preview, "note", i) || norm(c.text) === norm(r.text)) ? "A matching note already exists" : "New note", page: r.page, quote: r.quote, selected: !a.notes.some((c) => c.id === rowId(preview, "note", i) || norm(c.text) === norm(r.text)) }));
  e.properties.forEach((r, i) => result.push({ id: "properties-" + i, section: "Extra properties", title: r.name, proposed: display(r.valueNumber ?? r.valueText) + (r.unit ? " " + r.unit : ""), existing: a.properties.some((c) => c.id === rowId(preview, "property", i) || matchesProperty(c, r)) ? "A matching property already exists; its value will be kept" : "New property", page: r.page, quote: r.quote, selected: !a.properties.some((c) => c.id === rowId(preview, "property", i) || matchesProperty(c, r)) }));
  return result;
}

// Merge only checked candidates. Missing PDF values never erase existing values.
export function applyMjopImport(current: Assessment, preview: ImportPreview, checked: readonly string[], fresh = false): Assessment {
  const a = fresh ? emptyBuildingRecord(current) : structuredClone(current);
  const selected = new Set(checked);
  const e = preview.extraction;
  const selectedFields = new Set<string>();
  e.facts.forEach((fact, i) => {
    if (!selected.has("facts-" + i)) return;
    if (selectedFields.has(fact.field)) throw new Error("Choose only one value for " + factLabels[fact.field] + " before applying the selection.");
    selectedFields.add(fact.field);
  });
  const componentIds = new Map<string, string>();
  e.facts.forEach((r, i) => {
    if (!selected.has("facts-" + i)) return;
    Object.assign(a.building, { [r.field]: r.valueNumber ?? r.valueText });
    const sources = factSources(r), chunks = factSourceChunks(preview, r);
    const summary = sources.length === 1 ? chunks[0] : preview.document.filename + ", PDF p. " + [...new Set(sources.map((s) => s.page))].join(", ") + " — all source quotes in Notes";
    if (r.field === "summary" || r.field === "assessmentDate") a.building.assessmentSource = summary;
    if (r.field === "maintenancePlan") a.building.maintenanceSource = summary;
    if (r.field === "energyAdvice") a.building.energyAdviceSource = summary;
    // Keep provenance for identity and other fields without adding JSON columns.
    const description = factLabels[r.field] + ": " + display(r.valueNumber ?? r.valueText);
    chunks.forEach((chunk, j) => {
      const text = description.length <= 4000 ? description : "Source for " + factLabels[r.field];
      if (a.notes.some((note) => note.componentId === "" && note.text === text && note.source === chunk)) return;
      const base = rowId(preview, "fact", i) + (j ? "-source-" + j : "");
      let id = base, suffix = 1;
      while (a.notes.some((note) => note.id === id)) id = base + "-" + suffix++;
      a.notes.push({ id, componentId: "", text, source: chunk });
    });
  });
  e.components.forEach((r, i) => {
    const existing = componentMatch(a, r) ?? a.components.find((c) => c.id === rowId(preview, "component", i));
    if (existing) componentIds.set(r.key, existing.id);
    if (!selected.has("components-" + i)) return;
    if (existing) {
      existing.areaM2 ??= r.areaM2; existing.condition ??= r.condition;
      existing.insulation ||= r.insulation; existing.notes ||= r.notes;
      existing.status = "To check";
      if (!existing.source) existing.source = source(preview, r);
      else if (!existing.source.includes(preview.document.filename + ", PDF p. " + r.page)) existing.source = (existing.source + "; imported missing fields from " + source(preview, r)).slice(0, 4000);
    } else {
      const id = rowId(preview, "component", i);
      a.components.push({ id, name: r.name, kind: r.kind, location: r.location, areaM2: r.areaM2, condition: r.condition, insulation: r.insulation, notes: r.notes, source: source(preview, r), status: "To check" });
      componentIds.set(r.key, id);
    }
  });
  const reference = (key: string | null) => key ? componentIds.get(key) ?? "" : "";
  e.maintenance.forEach((r, i) => {
    if (!selected.has("maintenance-" + i)) return;
    const componentId = reference(r.componentKey), id = rowId(preview, "maintenance", i);
    if (a.maintenance.some((c) => c.id === id || norm(c.action) === norm(r.action) && c.year === r.year && c.componentId === componentId)) return;
    a.maintenance.push({ id, componentId, action: r.action, year: r.year, cost: r.cost, cycleYears: r.cycleYears, source: source(preview, r) + (r.cost === null ? "" : " · " + r.costBasis) });
  });
  e.energy.forEach((r, i) => {
    const id = rowId(preview, "energy", i);
    if (!selected.has("energy-" + i) || a.energy.some((c) => c.id === id)) return;
    a.energy.push({ id, carrier: r.carrier, amount: r.amount, unit: r.unit, periodStart: r.periodStart, periodEnd: r.periodEnd, scope: r.scope, source: source(preview, r), status: "To check" });
  });
  e.notes.forEach((r, i) => {
    const id = rowId(preview, "note", i);
    if (!selected.has("notes-" + i) || a.notes.some((c) => c.id === id || norm(c.text) === norm(r.text))) return;
    a.notes.push({ id, componentId: reference(r.componentKey), text: r.text, source: source(preview, r) });
  });
  e.properties.forEach((r, i) => {
    const componentId = reference(r.componentKey), id = rowId(preview, "property", i);
    if (!selected.has("properties-" + i) || a.properties.some((c) => c.id === id || matchesProperty(c, r) && c.componentId === componentId)) return;
    a.properties.push({ id, componentId, name: r.name, valueText: r.valueText, valueNumber: r.valueNumber, unit: r.unit, source: source(preview, r) });
  });
  return parseAssessment(a);
}
