import * as z from "zod";
import { componentKinds, energyCarriers, energyScopes, type Assessment } from "./assessment-model.ts";

export const maxPdfBytes = 10 * 1024 * 1024;
export const maxPdfPages = 80;
export const factFields = ["name", "city", "address", "constructionYear", "homes", "floorAreaM2", "assessmentDate", "summary", "maintenancePlan", "energyAdvice"] as const;
export const factLabels: Record<typeof factFields[number], string> = {
  name: "Building name", city: "City", address: "Address", constructionYear: "Construction year", homes: "Number of homes", floorAreaM2: "Usable floor area (m²)",
  assessmentDate: "Assessment date", summary: "Building condition summary", maintenancePlan: "Maintenance plan type", energyAdvice: "Existing energy advice",
};
const text = z.string().max(4000);
const shortText = z.string().max(300);
const nullableNumber = z.number().finite().min(0).max(1e12).nullable();
const evidence = { page: z.number().int().min(1).max(maxPdfPages), quote: z.string().min(1).max(240) };
const componentKey = z.string().min(1).max(80);

// One schema defines both the model's structured output and runtime validation.
export const mjopExtractionSchema = z.strictObject({
  facts: z.array(z.strictObject({ field: z.enum(factFields), valueText: text.nullable(), valueNumber: nullableNumber, ...evidence })).max(30),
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
  properties: z.array(z.strictObject({ componentKey: componentKey.nullable(), name: z.string().min(1).max(200), valueText: text.nullable(), valueNumber: z.number().finite().min(-1e12).max(1e12).nullable(), unit: z.string().max(50), ...evidence })).max(100),
  warnings: z.array(z.string().min(1).max(500)).max(30),
});

export type MjopExtraction = z.infer<typeof mjopExtractionSchema>;
export type ImportPreview = {
  document: { filename: string; sha256: string; pageCount: number };
  extraction: MjopExtraction; model: string; provider?: "Ollama" | "OpenAI"; createdAt: string;
};

export function parseMjopExtraction(input: unknown, pageCount: number): MjopExtraction {
  const result = mjopExtractionSchema.parse(input);
  const keys = new Set(result.components.map((r) => r.key));
  if (keys.size !== result.components.length) throw new Error("The extracted component references are not unique.");
  const fields = new Set(result.facts.map((r) => r.field));
  if (fields.size !== result.facts.length) throw new Error("The PDF contains conflicting building values. Review the document manually.");
  for (const list of [result.facts, result.components, result.maintenance, result.energy, result.notes, result.properties]) {
    for (const r of list) {
      if (r.page > pageCount) throw new Error("An extracted source page is outside the document.");
      if ("componentKey" in r && r.componentKey !== null && !keys.has(r.componentKey)) throw new Error("An extracted component reference could not be resolved.");
    }
  }
  for (const r of result.facts) {
    const numeric = ["constructionYear", "homes", "floorAreaM2"].includes(r.field);
    if (numeric ? r.valueNumber === null || r.valueText !== null : r.valueText === null || r.valueNumber !== null || !r.valueText.trim()) throw new Error("An extracted building value has the wrong type.");
    if (r.field === "constructionYear" && (!Number.isInteger(r.valueNumber) || r.valueNumber! < 1000 || r.valueNumber! > 2200)) throw new Error("The extracted construction year is invalid.");
    if (r.field === "homes" && (!Number.isInteger(r.valueNumber) || r.valueNumber! < 1 || r.valueNumber! > 100000)) throw new Error("The extracted number of homes is invalid.");
    if (["name", "city"].includes(r.field) && r.valueText!.length > 200) throw new Error("The extracted name or city is too long.");
    if (r.field === "address" && r.valueText!.length > 300) throw new Error("The extracted address is too long.");
    if (r.field === "maintenancePlan" && !["MJOP", "DMJOP"].includes(r.valueText!)) throw new Error("The extracted plan type is invalid.");
    if (r.field === "assessmentDate" && !validDate(r.valueText!)) throw new Error("The extracted assessment date is invalid.");
  }
  for (const r of result.properties) if ((r.valueNumber === null) === (r.valueText === null) || r.valueText !== null && !r.valueText.trim()) throw new Error("An extracted extra property needs exactly one value.");
  for (const r of result.energy) {
    if (!validDate(r.periodStart) || !validDate(r.periodEnd) || r.periodStart && r.periodEnd && r.periodEnd < r.periodStart || r.unit === "m³" && r.carrier !== "Gas") throw new Error("An extracted energy record has an invalid period or unit.");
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
