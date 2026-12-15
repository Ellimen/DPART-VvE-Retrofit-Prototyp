import { buildingGroups, type BuildingGroup } from "./assessment-groups.ts";
import { assessmentRecordLimits } from "./record-limits.ts";
import { heritageStatuses, type HeritageStatus } from "./heritage.ts";

export const maintenancePlanLabel = "Multi-year maintenance plan (MJOP)";
export type MjopAvailability = "yes" | "no" | "later";

export const buildingId = "den-hof";

export const componentKinds = ["Roof", "Wall", "Glazing", "Floor", "Heating", "Ventilation", "Other"] as const;
export const energyCarriers = ["Gas", "Electricity", "Heat"] as const;
export const energyScopes = ["Whole building", "Communal installations", "Apartments", "Space heating"] as const;
export const evidenceStatuses = ["Documented", "Estimated", "To check"] as const;

export type Component = {
  group?: BuildingGroup;
  id: string; name: string; kind: typeof componentKinds[number]; location: string;
  areaM2: number | null; condition: number | null; insulation: string;
  source: string; status: typeof evidenceStatuses[number]; notes: string;
};
export type Maintenance = {
  group?: BuildingGroup;
  id: string; componentId: string; action: string; year: number | null;
  cost: number | null; cycleYears: number | null; source: string;
};
export type EnergyRecord = {
  id: string; carrier: typeof energyCarriers[number]; amount: number | null;
  unit: "kWh" | "MWh" | "m³"; periodStart: string; periodEnd: string;
  scope: typeof energyScopes[number]; source: string; status: typeof evidenceStatuses[number];
};
export type BuildingNote = { id: string; componentId: string; text: string; source: string };
export type ExtraProperty = {
  id: string; componentId: string; name: string; valueText: string | null;
  valueNumber: number | null; unit: string; source: string;
};
export type Assessment = {
  building: {
    id: string; name: string; city: string; address: string;
    constructionYear: number | null; homes: number | null; floorAreaM2: number | null;
    heritageStatus: HeritageStatus;
    assessmentDate: string; summary: string; assessmentSource: string;
    maintenancePlan: "MJOP" | "DMJOP" | "Not available" | "Unknown";
    maintenanceSource: string; energyAdvice: string; energyAdviceSource: string;
    revision: number; isExample: boolean; updatedAt: string;
  };
  components: Component[];
  maintenance: Maintenance[];
  energy: EnergyRecord[];
  notes: BuildingNote[];
  properties: ExtraProperty[];
};

export function newAssessment(): Assessment {
  return {
    building: {
      id: buildingId, name: "VvE Den Hof", city: "Eindhoven", address: "",
      constructionYear: 1985, homes: 24, floorAreaM2: null,
      heritageStatus: "Unknown",
      assessmentDate: "2026-11-18", summary: "Worn roof covering, cavities in parts of the façade and older glazing in 18 homes. Cavity interiors and window frames still need checking.",
      assessmentSource: "Fictional building assessment, 18 November 2026",
      maintenancePlan: "MJOP", maintenanceSource: "Fictional MJOP, roof replacement in 2028",
      energyAdvice: "Investigate roof insulation during the planned roof work, suitable cavity walls and the older glazing. Screening estimates require further technical checks.",
      energyAdviceSource: "Fictional preliminary energy advice, November 2026",
      revision: 0, isExample: true, updatedAt: "",
    },
    components: [
      { id: "roof", name: "Main roof", kind: "Roof", location: "Apartment building", areaM2: null, condition: 4, insulation: "Existing insulation thickness unknown", source: "Fictional building assessment, roof inspection", status: "To check", notes: "Check moisture and roof build-up before specifying insulation." },
      { id: "walls", name: "External walls", kind: "Wall", location: "Façade", areaM2: null, condition: null, insulation: "Cavities visible in parts of the building", source: "Fictional building assessment, façade inspection", status: "To check", notes: "Cavity width, moisture and ecological constraints are open checks." },
      { id: "windows", name: "Older glazing", kind: "Glazing", location: "18 homes", areaM2: null, condition: null, insulation: "Older glazing; frame condition varies", source: "Fictional building assessment, sample windows", status: "To check", notes: "Check frames, ventilation and which windows are within the VvE scope." },
    ],
    maintenance: [{ id: "roof-replacement", componentId: "roof", action: "Replace roof covering", year: 2028, cost: 55000, cycleYears: null, source: "Fictional MJOP, roof replacement allowance" }],
    energy: [{ id: "heating", carrier: "Heat", amount: 240, unit: "MWh", periodStart: "2025-01-01", periodEnd: "2025-12-31", scope: "Space heating", source: "Fictional preliminary energy advice; input-energy baseline", status: "Estimated" }],
    notes: [{ id: "cavity-check", componentId: "walls", text: "The inside of the cavities has not been inspected yet.", source: "Fictional building assessment" }],
    properties: [],
  };
}

