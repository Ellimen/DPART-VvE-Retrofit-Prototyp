import * as z from "zod";
import { componentKinds, energyCarriers, energyScopes, type Assessment } from "./assessment-model.ts";

export const maxPdfBytes = 10 * 1024 * 1024;
export const maxPdfPages = 80;
export const factFields = ["name", "city", "address", "constructionYear", "homes", "floorAreaM2", "assessmentDate", "summary", "maintenancePlan", "energyAdvice"] as const;
const numericFactFields = ["constructionYear", "homes", "floorAreaM2"] as const;
const textFactFields = ["name", "city", "address", "assessmentDate", "summary", "maintenancePlan", "energyAdvice"] as const;
export const factLabels: Record<typeof factFields[number], string> = {
  name: "Building name", city: "City", address: "Address", constructionYear: "Construction year", homes: "Number of homes", floorAreaM2: "Usable floor area (m²)",
  assessmentDate: "Assessment date", summary: "Building condition summary", maintenancePlan: "Maintenance plan type", energyAdvice: "Existing energy advice",
};
const text = z.string().max(4000);
const shortText = z.string().max(300);
const nullableNumber = z.number().finite().min(0).max(1e12).nullable();
const evidence = { page: z.number().int().min(1).max(maxPdfPages), quote: z.string().min(1).max(240) };
const componentKey = z.string().min(1).max(80);
const factSchema = z.strictObject({ field: z.enum(factFields), valueText: text.nullable(), valueNumber: nullableNumber, ...evidence });
const propertySchema = z.strictObject({ componentKey: componentKey.nullable(), name: z.string().min(1).max(200), valueText: text.nullable(), valueNumber: z.number().finite().min(-1e12).max(1e12).nullable(), unit: z.string().max(50), ...evidence });

// Shared definitions keep provider output and runtime validation in agreement.
export const mjopExtractionSchema = z.strictObject({
  facts: z.array(factSchema).max(30),
  components: z.array(z.strictObject({
    key: componentKey, name: z.string().min(1).max(200), kind: z.enum(componentKinds), location: shortText,
    areaM2: nullableNumber, condition: z.number().int().min(1).max(6).nullable(), insulation: text, notes: text, ...evidence,
  })).max(100),
  maintenance: z.array(z.strictObject({
    componentKey: componentKey.nullable(), action: z.string().min(1).max(300), year: z.number().int().min(1900).max(2300).nullable(),
    cost: nullableNumber, costBasis: z.enum(["Including VAT", "Excluding VAT", "Unspecified"]), cycleYears: z.number().int().min(1).max(200).nullable(), ...evidence,
  })).max(100),
  energy: z.array(z.strictObject({
    carrier: z.enum(energyCarriers), amount: nullableNumber, unit: z.enum(["kWh", "MWh", "m³"]),
    periodStart: z.string().max(10), periodEnd: z.string().max(10), scope: z.enum(energyScopes), ...evidence,
  })).max(100),
  notes: z.array(z.strictObject({ componentKey: componentKey.nullable(), text: z.string().min(1).max(4000), ...evidence })).max(100),
  properties: z.array(propertySchema).max(100),
  warnings: z.array(z.string().min(1).max(500)).max(30),
});

// Tell constrained generation which value slot belongs to each fact, rather
// than permitting contradictory pairs and only rejecting them afterwards.
// The runtime schema stays broad enough to diagnose older/nonconforming replies
// and to normalize supported document/plan descriptions without losing evidence.
export const mjopModelSchema = mjopExtractionSchema.extend({
  facts: z.array(z.union([
    factSchema.extend({ field: z.enum(textFactFields), valueText: text.min(1), valueNumber: z.null() }),
    factSchema.extend({ field: z.enum(numericFactFields), valueText: z.null(), valueNumber: nullableNumber.unwrap() }),
  ])).max(30),
  properties: z.array(z.union([
    propertySchema.extend({ valueText: text.min(1), valueNumber: z.null() }),
    propertySchema.extend({ valueText: z.null(), valueNumber: propertySchema.shape.valueNumber.unwrap() }),
  ])).max(100),
});

export type MjopExtraction = z.infer<typeof mjopExtractionSchema>;
export type ImportPreview = {
  document: { filename: string; sha256: string; pageCount: number };
  extraction: MjopExtraction; model: string; provider?: "Ollama" | "OpenAI"; createdAt: string;
};

export type ImportDiagnostics = {
  stage: "json" | "schema" | "evidence" | "model_output" | "merge";
  provider: "Ollama" | "OpenAI";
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
  result.facts = result.facts.filter((row) => {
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
  if (result.properties.length > 100) throw new ExtractionValidationError("properties", "The extracted properties exceed the 100-entry limit. Split the document into smaller PDFs.", "record_limit");
  const keys = new Set<string>();
  for (const [i, row] of result.components.entries()) {
    if (keys.has(row.key)) throw new ExtractionValidationError(`components[${i}].key`, "The extracted component references are not unique.", "duplicate_reference");
    keys.add(row.key);
  }
  const fields = new Set<string>();
  for (const [i, row] of result.facts.entries()) {
    if (fields.has(row.field)) throw new ExtractionValidationError(`facts[${i}].field`, "The PDF contains conflicting building values. Review the document manually.", "duplicate_field");
    fields.add(row.field);
  }
  for (const field of ["facts", "components", "maintenance", "energy", "notes", "properties"] as const) {
    for (const [i, row] of result[field].entries()) {
      if (row.page > pageCount) throw new ExtractionValidationError(`${field}[${i}].page`, "An extracted source page is outside the document.", "page_out_of_bounds");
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
    if (row.field === "assessmentDate" && !validDate(row.valueText!)) throw new ExtractionValidationError(path + ".valueText", "The assessment date must be a valid YYYY-MM-DD date.");
  }
  for (const [i, row] of result.properties.entries()) if ((row.valueNumber === null) === (row.valueText === null) || row.valueText !== null && !row.valueText.trim()) throw new ExtractionValidationError(`properties[${i}]`, "An extracted extra property needs exactly one non-empty text or numeric value.", "exactly_one_value");
  for (const [i, row] of result.energy.entries()) {
    if (!validDate(row.periodStart)) throw new ExtractionValidationError(`energy[${i}].periodStart`, "Use a valid YYYY-MM-DD start date or an empty string.");
    if (!validDate(row.periodEnd) || row.periodStart && row.periodEnd && row.periodEnd < row.periodStart) throw new ExtractionValidationError(`energy[${i}].periodEnd`, "Use a valid YYYY-MM-DD end date on or after the start date, or an empty string.");
    if (row.unit === "m³" && row.carrier !== "Gas") throw new ExtractionValidationError(`energy[${i}].unit`, "The unit m³ is only supported for Gas.");
  }
  return result;
}

function validDate(value: string) {
  return !value || /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function emptyBuildingRecord(current: Assessment): Assessment {
  return {
    building: { ...current.building, name: "Imported building", city: "", address: "", constructionYear: null, homes: null, floorAreaM2: null, assessmentDate: "", summary: "", assessmentSource: "", maintenancePlan: "Unknown", maintenanceSource: "", energyAdvice: "", energyAdviceSource: "", isExample: false },
    components: [], maintenance: [], energy: [], notes: [], properties: [],
  };
}
