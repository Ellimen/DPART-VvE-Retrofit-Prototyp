import { ExtractionValidationError, type MjopExtraction } from "./mjop-schema.ts";
import { importRecordLimits } from "./record-limits.ts";

const normalize = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const contains = (text: string, value: string) => (" " + normalize(text) + " ").includes(" " + normalize(value) + " ");
const genericNames = new Set(["general", "algemeen", "allgemein", "building", "gebouw", "whole building", "entire property", "installations", "installaties", "exterior", "interior", "grounds", "structure foundations", "other", "maintenance", "onderhoud"]);
const specific = (name: string) => normalize(name).length >= 2 && !genericNames.has(normalize(name));

/** Use validated source identities, never a category alone, to build component links. */
export function resolveMaintenanceComponents(input: MjopExtraction): MjopExtraction {
  const result = structuredClone(input);
  let serial = 1;
  result.maintenance = result.maintenance.map(row => {
    const { componentIdentity: identity, ...work } = row;
    if (work.componentKey !== null) return work;
    if (identity && specific(identity.name) && contains(work.quote, identity.name) && (!identity.location || contains(work.quote, identity.location))) {
      if (!identity.location && result.components.some(component => normalize(component.name) === normalize(identity.name) && component.location)) return work;
      const matches = result.components.filter(component => normalize(component.name) === normalize(identity.name) && normalize(component.location) === normalize(identity.location) && (component.kind === identity.kind || component.kind === "Other" || identity.kind === "Other"));
      if (matches.length === 1) return { ...work, componentKey: matches[0].key };
      if (matches.length > 1) return work;
      if (result.components.length >= importRecordLimits.components) throw new ExtractionValidationError("components", "The identified maintenance components exceed the import component limit. Split the report; no data was imported.", "record_limit");
      let key: string;
      do { key = "identified-component-" + serial++; } while (result.components.some(component => component.key === key));
      result.components.push({ key, name: identity.name, kind: identity.kind, location: identity.location, areaM2: null, condition: null, insulation: "", notes: "", page: work.page, quote: work.quote });
      return { ...work, componentKey: key };
    }
    // Older model responses can still be linked when exactly one full recorded
    // component name is present. Never choose between ambiguous locations.
    const matches = result.components.filter(component => specific(component.name) && contains(work.action + " " + work.quote, component.name) && (!component.location || contains(work.action + " " + work.quote, component.location)));
    return matches.length === 1 ? { ...work, componentKey: matches[0].key } : work;
  });
  // A component and its work may reappear in different PDF sections.
  const seen = new Set<string>();
  result.maintenance = result.maintenance.filter(row => {
    if (row.componentKey === null) return true;
    const { page: _page, quote: _quote, ...value } = row;
    const key = JSON.stringify(value);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  return result;
}