export class ValidationError extends Error {}

export function emptyAssessment(): Assessment {
  return {
    building: { id: buildingId, name: "", city: "", address: "", constructionYear: null, homes: null, floorAreaM2: null,
      heritageStatus: "Unknown", assessmentDate: "", summary: "", assessmentSource: "", maintenancePlan: "Unknown", maintenanceSource: "", energyAdvice: "", energyAdviceSource: "",
      revision: 0, isExample: false, updatedAt: "" },
    components: [], maintenance: [], energy: [], notes: [], properties: [],
  };
}

// Validate the transport payload explicitly; no untrusted field names become SQL.
export function parseAssessment(input: unknown): Assessment {
  function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError("Expected an object.");
    return value as Record<string, unknown>;
  }
  function text(value: unknown, label: string, required = false, max = 4000): string {
    if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new ValidationError("Check " + label + ".");
    return value.trim();
  }
  function number(value: unknown, label: string, min = 0, max = 1e12, integer = false): number | null {
    if (value === null) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new ValidationError("Check " + label + ".");
    return value;
  }
  function choice<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
    if (typeof value !== "string" || !allowed.includes(value as T)) throw new ValidationError("Check " + label + ".");
    return value as T;
  }
  function date(value: unknown, label: string): string {
    const result = text(value, label, false, 10);
    if (result && (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(Date.parse(result)) || new Date(result).toISOString().slice(0, 10) !== result)) throw new ValidationError("Check " + label + ".");
    return result;
  }
  function rows<T>(section: keyof typeof assessmentRecordLimits, value: unknown, mapper: (r: Record<string, unknown>) => T): T[] {
    const limit = assessmentRecordLimits[section];
    if (!Array.isArray(value) || value.length > limit) throw new ValidationError(`Use no more than ${limit} entries in ${section}.`);
    const ids = new Set<string>();
    return value.map((item) => {
      const row = object(item);
      const id = text(row.id, "entry ID", true, 100);
      if (ids.has(id)) throw new ValidationError("Entry IDs must be unique.");
      ids.add(id);
      return mapper({ ...row, id });
    });
  }
  const root = object(input);
  const b = object(root.building);
  if (b.id !== buildingId) throw new ValidationError("Unknown building.");
  const revision = number(b.revision, "revision", 0, Number.MAX_SAFE_INTEGER, true);
  if (revision === null) throw new ValidationError("A revision is required.");
  const components = rows("components", root.components, (r): Component => ({
    ...(r.group === undefined || r.group === "" ? {} : { group: choice(r.group, buildingGroups.map(group => group.id), "component category") }),
    id: r.id as string, name: text(r.name, "component name", true, 200), kind: choice(r.kind, componentKinds, "component type"),
    location: text(r.location, "component location", false, 300), areaM2: number(r.areaM2, "component area"), condition: number(r.condition, "condition score (1–6)", 1, 6, true),
    insulation: text(r.insulation, "insulation"), source: text(r.source, "component source"), status: choice(r.status, evidenceStatuses, "evidence status"), notes: text(r.notes, "component notes"),
  }));
  const componentIds = new Set(components.map((r) => r.id));
  function componentId(value: unknown): string {
    const id = text(value, "component reference", false, 100);
    if (id && !componentIds.has(id)) throw new ValidationError("A referenced component no longer exists.");
    return id;
  }
  return {
    building: {
      id: buildingId, name: text(b.name, "building name", false, 200), city: text(b.city, "city", false, 200), address: text(b.address, "address", false, 300),
      constructionYear: number(b.constructionYear, "construction year", 1000, 2200, true), homes: number(b.homes, "number of homes", 1, 100000, true), floorAreaM2: number(b.floorAreaM2, "floor area"),
      heritageStatus: choice(b.heritageStatus === undefined ? "Unknown" : b.heritageStatus, heritageStatuses, "historic or protected building status"),
      assessmentDate: date(b.assessmentDate, "assessment date"), summary: text(b.summary, "assessment summary"), assessmentSource: text(b.assessmentSource, "assessment source"),
      maintenancePlan: choice(b.maintenancePlan, ["MJOP", "DMJOP", "Not available", "Unknown"], "maintenance plan"), maintenanceSource: text(b.maintenanceSource, "maintenance source"),
      energyAdvice: text(b.energyAdvice, "energy advice"), energyAdviceSource: text(b.energyAdviceSource, "energy advice source"),
      revision, isExample: false, updatedAt: "",
    },
    components,
    maintenance: rows("maintenance", root.maintenance, (r): Maintenance => ({ ...(r.group === undefined || r.group === "" ? {} : { group: choice(r.group, buildingGroups.map(group => group.id), "maintenance category") }), id: r.id as string, componentId: componentId(r.componentId), action: text(r.action, "maintenance action", true, 300), year: number(r.year, "maintenance year", 1900, 2300, true), cost: number(r.cost, "maintenance cost"), cycleYears: number(r.cycleYears, "maintenance cycle", 1, 200, true), source: text(r.source, "maintenance source") })),
    energy: rows("energy", root.energy, (r): EnergyRecord => {
      const periodStart = date(r.periodStart, "energy period start"), periodEnd = date(r.periodEnd, "energy period end");
      if (periodStart && periodEnd && periodEnd < periodStart) throw new ValidationError("Energy period end must follow its start.");
      const carrier = choice(r.carrier, energyCarriers, "energy carrier"), unit = choice(r.unit, ["kWh", "MWh", "m³"], "energy unit");
      if (unit === "m³" && carrier !== "Gas") throw new ValidationError("Use kWh or MWh for electricity and heat.");
      return { id: r.id as string, carrier, amount: number(r.amount, "energy consumption"), unit, periodStart, periodEnd, scope: choice(r.scope, energyScopes, "consumption scope"), source: text(r.source, "energy source"), status: choice(r.status, evidenceStatuses, "energy evidence status") };
    }),
    notes: rows("notes", root.notes, (r): BuildingNote => ({ id: r.id as string, componentId: componentId(r.componentId), text: text(r.text, "note", true), source: text(r.source, "note source") })),
    properties: rows("properties", root.properties, (r): ExtraProperty => {
      const valueNumber = number(r.valueNumber, "property number", -1e12);
      const valueText = r.valueText === null ? null : text(r.valueText, "property value", true);
      if ((valueNumber === null) === (valueText === null)) throw new ValidationError("Enter either a text value or a number for each extra property.");
      return { id: r.id as string, componentId: componentId(r.componentId), name: text(r.name, "property name", true, 200), valueText, valueNumber, unit: text(r.unit, "property unit", false, 50), source: text(r.source, "property source") };
    }),
  };
}

