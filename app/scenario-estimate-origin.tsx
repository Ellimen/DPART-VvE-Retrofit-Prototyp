"use client";
import { useEffect, useState } from "react";
import { useProject } from "./project-context";
import { estimateNoticePrefix, estimateNoticeSignature, matchingEstimateSources, estimateAcceptanceText } from "../lib/estimate-notice";
import { Icon } from "./icons";
import type { RenovationScenario } from "../lib/feasibility-model";

const labels = { costLow: "Investment - low", costHigh: "Investment - high", savingsLow: "Annual energy benefit - low", savingsHigh: "Annual energy benefit - high", costBasis: "Investment basis" };

export function ScenarioEstimateOrigin({ scenario }: { scenario: RenovationScenario }) {
  const project = useProject();
  const key = project.key(estimateNoticePrefix + scenario.id), signature = estimateNoticeSignature(scenario);
  const [acknowledged, setAcknowledged] = useState<Record<string, string>>({});
  useEffect(() => {
    try { const saved = localStorage.getItem(key); if (saved) setAcknowledged(current => ({ ...current, [key]: saved })); } catch { /* Dismissal still works during this visit. */ }
  }, [key]);
  function acknowledge() {
    setAcknowledged(current => ({ ...current, [key]: signature }));
    try { localStorage.setItem(key, signature); } catch { /* Keep the local dismissal if storage is unavailable. */ }
  }
  const recorded = scenario.estimateProvenance ?? [];
  const matching = matchingEstimateSources(scenario);
  const changed = recorded.length > matching.length;
  const hasFigures = [scenario.costLow, scenario.costHigh, scenario.savingsLow, scenario.savingsHigh].some(value => value !== null);
  if (!hasFigures && !recorded.length || matching.length > 0 && acknowledged[key] === signature) return null;
  const sources = [...new Set(matching.map(entry => entry.source))];
  return <aside className="scenario-estimate-origin field-wide" aria-label="Where the estimates come from">
    <strong>{matching.length ? "Figures carried forward from your sources" : changed ? "Estimates edited after import" : "Source information for these estimates"}</strong>
    {matching.length ? <>
      <p>You accepted these figures {estimateAcceptanceText(scenario)} from <b>{sources.join("; ")}</b>. Figures accepted with your scenarios in an earlier step are carried forward, which is why these fields are already filled in. Review them here before using them.</p>
      <details><summary>Show the fields and source passages</summary><ul>{matching.map(entry => <li key={entry.field}><b>{labels[entry.field]}</b>: {entry.value} {entry.field.startsWith("cost") && entry.field !== "costBasis" ? "EUR" : entry.field.startsWith("savings") ? "kWh/year" : ""}<br/><span>{entry.source}{entry.origin === "message" ? " (your message)" : ""}</span><blockquote>{entry.quote}</blockquote></li>)}</ul></details>
      {changed && <p>Some figures have changed since import. The passages above apply only to the matching values listed.</p>}
      <button type="button" className="secondary estimate-origin-understood" onClick={acknowledge}><Icon name="check" />Understood</button>
    </> : scenario.source.trim() ? <>
      <p>{changed ? "The figures have changed since import. The saved source note is retained for reference; it does not confirm the edited values." : "Figures can already be saved when a scenario is created or imported. Check the saved reference and assumptions before using them."}</p>
      <p className="estimate-reference">{scenario.source.replace(/^AI draft; review required\.\s*/, "").split("\n")[0].slice(0, 250)}</p>
      <details><summary>Read the saved scenario source note</summary><p className="estimate-source-note">{scenario.source}</p></details>
    </> : <p>No source is recorded for the current figures. Check the estimates and their assumptions; a source reference can be added below.</p>}
  </aside>;
}
