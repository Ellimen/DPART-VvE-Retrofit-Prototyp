"use client";

import { buildingGroups, type BuildingGroup, type GroupFilter } from "../lib/assessment-groups";
import { Icon, buildingGroupIcons } from "./icons";

export function GroupNavigation({ section, selected, counts, total, onSelect }: {
  section: "Components" | "Maintenance"; selected: GroupFilter | ""; counts: Record<BuildingGroup, number>;
  total: number; onSelect: (group: GroupFilter) => void;
}) {
  return <div className="assessment-subgroups" role="group" aria-label={section + " groups"}>
    {[{ id: "all" as const, label: "All", count: total }, ...buildingGroups.map(group => ({ ...group, count: counts[group.id] }))].map(group =>
      <button key={group.id} type="button" aria-pressed={selected === group.id} className={selected === group.id ? "assessment-subgroup selected" : "assessment-subgroup"} onClick={() => onSelect(group.id)}>
        <Icon name={buildingGroupIcons[group.id]} className="assessment-group-icon" /><span>{group.label}</span><span className="count-badge">{group.count}</span>
      </button>)}
  </div>;
}
