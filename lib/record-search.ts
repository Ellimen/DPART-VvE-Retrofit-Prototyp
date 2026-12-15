import type { Component, Maintenance } from "./assessment-model.ts";
import { buildingGroups, componentGroup } from "./assessment-groups.ts";

const normalise = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
export function matchesRecordQuery(text: string, query: string) {
  const haystack = normalise(text);
  return normalise(query).trim().split(/\s+/).filter(Boolean).every(word => haystack.includes(word));
}
export function componentSearchText(component: Component) {
  return [component.name, component.kind, component.location, component.insulation, component.notes, buildingGroups.find(group => group.id === componentGroup(component))?.label].join(" ");
}
export function maintenanceSearchText(row: Maintenance, components: Component[]) {
  const component = components.find(component => component.id === row.componentId);
  return [row.action, row.year, row.cost, component ? componentSearchText(component) : "Whole building Other"].join(" ");
}
/** A work match also reveals its component; component matches retain their linked work. */
export function searchBuildingRecords(components: Component[], maintenance: Maintenance[], query: string) {
  const work = maintenance.filter(row => matchesRecordQuery(maintenanceSearchText(row, components), query));
  const ids = new Set(work.map(row => row.componentId));
  return { components: components.filter(component => ids.has(component.id) || matchesRecordQuery(componentSearchText(component), query)), maintenance: work };
}
