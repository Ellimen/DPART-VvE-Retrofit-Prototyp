import { importRecordLimits } from "./record-limits.ts";
import * as z from "zod";
import { componentKinds, energyCarriers, energyScopes, type Assessment } from "./assessment-model.ts";
import { parseDocumentDate } from "./document-dates.ts";

export const maxPdfBytes = 10 * 1024 * 1024;
export const maxPdfPages = 80;
export const factFields = ["name", "city", "address", "constructionYear", "homes", "floorAreaM2", "assessmentDate", "summary", "maintenancePlan", "energyAdvice"] as const;
const numericFactFields = ["constructionYear", "homes", "floorAreaM2"] as const;
const textFactFields = ["summary", "maintenancePlan", "energyAdvice"] as const;
export const factLabels: Record<typeof factFields[number], string> = {
  name: "Building name", city: "City", address: "Address", constructionYear: "Construction year", homes: "Number of homes", floorAreaM2: "Usable floor area (m²)",
  assessmentDate: "Assessment date", summary: "Building condition summary", maintenancePlan: "Multi-year maintenance plan (MJOP)", energyAdvice: "Existing energy advice",
};
const text = z.string().max(4000);
const shortText = z.string().max(300);
const nullableNumber = z.number().finite().min(0).max(1e12).nullable();
const requiredText = (max: number) => z.string().min(1).max(max).regex(/^[\s\S]*\S[\s\S]*$/);
const evidence = { page: z.number().int().min(1).max(maxPdfPages), quote: requiredText(240) };
const componentKey = requiredText(80);
const componentIdentity = z.strictObject({ name: requiredText(200), kind: z.enum(componentKinds), location: shortText });
const modelDate = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const factSchema = z.strictObject({ field: z.enum(factFields), valueText: text.nullable(), valueNumber: nullableNumber, ...evidence });
const factWithSourcesSchema = factSchema.extend({ sources: z.array(z.strictObject(evidence)).min(1).max(200).optional() });
const propertySchema = z.strictObject({ componentKey: componentKey.nullable(), name: requiredText(200), valueText: text.nullable(), valueNumber: z.number().finite().min(-1e12).max(1e12).nullable(), unit: z.string().max(50), ...evidence });

// Shared definitions keep provider output and runtime validation in agreement.
export const mjopExtractionSchema = z.strictObject({
  facts: z.array(factWithSourcesSchema).max(importRecordLimits.facts),
  components: z.array(z.strictObject({
    key: componentKey, name: requiredText(200), kind: z.enum(componentKinds), location: shortText,
    areaM2: nullableNumber, condition: z.number().int().min(1).max(6).nullable(), insulation: text, notes: text, ...evidence,
  })).max(importRecordLimits.components),
  maintenance: z.array(z.strictObject({
    componentKey: componentKey.nullable(), action: requiredText(300), year: z.number().int().min(1900).max(2300).nullable(),
    componentIdentity: componentIdentity.nullable().optional(),
    cost: nullableNumber, costBasis: z.enum(["Including VAT", "Excluding VAT", "Unspecified"]), cycleYears: z.number().int().min(1).max(200).nullable(), ...evidence,
  })).max(importRecordLimits.maintenance),
  energy: z.array(z.strictObject({
    carrier: z.enum(energyCarriers), amount: nullableNumber, unit: z.enum(["kWh", "MWh", "m³"]),
    periodStart: z.string().max(100), periodEnd: z.string().max(100), scope: z.enum(energyScopes), ...evidence,
  })).max(importRecordLimits.energy),
  notes: z.array(z.strictObject({ componentKey: componentKey.nullable(), text: requiredText(4000), ...evidence })).max(importRecordLimits.notes),
  properties: z.array(propertySchema).max(importRecordLimits.properties),
  warnings: z.array(z.string().min(1).max(500)).max(30),
});

