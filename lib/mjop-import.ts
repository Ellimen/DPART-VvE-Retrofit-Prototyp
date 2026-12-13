import { isEnergyRatingName, type RatingComparison, type RatingKind } from "./ratings.ts";
import { parseAssessment, type Assessment } from "./assessment-model.ts";
import { emptyBuildingRecord, factLabels, factSources, buildingFactConflicts, type ImportPreview, type BuildingFact, type FactSource } from "./mjop-schema.ts";

export type FieldComparison = { rating?: RatingKind; label: string; current: string; proposed: string; effect: "Add value" | "Fill empty" | "Replace" | "Keep current" | "Unchanged" | "Not provided" | "Append source" };
export type ImportCandidate = { rating?: RatingComparison; comparisons?: FieldComparison[]; outcome?: string; id: string; dependsOn?: string; section: string; title: string; proposed: string; existing: string; page: number; quote: string; selected: boolean; field?: BuildingFact["field"]; conflict?: boolean; sources?: FactSource[] };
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
  const remaining = checked.filter((current) => current !== id && !(selected && candidate?.field && candidates.some((r) => r.id === current && r.field === candidate.field)) && !(!selected && candidates.some(r => r.id === current && r.dependsOn === id)));
  return selected ? [...new Set([...remaining, id, ...(candidate?.dependsOn ? [candidate.dependsOn] : [])])] : remaining;
}

function componentMatch(a: Assessment, r: ImportPreview["extraction"]["components"][number]) {
  const matches = a.components.filter((c) => (c.kind === r.kind || c.kind === "Other" || r.kind === "Other") && norm(c.name) === norm(r.name) && norm(c.location) === norm(r.location));
  return matches.length === 1 ? matches[0] : undefined;
}

type ComparisonPolicy = "new" | "fill" | "keep" | "replace" | "append";
function compare(fields: [string, unknown, unknown, ComparisonPolicy?][], policy: ComparisonPolicy): FieldComparison[] {
  const missing = (value: unknown) => value === null || value === undefined || value === "";
  return fields.map(([label, current, proposed, override]) => {
    const mode = override ?? policy;
    const effect: FieldComparison["effect"] = mode === "new" ? missing(proposed) ? "Not provided" : "Add value"
      : missing(proposed) ? "Keep current"
      : current === proposed ? "Unchanged"
      : mode === "keep" ? "Keep current"
      : mode === "append" ? missing(current) ? "Fill empty" : "Append source"
      : mode === "fill" ? missing(current) ? "Fill empty" : "Keep current"
      : missing(current) ? "Fill empty" : "Replace";
    return { label, current: display(current), proposed: display(proposed), effect, ...(label === "Condition" ? { rating: "condition" as const } : {}) };
  });
}
const quantity = (value: number | null, unit: string) => value === null ? null : value + " " + unit;
function existingComponent(a: Assessment, preview: ImportPreview, index: number) {
  return componentMatch(a, preview.extraction.components[index]) ?? a.components.find(c => c.id === rowId(preview, "component", index));
}
function maintenanceMatch(a: Assessment, preview: ImportPreview, index: number, componentId: string) {
  const row = preview.extraction.maintenance[index];
  return a.maintenance.find(c => c.id === rowId(preview, "maintenance", index) || norm(c.action) === norm(row.action) && c.year === row.year && c.componentId === componentId);
}
function noteMatch(a: Assessment, preview: ImportPreview, index: number, componentId: string) {
  const row = preview.extraction.notes[index];
  return a.notes.find(c => c.id === rowId(preview, "note", index) || norm(c.text) === norm(row.text) && c.componentId === componentId);
}
function propertyMatch(a: Assessment, preview: ImportPreview, index: number, componentId: string) {
  const row = preview.extraction.properties[index];
  return a.properties.find(c => c.id === rowId(preview, "property", index) || matchesProperty(c, row) && c.componentId === componentId);
}

