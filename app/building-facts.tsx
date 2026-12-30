import type { Assessment } from "../lib/assessment-model";
import { recordedHeatingSystems } from "../lib/building-facts";
import { energyLabelState } from "../lib/energy-label";
import { EnergyLabelBadge } from "./rating-badges";
import { Icon } from "./icons";

export function BuildingFacts({ record }: { record: Assessment }) {
  const b = record.building, heating = recordedHeatingSystems(record);
  const number = (value: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
  return <section className="building-overview-card" aria-label="Recorded building overview">
    <div className="building-overview-heading"><p className="eyebrow">Building overview</p><h3>{b.name || "Building name unknown"}</h3><p className="muted">{[b.address,b.city].filter(Boolean).join(", ") || "Address not recorded"}</p></div>
    <dl className="building-overview-primary">
      <div><dt><Icon name="grid" />Usable floor area</dt><dd>{b.floorAreaM2 === null ? "Unknown" : number(b.floorAreaM2) + " m²"}</dd></div>
      <div><dt><Icon name="energy" />Recorded energy label</dt><dd><EnergyLabelBadge value={energyLabelState(record).display} /></dd></div>
      <div><dt><Icon name="pipes" />Heating system</dt><dd>{heating.values.length ? heating.values.map(value => <span className="recorded-heating-system" key={value}>{value}</span>) : "Unknown"}</dd>{heating.source === "unknown" && <small>Type not recorded</small>}</div>
    </dl>
    <dl className="building-overview-secondary">
      <div><dt><Icon name="calendar" />Built</dt><dd>{b.constructionYear ?? "Unknown"}</dd></div>
      <div><dt><Icon name="building" />Homes</dt><dd>{b.homes === null ? "Unknown" : number(b.homes)}</dd></div>
      <div><dt><Icon name="structure" />Historic / protected building</dt><dd>{b.heritageStatus ?? "Unknown"}</dd></div>
    </dl>
  </section>;
}
