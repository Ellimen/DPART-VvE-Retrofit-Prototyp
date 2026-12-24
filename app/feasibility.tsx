"use client";
import { scenarioDocumentHelp } from "../lib/scenario-documents";
import { TaskIntroduction } from "./task-introduction";
import { useRef, useState, useEffect, type ReactNode } from "react";
import { Icon } from "./icons";
import { TaskFeedback, DraftEditControls } from "./task-feedback";
import { TaskHeading } from "./task-heading";
import { feasibilityFieldErrors } from "../lib/feasibility-validation";
import { TaskFooter } from "./task-timeline";
import { Field, TaskEditScope } from "./assessment-field";
import { OptionalFields } from "./optional-fields";
import { BuildingReview } from "./assessment";
import { useAssessment } from "./assessment-state";
import { useFeasibility } from "./feasibility-state";
import { feasibilitySteps, type FeasibilityView, type ProjectState, type StepId } from "./prototype";
import { feasibilityMissing, newScenario, technicalStatuses, costBases, type FeasibilityData, type RenovationScenario } from "../lib/feasibility-model";
import { decisionBriefText } from "../lib/feasibility-brief";
import { DecisionDownload, decisionDownloadEvent } from "./decision-download";
import { ChatMarkdown } from "./chat-markdown";
import { FeasibilityOverview } from "./feasibility-overview";
import { firstChangedStep } from "../lib/feasibility-model";
import { ScenarioMaintenanceCosts, UnassignedMaintenanceCosts } from "./scenario-maintenance-costs";
import { useUpcomingWorkFilter } from "./upcoming-work-filter";
import { DecisionWorkspace, type DecisionSection } from "./decision-workspace";
import { ScenarioWorkspace } from "./scenario-workspace";
import { ScenarioDecisionChoice } from "./scenario-decision";
import { ScenarioEstimateOrigin } from "./scenario-estimate-origin";
import { scenarioSelectionIds, scenarioSelectionPatch } from "../lib/feasibility-model";
import { ScenarioComponents } from "./scenario-components";
import { ScenarioTechnicalRecords } from "./scenario-technical-records";
import { technicalStatusQuestion } from "../lib/scenario-technical-records";
import type { AskFieldHelp } from "../lib/field-help";

const number = (value: number | null) => value === null ? "Not estimated" : new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
const range = (low: number | null, high: number | null, unit: string) => low === null || high === null ? "Not estimated" : `${number(low)}–${number(high)} ${unit}`;
function Text({ label, value, onChange, multiline = true }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean }) {
  return <Field label={label}>{multiline ? <textarea value={value} rows={3} maxLength={4000} onChange={event => onChange(event.target.value)} /> : <input value={value} maxLength={200} onChange={event => onChange(event.target.value)} />}</Field>;
}
function Amount({ label, value, onChange, error, fieldKey }: { label: string; value: number | null; onChange: (value: number | null) => void; error?: string; fieldKey?: string }) {
  return <Field label={label} error={error} fieldKey={fieldKey}><input type="number" min={0} max={1e12} step="any" value={value ?? ""} placeholder="Unknown" onChange={event => onChange(event.target.value === "" ? null : event.target.valueAsNumber)} /></Field>;
}
function ScenarioDocumentUpload({ view, complete, busy }: { view: string; complete: boolean; busy: boolean }) {
  const help = scenarioDocumentHelp(view);
  if (!help) return null;
  return <div className="scenario-document"><div><h3>{help.title}</h3><p>Upload a PDF, Word or Excel file to Mr VvE. {help.instruction}</p></div><button type="button" className="secondary" disabled={complete || busy} onClick={() => window.dispatchEvent(new CustomEvent("vve:attach-step-files", { detail: { view } }))}><Icon name="upload" />{help.button}</button>{complete && <p className="muted">{help.reopen}</p>}{busy && <p className="muted">Wait for Mr VvE to finish before attaching another document.</p>}</div>;
}
function Comparison({ data }: { data: FeasibilityData }) {
  const mixedBasis = new Set(data.scenarios.filter(row => row.costLow !== null || row.costHigh !== null).map(row => row.costBasis)).size > 1;
  return <>{mixedBasis && <p className="muted">Investment figures use different cost bases. Align total and additional investment before comparing options.</p>}<div className="table-wrap" role="region" aria-label="Scenario comparison" tabIndex={0}><table className="comparison-table"><thead><tr><th>Scenario</th><th>Technical status</th><th>Investment</th><th>Annual energy benefit</th><th>Open points</th></tr></thead><tbody>
    {data.scenarios.map(row => <tr key={row.id}><th>{row.title || "Unnamed scenario"}</th><td>{row.technicalStatus}</td><td>{range(row.costLow, row.costHigh, "EUR")}<small className="cost-basis-label">{row.costBasis}</small></td><td>{row.benefitType}: {range(row.savingsLow, row.savingsHigh, "kWh/year")}</td><td>{[row.specialistCheck, row.estimateNote].filter(Boolean).join(" · ") || "None recorded"}</td></tr>)}
  </tbody></table></div></>;
}

