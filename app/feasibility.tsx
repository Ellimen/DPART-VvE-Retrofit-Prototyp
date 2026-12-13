"use client";
import { useRef, type ReactNode } from "react";
import { Icon } from "./icons";
import { Field } from "./assessment-field";
import { OptionalFields } from "./optional-fields";
import { BuildingReview } from "./assessment";
import { useAssessment } from "./assessment-state";
import { useFeasibility } from "./feasibility-state";
import { feasibilitySteps, type FeasibilityView, type ProjectState, type StepId } from "./prototype";
import { comparisonRows, feasibilityMissing, newScenario, technicalStatuses, costBases, type FeasibilityData, type RenovationScenario } from "../lib/feasibility-model";
import { decisionBriefText } from "../lib/feasibility-brief";
import { FeasibilityOverview, StepExplanation } from "./feasibility-overview";
import { firstChangedStep } from "../lib/feasibility-model";
import { ScenarioMaintenanceCosts, UnassignedMaintenanceCosts } from "./scenario-maintenance-costs";
import { useUpcomingWorkFilter } from "./upcoming-work-filter";

const number = (value: number | null) => value === null ? "Not estimated" : new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
const range = (low: number | null, high: number | null, unit: string) => low === null || high === null ? "Not estimated" : `${number(low)}–${number(high)} ${unit}`;
function Text({ label, value, onChange, multiline = true }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean }) {
  return <Field label={label}>{multiline ? <textarea value={value} rows={3} maxLength={4000} onChange={event => onChange(event.target.value)} /> : <input value={value} maxLength={200} onChange={event => onChange(event.target.value)} />}</Field>;
}
function Amount({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  return <Field label={label}><input type="number" min={0} max={1e12} step="any" value={value ?? ""} placeholder="Unknown" onChange={event => onChange(event.target.value === "" ? null : event.target.valueAsNumber)} /></Field>;
}
function Comparison({ data }: { data: FeasibilityData }) {
  const mixedBasis = new Set(data.scenarios.filter(row => row.costLow !== null || row.costHigh !== null).map(row => row.costBasis)).size > 1;
  return <>{mixedBasis && <p className="muted">Investment figures use different cost bases. Align total and additional investment before comparing options.</p>}<div className="table-wrap" role="region" aria-label="Scenario comparison" tabIndex={0}><table className="comparison-table"><thead><tr><th>Scenario</th><th>Technical status</th><th>Investment</th><th>Annual energy benefit</th><th>Share of baseline</th><th>Open points</th></tr></thead><tbody>
    {comparisonRows(data).map(row => <tr key={row.id}><th>{row.title || "Unnamed scenario"}</th><td>{row.technicalStatus}</td><td>{range(row.costLow, row.costHigh, "EUR")}<small className="cost-basis-label">{row.costBasis}</small></td><td>{row.benefitType}: {range(row.savingsLow, row.savingsHigh, "kWh/year")}</td><td>{row.lowPercent === null || row.highPercent === null ? "Not calculated" : range(row.lowPercent, row.highPercent, "%")}</td><td>{[row.specialistCheck, row.estimateNote].filter(Boolean).join(" · ") || "None recorded"}</td></tr>)}
  </tbody></table></div></>;
}

export function Feasibility({ view, state, assistant }: { view: "feasibility" | FeasibilityView; state: ProjectState; assistant?: ReactNode; onToggle?: (id: StepId) => void; onReset?: () => void }) {
  const building = useAssessment();
  const store = useFeasibility();
  const editor = useRef<HTMLFormElement>(null);
  const step = feasibilitySteps.find(item => item.view === view);
  const index = step ? feasibilitySteps.indexOf(step) : -1;
  const data = store?.draft;
  const detailed = state.detail === "detailed";
  const { upcomingOnly, toggle: toggleUpcomingWork } = useUpcomingWorkFilter(detailed);
  const complete = Boolean(step && store?.completed.includes(step.id));
  const missing = step && data ? feasibilityMissing(data, step.id, building.record ?? undefined) : [];
  const earlierDone = index <= 0 || feasibilitySteps.slice(0, index).every(item => store?.completed.includes(item.id));
  function update(patch: Partial<FeasibilityData>) { store?.setDraft(current => current && ({ ...current, ...patch })); }
  function updateScenario(id: string, patch: Partial<RenovationScenario>) { store?.setDraft(current => current && ({ ...current, scenarios: current.scenarios.map(row => row.id === id ? { ...row, ...patch } : row) })); }
  function addScenario() {
    const row = newScenario(crypto.randomUUID());
    store?.setDraft(current => current && ({ ...current, scenarios: [...current.scenarios, row] }));
    requestAnimationFrame(() => { const element = document.getElementById("scenario-" + row.id) as HTMLDetailsElement | null; if (element) { element.open = true; element.scrollIntoView({ block: "center" }); element.querySelector<HTMLElement>("input")?.focus({ preventScroll: true }); } });
  }
  function removeScenario(id: string) {
    store?.setDraft(current => current && ({ ...current, scenarios: current.scenarios.filter(row => row.id !== id), selectedScenarioId: current.selectedScenarioId === id ? "" : current.selectedScenarioId }));
  }
  function downloadBrief() {
    if (!data || !building.record) return;
    const url = URL.createObjectURL(new Blob([decisionBriefText(building.record, data)], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "scenario-decision.md"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const previous = index === 0 ? { view: "assessment", id: "1.3" } : feasibilitySteps[index - 1];
  const next = feasibilitySteps[index + 1];
  return <section id={view} className="view phase-view" data-phase="2" aria-labelledby={view + "-title"}>
    <div className="breadcrumb"><a href="#workflow">Project workflow</a><span>/</span>{step ? <a href="#feasibility">2.1 Study feasibility</a> : <span>Phase 2 · In-depth</span>}</div>
    <div className="phase-context"><Icon name="search" /><span>Phase 2 · In-depth</span></div>
    <div className="view-heading"><div><p className="eyebrow">{step?.id ?? "2.1"}</p><h1 id={view + "-title"} tabIndex={-1}>{step?.title ?? "Study feasibility"}</h1>{detailed && step?.id !== "2.1.1" && <p className="subtitle">{step?.description ?? "Develop your scenarios, compare their feasibility and prepare a decision for further study."}</p>}</div></div>
    {step && <nav className="step-navigation" aria-label="Workflow step navigation">{previous && <a className="secondary" href={"#" + previous.view}>← Previous · {previous.id}</a>}{next ? <a className="primary" href={"#" + next.view}>Next · {next.id} →</a> : <a className="secondary" href="#workflow">Project workflow →</a>}</nav>}
    {step && data && <div className="assessment-toolbar card"><div><strong>{building.record?.building.name || "Your building"} · {step.id}</strong><p className="muted" role="status">{store?.dirty ? "Unsaved feasibility changes — retained between steps" : store?.message || "Saved feasibility workspace"}</p></div><div className="assessment-buttons"><button type="submit" form="feasibility-editor" className="primary" disabled={store?.loading || store?.saving || !store?.dirty}><Icon name="save" />Save feasibility data</button>{store?.dirty && <button className="secondary" type="button" disabled={store.loading || store.saving} onClick={store.discard}>Discard edits</button>}<button type="button" className="secondary" disabled={store?.loading || store?.saving || store?.dirty || building.dirty || !building.assessmentComplete || !complete && (!earlierDone || !!missing.length)} onClick={() => void store?.complete(step.id, !complete)}>{complete ? "Reopen " : "Complete "}{step.id}</button></div></div>}
    {step && detailed && <details className="step-about"><summary>Purpose and requirements of this step</summary><StepExplanation id={step.id} /></details>}
    {assistant}
    {!building.assessmentComplete && <p className="example-output">Save and complete <a href="#assessment">1.3 Assess the building</a> before completing feasibility steps. You can already prepare your scenarios here.</p>}
    {store?.loading && <p role="status">Loading feasibility data…</p>}
    {store?.error && <div className="form-error" role="alert"><p>{store.error}</p><button className="secondary" type="button" onClick={() => void store.reload()}>{store.dirty ? "Discard draft and reload" : "Reload"}</button></div>}
    {!store && <p role="status">Loading the feasibility workspace…</p>}
    {data && <div className="feasibility-grid feasibility-single"><div className="feasibility-main">
      {!step ? <FeasibilityOverview data={data} building={building.record} completed={store.dirty && store.record ? store.completed.filter(id => feasibilitySteps.findIndex(item => item.id === id) < firstChangedStep(store.record!.data, data)) : store.completed} detailed={detailed} dirty={store.dirty} /> : <>
      <form ref={editor} id="feasibility-editor" onSubmit={event => { event.preventDefault(); void store.save(); }}>
        <fieldset className="assessment-editable" disabled={store.loading || store.saving}><legend className="sr-only">{step.title}</legend>
          {step.id === "2.1.1" && <section className="card"><BuildingReview detail={state.detail} /><div className="review-confirmation"><h3>Does this summary match your building?</h3><a className="secondary" href="#assessment">Edit building data in 1.3</a><OptionalFields title="Review notes (optional)"><div className="field-wide"><Text label="Review notes and information to check" value={data.reviewNotes} onChange={reviewNotes => update({ reviewNotes })} /></div></OptionalFields><label className="feasibility-confirm"><input type="checkbox" checked={data.reviewed} disabled={building.dirty} onChange={event => update({ reviewed: event.target.checked })} /> I reviewed the saved building, maintenance and energy information, including any unknown or outdated details.</label></div></section>}
          {step.id === "2.1.2" && <section className="card"><h2>Renovation scenarios</h2>{detailed && <p className="muted">Describe at least one scenario. Additional alternatives and a maintenance-only baseline are optional. Group measures that should be assessed together; no costs or savings are assumed.</p>}
            {data.scenarios.map((row, i) => <details className="feasibility-scenario" id={"scenario-" + row.id} key={row.id}><summary><span><strong>{row.title || "New scenario " + (i + 1)}</strong><small>{row.measures || "Add the work in scope"}</small></span><Icon name="chevron" /></summary><div className="assessment-fields"><Text label="Scenario name" value={row.title} multiline={false} onChange={title => updateScenario(row.id, { title })} /><div className="field-wide"><Text label="Measures and scope" value={row.measures} onChange={measures => updateScenario(row.id, { measures })} /></div>
              <fieldset className="field-wide component-checklist"><legend>Building components in scope (optional)</legend>{building.record?.components.map(component => <label key={component.id}><input type="checkbox" checked={row.componentIds.includes(component.id)} onChange={event => updateScenario(row.id, { componentIds: event.target.checked ? [...row.componentIds, component.id] : row.componentIds.filter(id => id !== component.id) })} />{component.name || "Unnamed component"}{component.location && " · " + component.location}</label>)}{!building.record?.components.length && <p className="muted">No components recorded in 1.3.</p>}{row.componentIds.filter(id => !building.record?.components.some(component => component.id === id)).map(id => <button key={id} type="button" className="quiet" onClick={() => updateScenario(row.id, { componentIds: row.componentIds.filter(item => item !== id) })}>Remove link to deleted component</button>)}</fieldset>
              <button type="button" className="quiet" onClick={() => removeScenario(row.id)}>Remove scenario</button></div></details>)}
            {!data.scenarios.length && <p>No scenarios defined yet.</p>}<button className="secondary" type="button" disabled={data.scenarios.length >= 20} onClick={addScenario}>Add scenario</button>
          </section>}
          {step.id === "2.1.3" && <section className="card"><h2>Technical checks</h2>{detailed && <p className="muted">Record a finding for each option. Flag specialist work for 2.2 where needed; preparing this screening does not claim that a specialist assessment has already been completed.</p>}{!data.scenarios.length && <p><a href="#feasibility-2">Define scenarios in 2.1.2</a> first.</p>}
            {data.scenarios.map(row => <details className="feasibility-scenario" key={row.id}><summary><span><strong>{row.title || "Unnamed scenario"}</strong><small>{row.technicalStatus}</small></span><Icon name="chevron" /></summary><div className="assessment-fields"><Field label="Technical status"><select value={row.technicalStatus} onChange={event => updateScenario(row.id, { technicalStatus: event.target.value as RenovationScenario["technicalStatus"] })}>{technicalStatuses.map(status => <option key={status}>{status}</option>)}</select></Field><div className="field-wide"><Text label="Technical finding" value={row.technicalFinding} onChange={technicalFinding => updateScenario(row.id, { technicalFinding })} /></div><div className="field-wide"><Text label="Specialist check or open technical question" value={row.specialistCheck} onChange={specialistCheck => updateScenario(row.id, { specialistCheck })} /></div>{row.componentIds.map(id => building.record?.components.find(component => component.id === id)).filter(Boolean).map(component => <p className="muted field-wide" key={component!.id}><strong>{component!.name} · 1.3:</strong> {[component!.notes, component!.insulation].filter(Boolean).join(" · ") || "No technical notes recorded."}</p>)}</div></details>)}
          </section>}
          {step.id === "2.1.4" && <section className="card"><h2>Costs and energy comparison</h2>{detailed && <p className="muted">Record whether figures are total investment or additional investment above planned maintenance. Compare annual energy benefits on the same stated scope. Leave unknown figures empty and explain what is missing.</p>}<div className="assessment-fields"><Text label="Energy baseline and scope" multiline={false} value={data.baselineScope} onChange={baselineScope => update({ baselineScope })} /><Amount label="Annual baseline (kWh, optional)" value={data.baselineKwh} onChange={baselineKwh => update({ baselineKwh })} /></div>
            <details className="building-group"><summary><Icon name="energy" /><span>Recorded energy use from 1.3</span><Icon name="chevron" /></summary><div className="reading-body">{building.record?.energy.map(row => <p key={row.id}><strong>{row.carrier} · {row.scope}</strong>: {number(row.amount)} {row.unit} · {row.periodStart || "Start unknown"} – {row.periodEnd || "End unknown"}{row.amount !== null && row.unit !== "m³" && /^\d{4}-01-01$/.test(row.periodStart) && row.periodEnd === row.periodStart.slice(0, 4) + "-12-31" && <button type="button" className="quiet" onClick={() => update({ baselineScope: `${row.carrier} · ${row.scope} (${row.periodStart.slice(0, 4)})`, baselineKwh: row.amount! * (row.unit === "MWh" ? 1000 : 1) })}>Use this yearly baseline</button>}</p>)}{!building.record?.energy.length && <p>No consumption records.</p>}</div></details>
            {data.scenarios.map(row => <details className="feasibility-scenario" key={row.id}><summary><span><strong>{row.title || "Unnamed scenario"}</strong><small>{row.technicalStatus === "Not feasible" ? "Excluded after technical screening" : range(row.costLow, row.costHigh, "EUR") + " · " + row.costBasis}</small></span><Icon name="chevron" /></summary><div className="assessment-fields"><ScenarioMaintenanceCosts building={building.record} componentIds={row.componentIds} detailed={detailed} costBasis={row.costBasis} upcomingOnly={upcomingOnly} onToggleUpcoming={toggleUpcomingWork} /><Field label="Investment basis"><select value={row.costBasis} onChange={event => updateScenario(row.id, { costBasis: event.target.value as RenovationScenario["costBasis"] })}>{costBases.map(basis => <option key={basis}>{basis}</option>)}</select></Field><Amount label="Investment — low (EUR)" value={row.costLow} onChange={costLow => updateScenario(row.id, { costLow })} /><Amount label="Investment — high (EUR)" value={row.costHigh} onChange={costHigh => updateScenario(row.id, { costHigh })} /><Field label="Energy benefit type"><select value={row.benefitType} onChange={event => updateScenario(row.id, { benefitType: event.target.value as RenovationScenario["benefitType"] })}><option>Energy savings</option><option>Energy generation</option></select></Field><Amount label="Annual energy benefit — low (kWh/year)" value={row.savingsLow} onChange={savingsLow => updateScenario(row.id, { savingsLow })} /><Amount label="Annual energy benefit — high (kWh/year)" value={row.savingsHigh} onChange={savingsHigh => updateScenario(row.id, { savingsHigh })} /><div className="field-wide"><Text label="Assumptions or why an estimate is unknown" value={row.estimateNote} onChange={estimateNote => updateScenario(row.id, { estimateNote })} /></div><OptionalFields title="Estimate source (optional)"><Text label="Source reference" value={row.source} onChange={source => updateScenario(row.id, { source })} /></OptionalFields></div></details>)}
            <UnassignedMaintenanceCosts building={building.record} detailed={detailed} upcomingOnly={upcomingOnly} onToggleUpcoming={toggleUpcomingWork} />
            {!!data.scenarios.length && <Comparison data={data} />}
          </section>}
          {step.id === "2.1.5" && <section className="card"><h2>Proposed scenario for further study</h2><div className="assessment-fields"><Field label="Preferred scenario"><select value={data.selectedScenarioId} onChange={event => update({ selectedScenarioId: event.target.value })}><option value="">Choose a scenario</option>{data.scenarios.map(row => <option key={row.id} value={row.id} disabled={row.technicalStatus === "Not feasible"}>{row.title || "Unnamed scenario"}{row.technicalStatus === "Not feasible" ? " · Not feasible" : ""}</option>)}</select></Field><div className="field-wide"><Text label="Reason for the proposed choice" value={data.decisionReason} onChange={decisionReason => update({ decisionReason })} /></div><div className="field-wide"><Text label="Questions for the owners meeting (optional)" value={data.decisionQuestions} onChange={decisionQuestions => update({ decisionQuestions })} /></div></div>
            <Comparison data={data} /><p className="example-output">D2 selects a scenario to work out further. This draft does not record a vote or approve renovation work.</p><details className="building-group"><summary><Icon name="note" /><span>Decision brief preview</span><Icon name="chevron" /></summary><pre className="decision-brief-preview">{building.record ? decisionBriefText(building.record, data) : "Loading building record…"}</pre></details><button type="button" className="secondary" disabled={!data.selectedScenarioId || !data.decisionReason} onClick={downloadBrief}>Download decision brief</button>
          </section>}
        </fieldset>
      </form>
      </>}
    </div></div>}
  </section>;
}