// Tell constrained generation which value slot belongs to each fact, rather
// than permitting contradictory pairs and only rejecting them afterwards.
// The runtime schema stays broad enough to diagnose older/nonconforming replies
// and to normalize supported document/plan descriptions without losing evidence.
export const mjopModelSchema = mjopExtractionSchema.extend({
  maintenance: z.array(mjopExtractionSchema.shape.maintenance.element.extend({ componentIdentity: componentIdentity.nullable() })).max(importRecordLimits.maintenance),
  facts: z.array(z.union([
    factSchema.extend({ field: z.enum(textFactFields), valueText: requiredText(4000), valueNumber: z.null() }),
    factSchema.extend({ field: z.enum(["name", "city"]), valueText: requiredText(200), valueNumber: z.null() }),
    factSchema.extend({ field: z.literal("address"), valueText: requiredText(300), valueNumber: z.null() }),
    factSchema.extend({ field: z.literal("assessmentDate"), valueText: modelDate, valueNumber: z.null() }),
    factSchema.extend({ field: z.literal("constructionYear"), valueText: z.null(), valueNumber: z.number().int().min(1000).max(2200) }),
    factSchema.extend({ field: z.literal("homes"), valueText: z.null(), valueNumber: z.number().int().min(1).max(100000) }),
    factSchema.extend({ field: z.literal("floorAreaM2"), valueText: z.null(), valueNumber: nullableNumber.unwrap() }),
  ])).max(30),
  properties: z.array(z.union([
    propertySchema.extend({ valueText: requiredText(4000), valueNumber: z.null() }),
    propertySchema.extend({ valueText: z.null(), valueNumber: propertySchema.shape.valueNumber.unwrap() }),
  ])).max(100),
  energy: z.array(z.union([
    mjopExtractionSchema.shape.energy.element.extend({ carrier: z.literal("Gas"), periodStart: z.union([z.literal(""), modelDate]), periodEnd: z.union([z.literal(""), modelDate]) }),
    mjopExtractionSchema.shape.energy.element.extend({ carrier: z.enum(["Electricity", "Heat"]), unit: z.enum(["kWh", "MWh"]), periodStart: z.union([z.literal(""), modelDate]), periodEnd: z.union([z.literal(""), modelDate]) }),
  ])).max(100),
});

export type MjopExtraction = z.infer<typeof mjopExtractionSchema>;
export type BuildingFact = MjopExtraction["facts"][number];
export type FactSource = { page: number; quote: string };

export function factSources(fact: BuildingFact): FactSource[] {
  const result: FactSource[] = [];
  for (const source of [{ page: fact.page, quote: fact.quote }, ...(fact.sources ?? [])]) {
    if (!result.some((r) => r.page === source.page && r.quote === source.quote)) result.push({ ...source });
  }
  return result;
}

function factValueKey(fact: BuildingFact) {
  // Whitespace differences do not constitute a different value. Case and
  // punctuation remain significant; do not guess that two labels mean the same.
  return JSON.stringify([fact.field, fact.valueNumber, fact.valueText?.trim().replace(/\s+/g, " ") ?? null]);
}

// Run only after every input row has been validated. Retain all source quotes,
// including those of identical values; competing values remain separate rows.
export function consolidateBuildingFacts(facts: BuildingFact[]): BuildingFact[] {
  const groups = new Map<string, BuildingFact>();
  for (const fact of facts) {
    const key = factValueKey(fact), existing = groups.get(key);
    const sources = factSources(existing ? { ...existing, sources: [...factSources(existing), ...factSources(fact)] } : fact);
    if (sources.length > 200) throw new ExtractionValidationError("facts.sources", "A building fact exceeds the 200-source limit. Split the report.", "record_limit", fact.field);
    const combined = { ...(existing ?? fact) };
    delete combined.sources;
    if (sources.length > 1) combined.sources = sources;
    groups.set(key, combined);
  }
  return [...groups.values()];
}

export function buildingFactConflicts(facts: BuildingFact[]) {
  const distinct = consolidateBuildingFacts(facts);
  return factFields.filter((field) => distinct.filter((r) => r.field === field).length > 1).map((field) => ({
    field, label: factLabels[field],
    pages: [...new Set(distinct.filter((r) => r.field === field).flatMap((r) => factSources(r).map((s) => s.page)))].sort((a, b) => a - b),
  }));
}
export type ImportPreview = {
  document: { filename: string; sha256: string; pageCount: number };
  extraction: MjopExtraction; model: string; provider?: "Ollama"; createdAt: string;
  review?: ImportReview;
};

export type SkippedImportEntry = {
  section: number; pages: number[]; path: string; field?: typeof factFields[number];
  stage: "schema" | "evidence"; issues: ImportDiagnostics["issues"];
};
export type ImportReview = { skippedEntryCount: number; skippedEntries: SkippedImportEntry[] };

