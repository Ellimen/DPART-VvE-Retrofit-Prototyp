"use client";
import type { Assessment } from "../lib/assessment-model";
import { buildingGroups, componentGroup, type GroupFilter } from "../lib/assessment-groups";
import { energyLabelState } from "../lib/energy-label";
import { EnergyLabelBadge } from "./rating-badges";
import { Icon, buildingGroupIcons } from "./icons";

export function BuildingVisualSummary({ record, onOpenGroup, onOpenEnergy }: {
  record: Assessment; onOpenGroup: (group: GroupFilter) => void; onOpenEnergy: () => void;
}) {
  const b = record.building;
  const groups = buildingGroups.map(group => ({ ...group, rows: record.components.filter(row => componentGroup(row) === group.id) })).filter(group => group.rows.length);
  return <section className="building-visual-summary" aria-label="Building at a glance">
    <div className="building-visual-top">
      <figure className="building-diagram">
        <svg viewBox="0 0 260 205" role="img" aria-label="Schematic apartment building">
          <path className="diagram-ground" d="M18 185h224" />
          <path className="diagram-roof" d="m43 52 87-33 87 33v9H43z" />
          <rect className="diagram-wall" x="48" y="61" width="164" height="124" rx="3" />
          {[0,1,2].map(row => [0,1,2,3].map(col => <rect className="diagram-window" key={row + ":" + col} x={65 + col * 37} y={78 + row * 30} width="20" height="18" rx="2" />))}
          <path className="diagram-door" d="M119 185v-27h24v27" />
        </svg>
        <figcaption>Schematic view · labels use saved records</figcaption>
      </figure>
      <div className="building-visual-details"><p className="eyebrow">Building at a glance</p><h3>{b.name || "Building name unknown"}</h3><p className="muted">{[b.address,b.city].filter(Boolean).join(", ") || "Address not recorded"}</p>
        <dl className="building-visual-facts">
          <div><dt>Built</dt><dd>{b.constructionYear ?? "Unknown"}</dd></div>
          <div><dt>Homes</dt><dd>{b.homes ?? "Unknown"}</dd></div>
          <div><dt>Usable floor area</dt><dd>{b.floorAreaM2 === null ? "Unknown" : b.floorAreaM2 + " m²"}</dd></div>
          <div><dt>Historic / protected building</dt><dd>{b.heritageStatus ?? "Unknown"}</dd></div>
          <div><dt>Recorded energy label</dt><dd><EnergyLabelBadge value={energyLabelState(record).display} /></dd></div>
        </dl><button type="button" className="secondary" onClick={onOpenEnergy}><Icon name="energy" />View energy records ({record.energy.length})</button>
      </div>
    </div>
    {groups.length > 0 && <><p className="building-visual-caption">Explore the recorded components. Condition scores run from 1 (excellent) to 6 (very poor).</p><div className="building-visual-components">{groups.map(group => {
      const known = group.rows.flatMap(row => row.condition === null ? [] : [row.condition]);
      const low = known.length ? Math.min(...known) : null, high = known.length ? Math.max(...known) : null;
      const unknown = group.rows.length - known.length;
      return <button type="button" className="secondary building-visual-component" key={group.id} onClick={() => onOpenGroup(group.id)}><Icon name={buildingGroupIcons[group.id]} /><span><strong>{group.label}</strong><small>{group.rows.length} {group.rows.length === 1 ? "component" : "components"} · {low === null ? "Condition unknown" : "Recorded scores: " + low + (high !== low ? "–" + high : "")}{unknown > 0 && known.length > 0 ? " · " + unknown + " without a score" : ""}</small></span><span aria-hidden="true">→</span></button>;
    })}</div></>}
  </section>;
}