export function Feasibility({ view, state, assistant, onAskField, projectName, introductionBlocked = false, assistantBusy = false }: { introductionBlocked?: boolean; assistantBusy?: boolean; projectName?: string; view: "feasibility" | FeasibilityView; state: ProjectState; assistant?: ReactNode; onAskField?: AskFieldHelp; onToggle?: (id: StepId) => void; onReset?: () => void }) {
  const building = useAssessment();
  const store = useFeasibility();
  const editor = useRef<HTMLFormElement>(null);
  const step = feasibilitySteps.find(item => item.view === view);
  const index = step ? feasibilitySteps.indexOf(step) : -1;
  const data = store?.draft;
  const selectedIds = data ? scenarioSelectionIds(data) : [];
  const choiceReady = Boolean(data && selectedIds.length && selectedIds.every(id => data.scenarios.some(row => row.id === id && row.technicalStatus !== "Not feasible")));
  const [localScenarioId, setLocalScenarioId] = useState("");
  const [decisionSection, setDecisionSection] = useState<DecisionSection>("choice");
  const activeScenarioId = store?.activeScenarioId || localScenarioId;
  function selectScenario(id: string) { setLocalScenarioId(id); store?.setActiveScenarioId?.(id); }
  useEffect(() => { const navigate = (event: Event) => { const target = (event as CustomEvent).detail; if (!target || target.assessment) return; if (target.scenarioId) selectScenario(target.scenarioId); if (target.decision) setDecisionSection(target.decision); requestAnimationFrame(() => { const root = target.id ? document.getElementById(target.id) : document.querySelector<HTMLElement>(target.decision ? ".decision-workspace" : "#scenario-panel"); const field = Array.from(root?.querySelectorAll<HTMLElement>("[data-field]") ?? []).find(row => row.dataset.field === target.field); const control = field?.querySelector<HTMLElement>("input,select,textarea") ?? root; for (let parent = (field ?? root) as HTMLElement | null; parent; parent = parent.parentElement) if (parent instanceof HTMLDetailsElement) parent.open = true; control?.focus(); (field ?? root)?.scrollIntoView({ block: "center" }); }); }; window.addEventListener("open-task-target", navigate); return () => window.removeEventListener("open-task-target", navigate); }, [view]);
  const detailed = state.detail === "detailed";
  const { upcomingOnly, toggle: toggleUpcomingWork } = useUpcomingWorkFilter(detailed);
  const [showValidation, setShowValidation] = useState(false);
  const fieldErrors = data ? feasibilityFieldErrors(data) : [];
  function openFieldError(issue: typeof fieldErrors[number]) {
    if (issue.scenarioId) selectScenario(issue.scenarioId);
    if (["costLow","costHigh","savingsLow","savingsHigh"].includes(issue.field) && view !== "feasibility-4") { window.location.hash = "feasibility-4?scenario=" + encodeURIComponent(issue.scenarioId ?? "") + "&field=" + issue.field; return; }
    requestAnimationFrame(() => { const element = document.querySelector<HTMLElement>('#scenario-panel [data-field-key="' + issue.field + '"] input'); element?.focus(); element?.scrollIntoView({ block: "center" }); });
  }
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.split("?")[1]);
    const field = params.get("field"), scenarioId = params.get("scenario");
    if (view === "feasibility-4" && field && ["costLow","costHigh","savingsLow","savingsHigh"].includes(field)) { setShowValidation(true); openFieldError({ field, scenarioId:scenarioId ?? undefined, label:"", message:"" }); }
  }, [view]);
  const complete = Boolean(step && store?.completed.includes(step.id));
  const missing = step && data ? feasibilityMissing(data, step.id, building.record ?? undefined) : [];
  const earlierDone = index <= 0 || feasibilitySteps.slice(0, index).every(item => store?.completed.includes(item.id));
  function update(patch: Partial<FeasibilityData>) { if (complete) return; store?.setDraft(current => current && ({ ...current, ...patch })); }
  function updateScenario(id: string, patch: Partial<RenovationScenario>) { if (complete) return; store?.setDraft(current => current && ({ ...current, scenarios: current.scenarios.map(row => row.id === id ? { ...row, ...patch } : row) })); }
  function addScenario() {
    if (complete) return;
    const row = newScenario(crypto.randomUUID());
    store?.setDraft(current => current && ({ ...current, scenarios: [...current.scenarios, row] }));
    selectScenario(row.id);
    requestAnimationFrame(() => { const element = document.getElementById("scenario-panel"); if (element) { element.scrollIntoView({ block: "center" }); element.querySelector<HTMLElement>("input")?.focus({ preventScroll: true }); } });
  }
  function removeScenario(id: string) {
    if (complete) return;
    const remaining = data?.scenarios.filter(row => row.id !== id) ?? [];
    const next = remaining[Math.min(data?.scenarios.findIndex(row => row.id === id) ?? 0, remaining.length - 1)];
    store?.setDraft(current => current && ({ ...current, scenarios: current.scenarios.filter(row => row.id !== id), ...scenarioSelectionPatch(scenarioSelectionIds(current).filter(selected => selected !== id)) }));
    selectScenario(next?.id ?? "");
    requestAnimationFrame(() => document.getElementById(next ? "scenario-choice-" + next.id : "scenario-add")?.focus());
  }
  function downloadBrief() { window.dispatchEvent(new Event(decisionDownloadEvent)); }
  async function toggleCompletion() {
    if (!step || !store) return;
    const result = await store.complete(step.id, !complete);
    if (!complete && step.id === "2.1.5" && result?.completed.includes(step.id)) downloadBrief();
  }
  const finished = building.assessmentComplete && store?.completed.length === feasibilitySteps.length;
  const download = <button type="button" className="primary" disabled={!building.record || !data || !choiceReady || !data.decisionReason.trim()} onClick={downloadBrief} aria-haspopup="dialog"><Icon name="arrowDown" />Download decision brief (PDF / Word)</button>;
  return <section id={view} className="view phase-view" data-phase="2" aria-labelledby={view + "-title"}>
    <TaskHeading id={step?.id ?? "2.1"} title={step?.title ?? "Study feasibility"} titleId={view + "-title"} />
    {finished && !step && <div className="brief-download">{download}</div>}
    {assistant}
    {(view === "feasibility-5" || !step) && <DecisionDownload building={building.record} data={data} projectName={projectName} ready={Boolean(building.record && data && choiceReady && data.decisionReason.trim())} completed={complete || Boolean(finished)} />}
    {step && <TaskIntroduction step={step.id} detailed={detailed} blocked={introductionBlocked || Boolean(store?.loading) || building.loading} />}
    {!building.assessmentComplete && <p className="example-output">Save and complete <a href="#assessment">1.3 Assess the building</a> before completing feasibility steps. You can already prepare your scenarios here.</p>}
    {store?.loading && <p role="status">Loading feasibility data…</p>}
    {store?.error && <div className="form-error" role="alert"><p>{store.error}</p><button className={store.dirty ? "secondary action-danger" : "secondary"} type="button" onClick={() => void store.reload()}>{store.dirty ? "Discard draft and reload" : "Reload"}</button></div>}
    {!store && <p role="status">Loading the feasibility workspace…</p>}
    {data && <div className="feasibility-grid feasibility-single"><div className="feasibility-main">
      {!step ? <FeasibilityOverview data={data} building={building.record} assessmentComplete={building.assessmentComplete && !building.loading} completed={store.dirty && store.record ? store.completed.filter(id => feasibilitySteps.findIndex(item => item.id === id) < firstChangedStep(store.record!.data, data)) : store.completed} detailed={detailed} dirty={store.dirty} /> : <>
      <TaskEditScope readOnly={complete}><form ref={editor} id="feasibility-editor" onSubmit={event => { event.preventDefault(); if (!complete) { if (fieldErrors.length) { setShowValidation(true); openFieldError(fieldErrors[0]); } else void store.save(); } }}>
        {showValidation && fieldErrors.length > 0 && <div className="form-error field-error-summary" role="alert"><p>Correct these fields before saving:</p><ul>{fieldErrors.map(issue => <li key={issue.scenarioId + ":" + issue.field}><button type="button" className="quiet" onClick={() => openFieldError(issue)}>{issue.label}: {issue.message}</button></li>)}</ul></div>}
        <fieldset className="assessment-editable" disabled={store.loading || store.saving}><legend className="sr-only">{step.title}</legend>
          {step.id === "2.1.1" && <section className="card"><BuildingReview detail={state.detail} onConfirmReview={() => { const checkbox = document.getElementById("review-confirmation-checkbox"); checkbox?.scrollIntoView({ block: "center" }); checkbox?.focus({ preventScroll: true }); }} /><div className="review-confirmation" id="review-confirmation"><p className="eyebrow">Finish your building review</p><h3>Confirm your review</h3><p>After checking the summary, select the checkbox below. Then choose Save feasibility data and Complete 2.1.1 in the bottom bar.</p><label className="feasibility-confirm review-checkbox"><input id="review-confirmation-checkbox" type="checkbox" checked={data.reviewed} disabled={complete || building.dirty} onChange={event => update({ reviewed: event.target.checked })} /><span><strong>I have reviewed the building information.</strong><small>This includes maintenance, energy use and any unknown or outdated details.</small></span></label><OptionalFields title="Review notes (optional)"><div className="field-wide"><Text label="Review notes and information to check" value={data.reviewNotes} onChange={reviewNotes => update({ reviewNotes })} /></div></OptionalFields><details className="step-about"><summary>Need to correct building information?</summary><p>Open the building record only if you found information that needs changing. Otherwise, stay here and confirm your review.</p><a className="secondary" href="#assessment">Update building information in 1.3</a></details></div></section>}
          {step.id === "2.1.2" && <section className="card"><h2>Renovation scenarios</h2><ScenarioDocumentUpload view={view} complete={complete} busy={assistantBusy} /><details className="step-about"><summary>What to enter</summary><p className="muted">Describe at least one scenario. Additional alternatives and a maintenance-only baseline are optional. Group measures that should be assessed together; no costs or savings are assumed.</p></details>
            <ScenarioWorkspace scenarios={data.scenarios} selectedId={activeScenarioId} onSelect={selectScenario} describe={row => row.measures || "Add the work in scope"} onAdd={addScenario} addDisabled={complete || data.scenarios.length >= 20}>{row => <div className="assessment-fields"><Text label="Scenario name" value={row.title} multiline={false} onChange={title => updateScenario(row.id, { title })} /><div className="field-wide"><Text label="Measures and scope" value={row.measures} onChange={measures => updateScenario(row.id, { measures })} /></div>
              <ScenarioComponents scenario={row} components={building.record?.components ?? []} buildingRevision={building.record?.building.revision ?? 0} buildingDirty={building.dirty} showAiSuggestions={state.delivery === "auto"} onChange={componentIds => updateScenario(row.id, { componentIds })} />
              <button type="button" className="quiet action-danger" disabled={complete} onClick={() => removeScenario(row.id)}>Remove scenario</button></div>}</ScenarioWorkspace>
          </section>}
          {step.id === "2.1.3" && <section className="card"><h2>Technical checks</h2><ScenarioDocumentUpload view={view} complete={complete} busy={assistantBusy} /><p className="muted">Check whether each option fits the building. For linked components, the recorded condition and maintenance below help you identify what needs checking before the option is developed further.</p><details className="step-about"><summary>What to enter</summary><p className="muted">Record a finding for each option. Flag specialist work for 2.2 where needed; preparing this screening does not claim that a specialist assessment has already been completed.</p></details>
            <ScenarioWorkspace scenarios={data.scenarios} selectedId={activeScenarioId} onSelect={selectScenario} describe={row => row.technicalStatus} empty={<p><a href="#feasibility-2">Define scenarios in 2.1.2</a> first.</p>}>{row => <div className="assessment-fields"><Field label="Technical status" helpControls="step-chat" onHelp={onAskField ? () => onAskField(technicalStatusQuestion(row)) : undefined}><select value={row.technicalStatus} onChange={event => updateScenario(row.id, { technicalStatus: event.target.value as RenovationScenario["technicalStatus"] })}>{technicalStatuses.map(status => <option key={status}>{status}</option>)}</select></Field><div className="field-wide"><Text label="Technical finding" value={row.technicalFinding} onChange={technicalFinding => updateScenario(row.id, { technicalFinding })} /></div><div className="field-wide"><Text label="Specialist check or open technical question" value={row.specialistCheck} onChange={specialistCheck => updateScenario(row.id, { specialistCheck })} /></div><ScenarioTechnicalRecords detailed={detailed} scenario={row} components={building.record?.components ?? []} onAsk={onAskField} /></div>}</ScenarioWorkspace>
          </section>}
          {step.id === "2.1.4" && <section className="card"><h2>Costs and energy comparison</h2><ScenarioDocumentUpload view={view} complete={complete} busy={assistantBusy} /><details className="step-about"><summary>What to enter</summary><p className="muted">Record whether figures are total investment or additional investment above planned maintenance. Compare the recorded annual energy benefits of the scenario measures. Leave unknown figures empty and explain what is missing.</p></details>
            <details className="building-group"><summary><Icon name="energy" /><span>Recorded energy use from 1.3</span><Icon name="chevron" /></summary><div className="reading-body">{building.record?.energy.map(row => <p key={row.id}><strong>{row.carrier} · {row.scope}</strong>: {number(row.amount)} {row.unit} · {row.periodStart || "Start unknown"} – {row.periodEnd || "End unknown"}</p>)}{!building.record?.energy.length && <p>No consumption records.</p>}</div></details>
            <ScenarioWorkspace scenarios={data.scenarios} selectedId={activeScenarioId} onSelect={selectScenario} describe={row => row.technicalStatus === "Not feasible" ? "Excluded after technical screening" : range(row.costLow, row.costHigh, "EUR") + " · " + row.costBasis} empty={<p><a href="#feasibility-2">Define scenarios in 2.1.2</a> first.</p>}>{row => <div className="assessment-fields"><ScenarioEstimateOrigin scenario={row} /><ScenarioMaintenanceCosts building={building.record} componentIds={row.componentIds} detailed={detailed} costBasis={row.costBasis} upcomingOnly={upcomingOnly} onToggleUpcoming={toggleUpcomingWork} /><Field label="Investment basis"><select value={row.costBasis} onChange={event => updateScenario(row.id, { costBasis: event.target.value as RenovationScenario["costBasis"] })}>{costBases.map(basis => <option key={basis}>{basis}</option>)}</select></Field><Amount label="Investment — low (EUR)" value={row.costLow} fieldKey="costLow" error={fieldErrors.find(issue => issue.scenarioId === row.id && issue.field === "costLow")?.message} onChange={costLow => updateScenario(row.id, { costLow })} /><Amount label="Investment — high (EUR)" value={row.costHigh} fieldKey="costHigh" error={fieldErrors.find(issue => issue.scenarioId === row.id && issue.field === "costHigh")?.message} onChange={costHigh => updateScenario(row.id, { costHigh })} /><Field label="Energy benefit type"><select value={row.benefitType} onChange={event => updateScenario(row.id, { benefitType: event.target.value as RenovationScenario["benefitType"] })}><option>Energy savings</option><option>Energy generation</option></select></Field><Amount label="Annual energy benefit — low (kWh/year)" value={row.savingsLow} fieldKey="savingsLow" error={fieldErrors.find(issue => issue.scenarioId === row.id && issue.field === "savingsLow")?.message} onChange={savingsLow => updateScenario(row.id, { savingsLow })} /><Amount label="Annual energy benefit — high (kWh/year)" value={row.savingsHigh} fieldKey="savingsHigh" error={fieldErrors.find(issue => issue.scenarioId === row.id && issue.field === "savingsHigh")?.message} onChange={savingsHigh => updateScenario(row.id, { savingsHigh })} /><div className="field-wide"><Text label="Assumptions or why an estimate is unknown" value={row.estimateNote} onChange={estimateNote => updateScenario(row.id, { estimateNote })} /></div><OptionalFields title="Estimate source (optional)"><Text label="Source reference" value={row.source} onChange={source => updateScenario(row.id, { source })} /></OptionalFields></div>}</ScenarioWorkspace>
            <UnassignedMaintenanceCosts building={building.record} detailed={detailed} upcomingOnly={upcomingOnly} onToggleUpcoming={toggleUpcomingWork} />
            {!!data.scenarios.length && <Comparison data={data} />}
          </section>}
          {step.id === "2.1.5" && <section className="card"><DecisionWorkspace value={decisionSection} onChange={setDecisionSection} panels={{
            choice: <div className="assessment-fields"><ScenarioDecisionChoice data={data} onChange={update} /><div className="field-wide"><Text label="Reason for the proposed choice" value={data.decisionReason} onChange={decisionReason => update({ decisionReason })} /></div><div className="field-wide"><Text label="Questions for the owners meeting (optional)" value={data.decisionQuestions} onChange={decisionQuestions => update({ decisionQuestions })} /></div></div>,
            remarks: <><p className="muted">Add the points you want to include in the decision brief for each scenario.</p>
            {data.scenarios.map(row => <details className="feasibility-scenario" id={"decision-notes-" + row.id} key={"decision-notes-" + row.id}><summary><span><strong>{row.title || "Unnamed scenario"}</strong></span><Icon name="chevron" /></summary><div className="assessment-fields"><div className="field-wide"><Text label="Additional benefits (optional)" value={row.additionalBenefits ?? ""} onChange={additionalBenefits => updateScenario(row.id, { additionalBenefits })} /></div><div className="field-wide"><Text label="Additional remarks (optional)" value={row.decisionRemarks ?? ""} onChange={decisionRemarks => updateScenario(row.id, { decisionRemarks })} /></div></div></details>)}</>,
            comparison: <Comparison data={data} />,
            brief: <><p className="example-output">At the next owners meeting, the owners vote on one or more renovation scenarios for further development or decide not to proceed with any scenario. This brief is a preliminary scenario draft.</p><div className="decision-brief-preview">{building.record ? <ChatMarkdown text={decisionBriefText(building.record, data)} /> : "Loading building record."}</div>{download}{(!choiceReady || !data.decisionReason.trim()) && <p className="muted">Choose one or more scenarios that are not marked Not feasible and explain the choice to enable the download.</p>}</>,
          }} /></section>}
        </fieldset>
      </form></TaskEditScope>
      </>}
    </div></div>}
    <TaskFooter view={view} assessmentComplete={building.assessmentComplete} completed={store?.completed ?? state.completed} feedback={step && <TaskFeedback dirty={store?.dirty} saving={store?.saving} loading={store?.loading} error={store?.error} hint={store?.dirty || building.dirty ? "Complete is unavailable until you save or discard your changes." : !building.assessmentComplete ? "Complete is unavailable: finish 1.3 first." : !earlierDone ? "Complete is unavailable: finish the earlier tasks first." : !complete && missing.length ? "Complete is unavailable: " + missing[0] : ""} />}>
      {step && <>
        <DraftEditControls dirty={store?.dirty} saving={store?.saving} loading={store?.loading} locked={complete} undo={store?.undo} redo={store?.redo} canUndo={store?.canUndo} canRedo={store?.canRedo} discard={store?.discard} />
        <button type="submit" form="feasibility-editor" className="primary action-save" data-slot="save" disabled={complete || !data || !store || store.loading || store.saving || !store.dirty} title={complete ? "Choose Reopen this step to edit this task." : store?.saving ? "Saving data." : !store?.dirty ? "There are no unsaved changes." : "Save feasibility data."}><Icon name="save" />Save feasibility data</button>
        <button type="button" className={complete ? "primary action-danger" : "primary action-save"} data-slot="complete" disabled={!data || !store || store.loading || store.saving || store.dirty || building.dirty || !building.assessmentComplete || !complete && (!earlierDone || !!missing.length)} title={store?.dirty || building.dirty ? "Save or discard your edits first." : !building.assessmentComplete ? "Complete 1.3 first." : !complete && !earlierDone ? "Complete the earlier tasks first." : !complete && missing.length ? missing[0] : undefined} onClick={() => void toggleCompletion()}>{complete ? "Reopen this step" : "Complete " + step.id}</button>
      </>}
    </TaskFooter>
  </section>;
}