export type ImportDiagnostics = {
  stage: "json" | "schema" | "evidence" | "model_output" | "merge";
  provider: "Ollama";
  model: string;
  section?: number;
  sectionCount?: number;
  pages?: number[];
  attempt?: number;
  maxAttempts?: number;
  issues: { path: string; code: string; message: string; field?: typeof factFields[number] }[];
};

export class ExtractionValidationError extends Error {
  path: string;
  code: string;
  field?: typeof factFields[number];
  constructor(path: string, message: string, code = "invalid_value", field?: typeof factFields[number]) {
    super(message); this.path = path; this.code = code; this.field = field;
  }
}

// Document type and maintenance-plan type are different things. Recognize only
// unambiguous plan labels; keep all other descriptions as sourced properties.
function normalizedPlanType(value: string): "MJOP" | "DMJOP" | null {
  const label = value.normalize("NFKC").toLowerCase().replace(/[\s\-‐‑–—]+/g, "");
  for (const [code, names] of [
    ["MJOP", ["meerjarenonderhoudsplan", "meerjarigonderhoudsplan"]],
    ["DMJOP", ["duurzaammeerjarenonderhoudsplan", "duurzamemeerjarenonderhoudsplan", "duurzaammeerjarigonderhoudsplan"]],
  ] as const) {
    const short = code.toLowerCase();
    if (label === short || names.some((name) => [name, `${name}(${short})`, `${short}(${name})`].includes(label))) return code;
  }
  return null;
}