export function importCandidates(current: Assessment, preview: ImportPreview, fresh = false, _checked?: readonly string[]): ImportCandidate[] {
  const a = fresh ? emptyBuildingRecord(current) : current;
  const e = preview.extraction;
  // Selected dependent entries include their required new component, never an
  // accidental change of scope to the whole building.
  const reference = (key: string | null) => {
    const index = e.components.findIndex(c => c.key === key);
    if (index < 0) return "";
    return existingComponent(a, preview, index)?.id ?? rowId(preview, "component", index);
  };
  const dependency = (key: string | null) => {
    const index = e.components.findIndex(component => component.key === key);
    return index >= 0 && !existingComponent(a, preview, index) ? "components-" + index : undefined;
  };
  const componentLabel = (id: string) => a.components.find(c => c.id === id)?.name ?? e.components.find((_, i) => rowId(preview, "component", i) === id)?.name ?? "Whole building";
  const conflicts = new Set(buildingFactConflicts(e.facts).map((r) => r.field));
  const result: ImportCandidate[] = e.facts.map((r, i) => {
    const value = a.building[r.field], proposed = r.valueNumber ?? r.valueText;
    return { id: "facts-" + i, section: "Building", title: factLabels[r.field], proposed: display(proposed), existing: display(value), page: r.page, quote: r.quote, field: r.field, conflict: conflicts.has(r.field), sources: factSources(r), selected: !conflicts.has(r.field) && (fresh || value === null || value === "" || value === "Unknown"), comparisons: compare([[factLabels[r.field], value, proposed]], "replace"), outcome: value === proposed ? "Keeps the same value." : "Uses the PDF value for this building field when selected." };
  });
  e.components.forEach((r, i) => {
    const existing = existingComponent(a, preview, i);
    result.push({ id: "components-" + i, section: "Components", title: r.name, rating: { kind: "condition", before: existing?.condition ?? null, after: r.condition }, proposed: [r.kind, r.location, r.areaM2 === null ? "Area unknown" : r.areaM2 + " m²", r.condition === null ? "Condition unknown" : "Condition " + r.condition, r.insulation, r.notes].filter(Boolean).join(" · "),
      existing: existing ? [existing.name, existing.kind, existing.location, existing.areaM2 === null ? "Area not recorded" : existing.areaM2 + " m²", existing.condition === null ? "Condition not recorded" : "Condition " + existing.condition, existing.insulation, existing.notes].filter(Boolean).join(" · ") : "No matching component recorded.",
      outcome: existing ? "Fills empty fields only. Existing values stay; evidence status becomes To check." : "Adds a new component. Existing components stay unchanged. Matching uses name and location with compatible technical types, or the same import record.",
      comparisons: compare([["Name", existing?.name, r.name, existing ? "keep" : "new"], ["Type", existing?.kind, r.kind, existing ? "keep" : "new"], ["Location", existing?.location, r.location, existing ? "keep" : "new"], ["Area", quantity(existing?.areaM2 ?? null, "m²"), quantity(r.areaM2, "m²")], ["Condition", existing?.condition, r.condition], ["Insulation / installation", existing?.insulation, r.insulation], ["Notes", existing?.notes, r.notes], ["Evidence status", existing?.status, "To check", existing ? "replace" : "new"], ["Source reference", existing?.source, source(preview, r), !existing ? "new" : existing.source.includes(preview.document.filename + ", PDF p. " + r.page) ? "keep" : "append"]], existing ? "fill" : "new"),
      page: r.page, quote: r.quote, selected: !existing });
  });
  e.maintenance.forEach((r, i) => {
    const componentId = reference(r.componentKey), existing = maintenanceMatch(a, preview, i, componentId);
    result.push({ id: "maintenance-" + i, dependsOn: dependency(r.componentKey), section: "Maintenance", title: r.action, proposed: [componentLabel(componentId), r.year ?? "Year unknown", r.cost === null ? "Cost unknown" : "€" + r.cost + " · " + r.costBasis, r.cycleYears === null ? "" : "Cycle " + r.cycleYears + " years"].filter(Boolean).join(" · "),
      existing: existing ? [existing.action, componentLabel(existing.componentId), existing.year ?? "Year not recorded", existing.cost === null ? "Cost not recorded" : "€" + existing.cost, existing.cycleYears === null ? "" : "Cycle " + existing.cycleYears + " years"].filter(Boolean).join(" · ") : "No matching maintenance item recorded.",
      outcome: existing ? "Keeps the existing maintenance item, including its cost. Selecting this proposal does not replace it." : "Adds a new maintenance item. Existing items stay unchanged. Matching uses the action, year and component, or the same import record.",
      comparisons: compare([["Work", existing?.action, r.action], ["Applies to", existing ? componentLabel(existing.componentId) : undefined, componentLabel(componentId)], ["Planned year", existing?.year, r.year], ["Estimated cost", quantity(existing?.cost ?? null, "EUR"), quantity(r.cost, "EUR")], ["Repeat cycle", quantity(existing?.cycleYears ?? null, "years"), quantity(r.cycleYears, "years")], ["Source and cost basis", existing?.source, source(preview, r) + (r.cost === null ? "" : " · " + r.costBasis)]], existing ? "keep" : "new"), page: r.page, quote: r.quote, selected: !existing });
  });
  e.energy.forEach((r, i) => {
    const existing = a.energy.find(c => c.id === rowId(preview, "energy", i));
    result.push({ id: "energy-" + i, section: "Energy", title: r.carrier + " · " + r.scope, proposed: display(r.amount) + " " + r.unit + " · " + (r.periodStart || "Start unknown") + " to " + (r.periodEnd || "End unknown"),
      existing: existing ? [existing.carrier, existing.scope, display(existing.amount) + " " + existing.unit, existing.periodStart || "Start not recorded", existing.periodEnd || "End not recorded"].join(" · ") : "No previous record from this PDF entry. Other energy records stay unchanged.",
      outcome: existing ? "Keeps the already imported energy record." : "Adds a new energy record.",
      comparisons: compare([["Carrier", existing?.carrier, r.carrier], ["Scope", existing?.scope, r.scope], ["Consumption", existing?.amount, r.amount], ["Unit", existing?.unit, r.unit], ["Period start", existing?.periodStart, r.periodStart], ["Period end", existing?.periodEnd, r.periodEnd], ["Evidence status", existing?.status, "To check"], ["Source reference", existing?.source, source(preview, r)]], existing ? "keep" : "new"), page: r.page, quote: r.quote, selected: !existing });
  });
  e.notes.forEach((r, i) => {
    const componentId = reference(r.componentKey), existing = noteMatch(a, preview, i, componentId);
    result.push({ id: "notes-" + i, dependsOn: dependency(r.componentKey), section: "Notes", title: "Building note", proposed: r.text, existing: existing ? existing.text + " · " + componentLabel(existing.componentId) : "No matching note recorded for this component.", outcome: existing ? "Keeps the matching note." : "Adds a new note.", comparisons: compare([["Note", existing?.text, r.text], ["Applies to", existing ? componentLabel(existing.componentId) : undefined, componentLabel(componentId)], ["Source reference", existing?.source, source(preview, r)]], existing ? "keep" : "new"), page: r.page, quote: r.quote, selected: !existing });
  });
  e.properties.forEach((r, i) => {
    const componentId = reference(r.componentKey), existing = propertyMatch(a, preview, i, componentId);
    result.push({ id: "properties-" + i, dependsOn: dependency(r.componentKey), section: "Extra properties", title: r.name, ...(isEnergyRatingName(r.name) ? { rating: { kind: "energy" as const, before: existing?.valueText ?? null, after: r.valueText } } : {}), proposed: display(r.valueNumber ?? r.valueText) + (r.unit ? " " + r.unit : ""), existing: existing ? existing.name + ": " + display(existing.valueNumber ?? existing.valueText) + (existing.unit ? " " + existing.unit : "") + " · " + componentLabel(existing.componentId) : "No matching property recorded for this component.", outcome: existing ? "Keeps the existing property value." : "Adds a new property.", comparisons: compare([["Property", existing?.name, r.name], ["Value", existing ? existing.valueNumber ?? existing.valueText : undefined, r.valueNumber ?? r.valueText], ["Unit", existing?.unit, r.unit], ["Applies to", existing ? componentLabel(existing.componentId) : undefined, componentLabel(componentId)], ["Source reference", existing?.source, source(preview, r)]], existing ? "keep" : "new"), page: r.page, quote: r.quote, selected: !existing });
  });
  for (const candidate of result) if (candidate.rating?.kind === "energy") candidate.comparisons?.forEach(field => { if (field.label === "Value") field.rating = "energy"; });
  return result;
}

