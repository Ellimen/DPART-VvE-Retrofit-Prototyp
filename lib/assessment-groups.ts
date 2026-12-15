import type { Component, Maintenance } from "./assessment-model.ts";

// Simplified navigation inspired by NL-SfB element families, not official codes.
export const buildingGroups = [
  { id: "roof", label: "Roof" },
  { id: "exterior", label: "Exterior" },
  { id: "interior", label: "Interior" },
  { id: "installations", label: "Installations" },
  { id: "structure", label: "Structure & foundations" },
  { id: "grounds", label: "Grounds" },
  { id: "other", label: "Other" },
] as const;
export type BuildingGroup = typeof buildingGroups[number]["id"];
export type GroupFilter = "all" | BuildingGroup;

export function groupedComponents(components: Component[]) {
  return buildingGroups.map(group => ({ ...group, components: components.filter(component => componentGroup(component) === group.id) })).filter(group => group.components.length > 0);
}

const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const patterns: [BuildingGroup, RegExp][] = [
  ["roof", /\b(roof\w*|dak\w*|dach\w*|gutter\w*|dakgoot\w*|dakgoten|schoorsteen\w*|chimney\w*)\b/],
  ["installations", /\b(installati\w*|heating|verwarm\w*|ventilat\w*|boiler\w*|ketel\w*|warmtepomp\w*|heat pump\w*|elektr\w*|electric\w*|lift\w*|elevator\w*|plumbing|riol\w*|drain\w*|verlichting|lighting|solar\w*|zonnepane\w*|pv)\b/],
  ["structure", /\b(foundati\w*|funder\w*|structural frame\w*|draagconstruct\w*|column\w*|kolom\w*|balken|beams|tragwerk\w*)\b/],
  ["grounds", /\b(grounds|garden\w*|tuin\w*|terrein\w*|paving|bestrating|fence\w*|hek\w*|parking|parkeer\w*|courtyard|binnenplaats)\b/],
  ["interior", /\b(interior|internal|inside|indoor|binnen\w*|innen\w*|stair\w*|trap\w*|trappen\w*|ceiling\w*|plafond\w*|hallway\w*|corridor\w*|gang|entreehal)\b/],
  ["exterior", /\b(exterior|external|outside|outdoor|buiten\w*|aussen\w*|facade\w*|gevel\w*|balcon\w*|balkon\w*|external walls)\b/],
];
function fromText(value: string): BuildingGroup | undefined {
  const text = normalize(value);
  return patterns.find(([, pattern]) => pattern.test(text))?.[0];
}

export function componentGroup(component: Component): BuildingGroup {
  if (component.group) return component.group;
  if (component.kind === "Roof") return "roof";
  if (component.kind === "Heating" || component.kind === "Ventilation") return "installations";
  // An explicit location distinguishes e.g. interior from exterior painting.
  const identified = fromText(component.location) ?? fromText(component.name);
  if (identified) return identified;
  if (component.kind === "Glazing") return "exterior";
  if (component.kind === "Floor") return "interior";
  return "other";
}

export function maintenanceGroup(item: Maintenance, components: Component[]): BuildingGroup {
  const component = components.find(row => row.id === item.componentId);
  // The actual component link takes precedence over words in the work description.
  return component ? componentGroup(component) : item.group ?? fromText(item.action) ?? "other";
}

/** A new category clears a link that no longer belongs to the available choices. */
export function withMaintenanceCategory(item: Maintenance, group: BuildingGroup | undefined, components: Component[]): Maintenance {
  const component = components.find(row => row.id === item.componentId);
  return { ...item, group, componentId: group && component && componentGroup(component) !== group ? "" : item.componentId };
}

/** Direct component selection also keeps the visible category in sync. */
export function withMaintenanceComponent(item: Maintenance, componentId: string, components: Component[]): Maintenance {
  const component = components.find(row => row.id === componentId);
  return { ...item, componentId, ...(component ? { group: componentGroup(component) } : {}) };
}

export const groupExamples: Record<BuildingGroup, string> = {
  roof: "Roof coverings, gutters and chimneys",
  exterior: "Facades, exterior painting, windows and balconies",
  interior: "Internal walls, shared halls, stairs and floor finishes",
  installations: "Heating, ventilation, lifts and electrical systems",
  structure: "Foundations, structural frames, beams and columns",
  grounds: "Gardens, paving, fences, courtyards and outdoor areas",
  other: "General work or parts that do not fit another category",
};

/** One user-facing category; retain compatible imported technical metadata. */
export function withComponentCategory(component: Component, group: BuildingGroup): Component {
  const compatible: Record<BuildingGroup, readonly Component["kind"][]> = {
    roof: ["Roof", "Other"], exterior: ["Wall", "Glazing", "Other"], interior: ["Wall", "Floor", "Glazing", "Other"],
    installations: ["Heating", "Ventilation", "Other"], structure: ["Other"], grounds: ["Other"], other: ["Other"],
  };
  return { ...component, group, kind: compatible[group].includes(component.kind) ? component.kind : group === "roof" ? "Roof" : "Other" };
}

/** New records inherit the open filter; their technical type remains separate. */
export function newComponentInGroup(group: GroupFilter, id: string): Component {
  return { id, name: "", kind: group === "roof" ? "Roof" : "Other", ...(group === "all" ? {} : { group }), location: "", areaM2: null, condition: null, insulation: "", source: "", status: "To check", notes: "" };
}
export function newMaintenanceInGroup(group: GroupFilter, id: string): Maintenance {
  return { id, ...(group === "all" ? {} : { group }), componentId: "", action: "", year: null, cost: null, cycleYears: null, source: "" };
}

export function filterByGroup<T>(rows: T[], selected: GroupFilter, group: (row: T) => BuildingGroup): T[] {
  return selected === "all" ? rows : rows.filter(row => group(row) === selected);
}

export function groupCounts<T>(rows: T[], group: (row: T) => BuildingGroup) {
  const counts = Object.fromEntries(buildingGroups.map(({ id }) => [id, 0])) as Record<BuildingGroup, number>;
  for (const row of rows) counts[group(row)]++;
  return counts;
}
