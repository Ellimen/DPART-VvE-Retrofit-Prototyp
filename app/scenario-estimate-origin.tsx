import type { RenovationScenario } from "../lib/feasibility-model";

const labels = { costLow: "Investment - low", costHigh: "Investment - high", savingsLow: "Annual energy benefit - low", savingsHigh: "Annual energy benefit - high", costBasis: "Investment basis" };

export function ScenarioEstimateOrigin({ scenario }: { scenario: RenovationScenario }) {
  const recorded = scenario.estimateProvenance ?? [];
  const matching = recorded.filter(entry => scenario[entry.field] === entry.value && (!entry.costBasis || entry.costBasis === scenario.costBasis) && (!entry.benefitType || entry.benefitType === scenario.benefitType));
  const changed = recorded.length > matching.length;
  const hasFigures = [scenario.costLow, scenario.costHigh, scenario.savingsLow, scenario.savingsHigh].some(value => value !== null);
  if (!hasFigures && !recorded.length) return null;
  const sources = [...new Set(matching.map(entry => entry.source))];
  return <aside className="scenario-estimate-origin field-wide" aria-label="Where the estimates come from">
    <strong>{matching.length ? "Figures carried forward from your sources" : changed ? "Estimates edited after import" : "Source information for these estimates"}</strong>
    {matching.length ? <>
      <p>You accepted these figures in Mr VvE from <b>{sources.join("; ")}</b>. They are shown again here for review.</p>
      <details><summary>Show the fields and source passages</summary><ul>{matching.map(entry => <li key={entry.field}><b>{labels[entry.field]}</b>: {entry.value} {entry.field.startsWith("cost") && entry.field !== "costBasis" ? "EUR" : entry.field.startsWith("savings") ? "kWh/year" : ""}<br/><span>{entry.source}{entry.origin === "message" ? " (your message)" : ""}</span><blockquote>{entry.quote}</blockquote></li>)}</ul></details>
      {changed && <p>Some figures have changed since import. The passages above apply only to the matching values listed.</p>}
    </> : scenario.source.trim() ? <>
      <p>{changed ? "The figures have changed since import. The saved source note is retained for reference; it does not confirm the edited values." : "Figures can already be saved when a scenario is created or imported. Check the saved reference and assumptions before using them."}</p>
      <p className="estimate-reference">{scenario.source.replace(/^AI draft; review required\.\s*/, "").split("\n")[0].slice(0, 250)}</p>
      <details><summary>Read the saved scenario source note</summary><p className="estimate-source-note">{scenario.source}</p></details>
    </> : <p>No source is recorded for the current figures. Check the estimates and their assumptions; a source reference can be added below.</p>}
  </aside>;
}