export type AssessmentGap = { id: string; text: string; componentId?: string };

/** A check belongs to a record, not its editable display name. */
export function assessmentGaps(a: Assessment): AssessmentGap[] {
  const gaps: AssessmentGap[] = [];
  if (!a.building.summary) gaps.push({ id: "building:summary", text: "Building assessment summary is missing." });
  if (!a.components.length) gaps.push({ id: "building:components", text: "No building components have been recorded." });
  if (!a.energy.some(row => row.amount !== null)) gaps.push({ id: "building:energy", text: "No energy consumption value has been recorded." });

  const normalize = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const names = new Map<string, number>();
  for (const component of a.components) {
    const name = normalize(component.name);
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const labels = a.components.map(component => {
    const name = component.name.trim() || "Unnamed component";
    const location = component.location.trim();
    return (names.get(normalize(name)) ?? 0) > 1 && location && !normalize(name).includes(normalize(location))
      ? name + " · " + location : name;
  });
  const counts = new Map<string, number>(), occurrences = new Map<string, number>();
  for (const label of labels) counts.set(normalize(label), (counts.get(normalize(label)) ?? 0) + 1);
  a.components.forEach((component, index) => {
    const label = labels[index], key = normalize(label), total = counts.get(key)!;
    const occurrence = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, occurrence);
    if (component.status !== "To check") return;
    const title = total > 1 ? label + " (entry " + occurrence + " of " + total + ")" : label;
    gaps.push({ id: "component:" + component.id + ":verification", componentId: component.id, text: title + ": further verification is needed." });
  });
  return gaps;
}

/** Preserve the text interface used by guidance and other consumers. */
export function missingAssessmentInfo(a: Assessment): string[] {
  return assessmentGaps(a).map(gap => gap.text);
}