export function parseMjopExtraction(input: unknown, pageCount: number): MjopExtraction {
  const result = mjopExtractionSchema.parse(input);
  function preserveDate(label: string, value: string, source: { page: number; quote: string }) {
    const property = { componentKey: null, name: label + " (original text, review required)", valueText: value, valueNumber: null, unit: "", page: source.page, quote: source.quote };
    if (!result.properties.some((p) => p.name === property.name && p.valueText === value && p.page === source.page && p.quote === source.quote)) result.properties.push(property);
    const warning = "An incomplete, ambiguous or invalid date was kept as an extra property with its original text and source. No complete date was inferred; check the original document.";
    if (result.warnings.length < 30 && !result.warnings.includes(warning)) result.warnings.push(warning);
  }
  result.facts = result.facts.filter((row) => {
    if (row.field === "assessmentDate" && row.valueText !== null && row.valueNumber === null && row.valueText.trim()) {
      const date = parseDocumentDate(row.valueText);
      if (date.iso) { row.valueText = date.iso; return true; }
      preserveDate("Assessment date", row.valueText, row);
      return false;
    }
    if (row.field !== "maintenancePlan" || row.valueText === null || row.valueNumber !== null || !row.valueText.trim()) return true;
    const plan = normalizedPlanType(row.valueText);
    if (plan) { row.valueText = plan; return true; }
    // Unknown document classifications must not imply that no maintenance plan
    // exists. They do not alter the building's existing maintenance-plan field.
    if (["unknown", "onbekend", "unbekannt", "not specified", "n/a"].includes(row.valueText.trim().toLowerCase())) return false;
    const property = { componentKey: null, name: "Document / plan description", valueText: row.valueText, valueNumber: null, unit: "", page: row.page, quote: row.quote };
    if (!result.properties.some((p) => p.componentKey === null && p.name === property.name && p.valueText === property.valueText && p.page === property.page && p.quote === property.quote)) result.properties.push(property);
    return false;
  });
  for (const row of result.energy) for (const field of ["periodStart", "periodEnd"] as const) {
    if (!row[field]) continue;
    const date = parseDocumentDate(row[field]);
    if (date.iso) row[field] = date.iso;
    else {
      preserveDate(`Energy period ${field === "periodStart" ? "start" : "end"}: ${row.carrier}, ${row.scope}`, row[field], row);
      row[field] = "";
    }
  }
  if (result.properties.length > 100) throw new ExtractionValidationError("properties", "The extracted properties exceed the 100-entry limit. Split the document into smaller PDFs.", "record_limit");
  const keys = new Set<string>();
  for (const [i, row] of result.components.entries()) {
    if (keys.has(row.key)) throw new ExtractionValidationError(`components[${i}].key`, "The extracted component references are not unique.", "duplicate_reference");
    keys.add(row.key);
  }
  for (const field of ["facts", "components", "maintenance", "energy", "notes", "properties"] as const) {
    for (const [i, row] of result[field].entries()) {
      if (row.page > pageCount) throw new ExtractionValidationError(`${field}[${i}].page`, "An extracted source page is outside the document.", "page_out_of_bounds");
      if (field === "facts" && factSources(row as BuildingFact).some((source) => source.page > pageCount)) throw new ExtractionValidationError(`facts[${i}].sources`, "An additional fact source page is outside the document.", "page_out_of_bounds", (row as BuildingFact).field);
      if ("componentKey" in row && row.componentKey !== null && !keys.has(row.componentKey)) throw new ExtractionValidationError(`${field}[${i}].componentKey`, "An extracted component reference could not be resolved. Declare the component in the same section or use null.", "unresolved_reference");
    }
  }
  for (const [i, row] of result.facts.entries()) {
    const path = `facts[${i}]`;
    const numeric = (numericFactFields as readonly string[]).includes(row.field);
    if (numeric ? row.valueNumber === null || row.valueText !== null : row.valueText === null || row.valueNumber !== null || !row.valueText.trim()) {
      const slot = numeric ? row.valueNumber === null ? "valueNumber" : "valueText" : row.valueText === null || !row.valueText.trim() ? "valueText" : "valueNumber";
      throw new ExtractionValidationError(path + "." + slot, factLabels[row.field] + (numeric ? " requires valueNumber and valueText must be null. Omit the fact if unknown." : " requires non-empty valueText and valueNumber must be null. Omit the fact if unknown."), "fact_value_type", row.field);
    }
    if (row.field === "constructionYear" && (!Number.isInteger(row.valueNumber) || row.valueNumber! < 1000 || row.valueNumber! > 2200)) throw new ExtractionValidationError(path + ".valueNumber", "The construction year must be an integer between 1000 and 2200.");
    if (row.field === "homes" && (!Number.isInteger(row.valueNumber) || row.valueNumber! < 1 || row.valueNumber! > 100000)) throw new ExtractionValidationError(path + ".valueNumber", "The number of homes must be an integer between 1 and 100000.");
    if (["name", "city"].includes(row.field) && row.valueText!.length > 200) throw new ExtractionValidationError(path + ".valueText", "The extracted name or city exceeds 200 characters.");
    if (row.field === "address" && row.valueText!.length > 300) throw new ExtractionValidationError(path + ".valueText", "The extracted address exceeds 300 characters.");
    if (row.field === "maintenancePlan" && !["MJOP", "DMJOP"].includes(row.valueText!)) throw new ExtractionValidationError(path + ".valueText", "The plan type must be MJOP or DMJOP.");
    if (row.field === "assessmentDate" && !validDate(row.valueText!)) throw new ExtractionValidationError(path + ".valueText", "The assessment date must be a valid YYYY-MM-DD date.", "invalid_value", "assessmentDate");
  }
  for (const [i, row] of result.properties.entries()) if ((row.valueNumber === null) === (row.valueText === null) || row.valueText !== null && !row.valueText.trim()) throw new ExtractionValidationError(`properties[${i}]`, "An extracted extra property needs exactly one non-empty text or numeric value.", "exactly_one_value");
  for (const [i, row] of result.energy.entries()) {
    if (!validDate(row.periodStart)) throw new ExtractionValidationError(`energy[${i}].periodStart`, "Use a valid YYYY-MM-DD start date or an empty string.");
    if (!validDate(row.periodEnd) || row.periodStart && row.periodEnd && row.periodEnd < row.periodStart) throw new ExtractionValidationError(`energy[${i}].periodEnd`, "Use a valid YYYY-MM-DD end date on or after the start date, or an empty string.");
    if (row.unit === "m³" && row.carrier !== "Gas") throw new ExtractionValidationError(`energy[${i}].unit`, "The unit m³ is only supported for Gas.");
  }
  result.facts = consolidateBuildingFacts(result.facts);
  return result;
}

function validDate(value: string) {
  return !value || /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function emptyBuildingRecord(current: Assessment): Assessment {
  return {
    building: { ...current.building, name: "", city: "", address: "", constructionYear: null, homes: null, floorAreaM2: null, heritageStatus: "Unknown", assessmentDate: "", summary: "", assessmentSource: "", maintenancePlan: "Unknown", maintenanceSource: "", energyAdvice: "", energyAdviceSource: "", isExample: false },
    components: [], maintenance: [], energy: [], notes: [], properties: [],
  };
}
