"use client";
import { useEffect, useState } from "react";
import { useProject } from "./project-context";
import { Icon } from "./icons";
import type { RenovationScenario } from "../lib/feasibility-model";
import { technicalFields, technicalNoticePrefix, matchingTechnicalSources, technicalScopePatch } from "../lib/technical-provenance";

const labels = { technicalStatus: "Technical status", technicalFinding: "Technical finding", specialistCheck: "Specialist check or open technical question" };
export function ScenarioTechnicalOrigin({ scenario, complete, onChange }: { scenario: RenovationScenario; complete: boolean; onChange: (patch: Partial<RenovationScenario>) => void }) {
  const project = useProject(), key = project.key(technicalNoticePrefix + scenario.id);
  const matching = matchingTechnicalSources(scenario), signature = JSON.stringify(matching);
  const [acknowledged, setAcknowledged] = useState<Record<string, string>>({});
  useEffect(() => { try { const saved = localStorage.getItem(key); if (saved) setAcknowledged(current => ({ ...current, [key]: saved })); } catch {} }, [key]);
  const patch = technicalScopePatch(scenario);
  if (!matching.length) {
    if (!technicalFields.some(field => patch[field])) return null;
    return <aside className="scenario-estimate-origin field-wide" aria-label="Technical checks in the scenario scope">
      <strong>Technical checks already described in this scenario</strong>
      <p>Measures and scope in Define scenarios (2.1.2) already includes checks needed before implementation. You can prepare the missing technical fields from that text, then review and save them here.</p>
      <details><summary>Read the checks from the saved scenario scope</summary><blockquote>{patch.specialistCheck || patch.technicalFinding}</blockquote>{scenario.source && <p>Recorded scenario source: {scenario.source}</p>}</details>
      <button type="button" className="secondary" disabled={complete} onClick={() => onChange(patch)}><Icon name="note" />Use these checks for review</button>
    </aside>;
  }
  if (acknowledged[key] === signature) return null;
  const documents = [...new Set(matching.filter(entry => entry.origin === "document").map(entry => entry.source))];
  const steps = [...new Set(matching.flatMap(entry => entry.acceptedInStep ? [entry.acceptedInStep] : []))];
  return <aside className="scenario-estimate-origin field-wide" aria-label="Where the technical information comes from">
    <strong>Technical information carried forward</strong>
    <p>{documents.length ? <>You accepted this information in Mr VvE from <b>{documents.join("; ")}</b>{steps.length ? " in step " + steps.join(", ") : " earlier"}. These technical fields were carried forward for review here.</> : <>These fields were prepared from the scenario's saved Measures and scope in Define scenarios (2.1.2). Review them here before completing this task.</>}</p>
    <details><summary>Show the fields and source passages</summary><ul>{matching.map(entry => <li key={entry.field}><b>{labels[entry.field]}</b>: {entry.value}<br/><span>{entry.source}</span><blockquote>{entry.quote}</blockquote></li>)}</ul></details>
    <p>This is preliminary information. The recorded checks still need to be reviewed; importing them does not complete this task or confirm feasibility.</p>
    <button type="button" className="secondary estimate-origin-understood" onClick={() => { setAcknowledged(current => ({ ...current, [key]: signature })); try { localStorage.setItem(key, signature); } catch {} }}><Icon name="check" />Understood</button>
  </aside>;
}
