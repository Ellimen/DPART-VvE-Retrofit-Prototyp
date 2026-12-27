import type { Assessment } from "./assessment-model.ts";
import { componentGroup } from "./assessment-groups.ts";

const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
const heatingPropertyNames = new Set(["heating", "heating type", "heating system", "heating system type", "space heating system", "type of heating", "verwarming", "verwarmingstype", "verwarmingssysteem", "type verwarming", "heizungsart", "heizungssystem"]);
function unique(values: string[]) {
  const seen = new Set<string>();
  return values.map(value => value.trim()).filter(value => {
    const key = normalize(value);
    if (!key || /^(unknown|not recorded|not known|onbekend|unbekannt|to be confirmed)$/.test(key) || seen.has(key)) return false;
    seen.add(key); return true;
  });
}

/** Read explicitly recorded systems; energy carriers and advice do not establish the heating type. */
export function recordedHeatingSystems(record: Assessment): { values: string[]; source: "property" | "components" | "unknown" } {
  const properties = unique(record.properties.filter(row => !row.componentId && heatingPropertyNames.has(normalize(row.name))).map(row => row.valueText ?? ""));
  if (properties.length) return { values: properties, source: "property" };
  const names = unique(record.components.filter(row => {
    if (row.kind !== "Heating" && componentGroup(row) !== "installations") return false;
    const name = normalize(row.name);
    if (/\b(?:proposed|planned|future|consider|replace|replacement|new option|geplant|vorgeschlagen|toekomstig|voorgesteld)\b/.test(name) || /\b(?:no|without|kein|keine|ohne|geen|zonder)\b/.test(name)) return false;
    if (/\b(pipes?|piping|radiators?|valves?|thermostats?|controls?|chimneys?|flues?|doors?|leidingen|leidingwerk|radiatoren|ventielen|rookgasafvoer)\b/.test(name)) return false;
    return /\b(boilers?|heat pumps?|warmtepomp\w*|warmepumpe\w*|waermepumpe\w*|(?:cv|hr|gas) ?ketels?|district heating|stadsverwarming|warmtenet|fernwarme|collective heating|central heating|collectieve verwarming|(?:gas|electric|electrical|oil|biomass) heating|gasverwarming|gasheizung)\b/.test(name);
  }).map(row => row.name));
  return names.length ? { values: names, source: "components" } : { values: [], source: "unknown" };
}
