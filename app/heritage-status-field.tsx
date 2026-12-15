"use client";
import { useId, useState } from "react";
import { heritageStatuses, type HeritageStatus } from "../lib/heritage";
import { useTaskReadOnly } from "./assessment-field";

export function HeritageStatusField({ value, onChange }: { value: HeritageStatus; onChange: (value: HeritageStatus) => void }) {
  const id = useId(), helpId = useId();
  const [open, setOpen] = useState(false);
  const readOnly = useTaskReadOnly();
  return <div className="assessment-field heritage-status-field" data-field="Historic / protected building">
    <div className="assessment-field-heading"><label htmlFor={id}>Historic / protected building</label><button type="button" className="field-help" aria-label="About historic or protected buildings" title="What does this mean for renovation?" aria-expanded={open} aria-controls={helpId} onClick={() => setOpen(current => !current)}>?</button></div>
    <select id={id} value={value} disabled={readOnly} onChange={event => onChange(event.target.value as HeritageStatus)}>{heritageStatuses.map(status => <option key={status}>{status}</option>)}</select>
    {open && <div id={helpId} className="heritage-help">
      <p><strong>What does this mean?</strong> A historic building has cultural, architectural or historical value. In the Netherlands, a protected building may be a national monument (<em>rijksmonument</em>) or municipal monument (<em>gemeentelijk monument</em>). Extra rules can also apply in a protected town or village area.</p>
      <p>Age alone does not confirm protected status. Check the <a href="https://monumentenregister.cultureelerfgoed.nl/" target="_blank" rel="noopener noreferrer">national monument register</a> and ask the municipality about local protection. Choose Unknown if you have not checked.</p>
      <p><strong>What can this mean for renovation?</strong></p><ul><li>Early consultation with the municipality and possible permits.</li><li>Preserving historic facades, windows, roofs and valuable interior features can limit renovation options.</li><li>Specialist advice on suitable insulation, glazing, solar panels and installations, including moisture and ventilation.</li><li>Possible extra design work, cost and time.</li></ul>
      <p>A Yes answer flags a heritage consideration; the municipality confirms which rules apply to your building and planned work.</p>
      <p><a href="https://www.cultureelerfgoed.nl/onderwerpen/d/duurzaamheid/waar-starten/vergunning" target="_blank" rel="noopener noreferrer">RCE: consultation and permits</a> · <a href="https://www.cultureelerfgoed.nl/onderwerpen/d/duurzaamheid/waar-starten/verduurzamen-van-een-monument-dit-zijn-de-stappen" target="_blank" rel="noopener noreferrer">RCE: renovating a historic building</a></p>
    </div>}
  </div>;
}