// Merge checked candidates and the new components required by their links.
// Missing PDF values never erase existing values.
export function applyMjopImport(current: Assessment, preview: ImportPreview, checked: readonly string[], fresh = false): Assessment {
  const a = fresh ? emptyBuildingRecord(current) : structuredClone(current);
  const candidates = importCandidates(current, preview, fresh);
  const selected = new Set(checked);
  for (const candidate of candidates) if (selected.has(candidate.id) && candidate.dependsOn) selected.add(candidate.dependsOn);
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
    const summary = sources.length === 1 ? chunks[0] : preview.document.filename + ", PDF p. " + [...new Set(sources.map((s) => s.page))].join(", ") + " — all source quotes in Building sources";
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
    const existing = existingComponent(a, preview, i);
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
    if (maintenanceMatch(a, preview, i, componentId)) return;
    a.maintenance.push({ id, componentId, action: r.action, year: r.year, cost: r.cost, cycleYears: r.cycleYears, source: source(preview, r) + (r.cost === null ? "" : " · " + r.costBasis) });
  });
  e.energy.forEach((r, i) => {
    const id = rowId(preview, "energy", i);
    if (!selected.has("energy-" + i) || a.energy.some((c) => c.id === id)) return;
    a.energy.push({ id, carrier: r.carrier, amount: r.amount, unit: r.unit, periodStart: r.periodStart, periodEnd: r.periodEnd, scope: r.scope, source: source(preview, r), status: "To check" });
  });
  e.notes.forEach((r, i) => {
    const id = rowId(preview, "note", i);
    if (!selected.has("notes-" + i) || noteMatch(a, preview, i, reference(r.componentKey))) return;
    a.notes.push({ id, componentId: reference(r.componentKey), text: r.text, source: source(preview, r) });
  });
  e.properties.forEach((r, i) => {
    const componentId = reference(r.componentKey), id = rowId(preview, "property", i);
    if (!selected.has("properties-" + i) || propertyMatch(a, preview, i, componentId)) return;
    a.properties.push({ id, componentId, name: r.name, valueText: r.valueText, valueNumber: r.valueNumber, unit: r.unit, source: source(preview, r) });
  });
  return parseAssessment(a);
}
