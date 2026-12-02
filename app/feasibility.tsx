import { useRef, useState, type FormEvent } from "react";
import {
  activeOffers, comparisonRows, nextStep, offers, ui, valueFor,
  type ComparisonRow, type ManualEntries, type OfferId, type ProjectState,
} from "./prototype";
import { Dialog, focusAfterRender, SourceButton, type OpenDocument } from "./project-ui";

function Comparison({
  state, rows, offerIds, detailed, onOpen, onToggle, onEdit,
}: {
  state: ProjectState;
  rows: ComparisonRow[];
  offerIds: OfferId[];
  detailed: boolean;
  onOpen: OpenDocument;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const visibleRows = rows.filter((row) => detailed || row.core);
  if (state.sort === "open") visibleRows.sort((a, b) => Number(!!b.open) - Number(!!a.open));

  return (
    <section className="card" aria-labelledby="compare-title">
      <div className="row">
        <h2 id="compare-title">Compare options</h2>
        <span className="muted">{detailed ? ui.detailed : ui.compact}</span>
      </div>
      <p className="muted comparison-note">The demo AI fills the table from sample documents. You can edit the values yourself.</p>
      <div className="table-wrap" role="region" aria-label="Solar offer comparison" tabIndex={0}>
        <table className={offerIds.length === 3 ? "three-offers" : undefined}>
          <thead>
            <tr>
              <th scope="col">{ui.criterion}</th>
              {offerIds.map((id) => <th key={id} scope="col">Option {id.toUpperCase()}<small>{offers[id].company}</small></th>)}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id}>
                <th scope="row">{row.label}</th>
                {offerIds.map((id) => {
                  const needsReview = row.open && id === "b";
                  const manual = Object.hasOwn(state.manualValues[id] ?? {}, row.id);
                  const useUpdate = id === "b" && row.id === "meter" && state.supplement;

                  return (
                    <td key={id} className={needsReview ? "open-cell" : undefined}>
                      <span className={needsReview ? "open-text" : undefined}>{valueFor(state, row, id) || "—"}</span>
                      {manual ? <small className="manual-tag">{ui.manual}</small> : (
                        <SourceButton id={useUpdate ? "add" : id} page={useUpdate ? 1 : row.page} onOpen={onOpen} />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="comparison-actions">
        <button className="quiet" type="button" aria-expanded={detailed} onClick={onToggle}>{detailed ? ui.fewer : ui.more}</button>
        <button id="edit-values" className="secondary" type="button" onClick={onEdit}>Edit values</button>
      </div>
    </section>
  );
}

function Brief({ state, rows, offerIds }: { state: ProjectState; rows: ComparisonRow[]; offerIds: OfferId[] }) {
  const briefRows = rows.filter((row) => row.id === "price" || row.id === "panels" || row.id === "capacity");
  const hasManualEntries = offerIds.some((id) => Object.keys(state.manualValues[id] ?? {}).length > 0);

  return (
    <section className="card" aria-labelledby="brief-title" hidden={!state.confirmed}>
      <div className="row">
        <h2 id="brief-title" tabIndex={-1}>Brief for the owners’ meeting</h2>
        <span className="status done">Offer update checked</span>
      </div>
      <p><strong>Proposed decision</strong> · Which option should the board develop further?</p>
      <ul>
        {offerIds.map((id) => (
          <li key={id}><strong>{offers[id].label} · {offers[id].company}</strong> · {briefRows.map((row) => valueFor(state, row, id) || "—").join(", ")}</li>
        ))}
      </ul>
      {hasManualEntries && <p className="muted">Check any manual entries in the comparison before sharing the brief.</p>}
      <p className="muted">Sources · Offer A pp. 2–3, Offer B pp. 2–3 and the update to Offer B p. 1. {state.quoteAdded && ui.briefSource}</p>
      <p className="muted">Use this brief to choose a preferred option for further planning.</p>
    </section>
  );
}

export function Feasibility({
  hidden, state, detailed, showingAdvice, onOpen, onReveal, onToggleDetail, onUpdate, onChangeProject, onReset,
}: {
  hidden: boolean;
  state: ProjectState;
  detailed: boolean;
  showingAdvice: boolean;
  onOpen: OpenDocument;
  onReveal: () => void;
  onToggleDetail: () => void;
  onUpdate: (changes: Partial<ProjectState>) => void;
  onChangeProject: (changes: Partial<ProjectState>) => void;
  onReset: () => void;
}) {
  const addDialog = useRef<HTMLDialogElement>(null);
  const editDialog = useRef<HTMLDialogElement>(null);
  const [selectedOffer, setSelectedOffer] = useState<OfferId>("a");
  const [editorVersion, setEditorVersion] = useState(0);
  const advice = nextStep(state);
  const offerIds = activeOffers(state);
  const rows = comparisonRows(state);
  const tasks = [
    { label: "Read the solar potential report", status: "Done", icon: "✓", appearance: "done" },
    { label: "Compare solar offers", status: state.confirmed ? "Done" : "In progress", icon: state.confirmed ? "✓" : "2", appearance: state.confirmed ? "done" : "current" },
    { label: "Prepare the choice", status: state.confirmed ? "Brief ready for review" : "Open", icon: "3", appearance: state.confirmed ? "current" : "" },
  ];

  function updateEntries(entries: ManualEntries) {
    onUpdate({ manualValues: { ...state.manualValues, [selectedOffer]: entries } });
  }

  function saveEntries(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const entries: ManualEntries = {};
    for (const row of rows) {
      const typed = String(fields.get(row.id) ?? "").trim();
      if (typed !== row[selectedOffer]) entries[row.id] = typed;
    }
    updateEntries(entries);
    editDialog.current?.close();
    focusAfterRender("edit-values");
  }

  return (
    <>
      <section id="feasibility" className="view" aria-labelledby="feasibility-title" hidden={hidden}>
        <div className="breadcrumb">
          <a href="#workflow">Project workflow</a><span aria-hidden="true">/</span><span>Phase 2 · In-depth</span>
        </div>
        <div className="view-heading">
          <div>
            <p className="eyebrow">2.1 STUDY FEASIBILITY</p>
            <h1 id="feasibility-title" tabIndex={-1}>Review solar offers</h1>
            <p className="subtitle">VvE Den Hof, Eindhoven · Prepare the vote on the preferred solar option</p>
          </div>
          <span className="status demo">Fictional offers</span>
        </div>
        <div className="step-grid">
          <div className="step-main">
            <section className="card attention" aria-labelledby="next-title">
              <div className="row"><h2 id="next-title">Next step</h2><span className="status sim">Simulated AI</span></div>
              <div id="hint" aria-live="polite">
                {showingAdvice ? (
                  <>
                    <h3>{advice.title}</h3>
                    <p>{advice.text}</p>
                    {advice.refs.map(([id, page]) => <SourceButton key={id} id={id} page={page} onOpen={onOpen} />)}
                    <details key={state.detail} open={state.detail === "detailed"}>
                      <summary>Why this step?</summary><p>{advice.details}</p>
                    </details>
                  </>
                ) : <p>Your settings show suggestions on request.</p>}
              </div>
              {!showingAdvice && <button className="primary" type="button" onClick={() => {
                onReveal();
                requestAnimationFrame(() => document.querySelector<HTMLButtonElement>("#hint button")?.focus());
              }}>Show AI suggestion</button>}
              {state.supplement && !state.confirmed && <button id="confirm" className="primary" type="button" onClick={() => {
                onChangeProject({ confirmed: true });
                focusAfterRender("brief-title");
              }}>Confirm as the board</button>}
              {state.confirmed && <button className="quiet" type="button" onClick={() => {
                onChangeProject({ confirmed: false });
                focusAfterRender("confirm");
              }}>Undo confirmation</button>}
            </section>
            <Comparison state={state} rows={rows} offerIds={offerIds} detailed={detailed} onOpen={onOpen} onToggle={onToggleDetail} onEdit={() => {
              setSelectedOffer("a");
              setEditorVersion((current) => current + 1);
              editDialog.current?.showModal();
            }} />
            <Brief state={state} rows={rows} offerIds={offerIds} />
          </div>
          <div className="step-side">
            <section className="card" aria-labelledby="tasks-title">
              <div className="row"><h2 id="tasks-title">Your to-dos</h2><span className="status">{state.confirmed ? 2 : 1} out of 3 done</span></div>
              <ol className="tasks">
                {tasks.map((task) => (
                  <li key={task.label}>
                    <span className={("task-icon " + task.appearance).trim()} aria-hidden="true">{task.icon}</span>
                    <span>{task.label}<span className="task-state">{task.status}</span></span>
                  </li>
                ))}
              </ol>
            </section>
            <section className="card" aria-labelledby="docs-title">
              <h2 id="docs-title">Project documents</h2>
              <div className="docs">
                {offerIds.map((id) => <SourceButton key={id} id={id} full onOpen={onOpen} />)}
              </div>
              <div className="doc-actions">
                <button id="open-project-add" className="secondary" type="button" onClick={() => addDialog.current?.showModal()}>Add document</button>
                {state.quoteAdded && <button id="remove-quote" className="quiet" type="button" onClick={() => {
                  onUpdate({ quoteAdded: false });
                  focusAfterRender("open-project-add");
                }}>Remove Offer C</button>}
              </div>
            </section>
            <details className="card supporting-docs">
              <summary>Supporting documents</summary>
              <div className="docs">
                <SourceButton id="energy" full onOpen={onOpen} />
                {state.supplement && <SourceButton id="add" full onOpen={onOpen} />}
              </div>
            </details>
            <button className="quiet reset" type="button" onClick={onReset}>Reset demo</button>
          </div>
        </div>
      </section>
      <Dialog id="project-add" title="Add project documents" dialogRef={addDialog}>
        <p>Choose a sample document for step 2.1.</p>
        <div className="doc-actions">
          {state.supplement ? (
            <button className="quiet" type="button" onClick={() => {
              onChangeProject({ supplement: false, confirmed: false });
              addDialog.current?.close();
              focusAfterRender("open-project-add");
            }}>Remove update to Offer B</button>
          ) : (
            <button className="secondary" type="button" onClick={() => {
              onChangeProject({ supplement: true });
              addDialog.current?.close();
              focusAfterRender("confirm");
            }}>Add sample offer update</button>
          )}
          <button className="secondary" type="button" disabled={state.quoteAdded} onClick={() => {
            onUpdate({ quoteAdded: true });
            addDialog.current?.close();
            focusAfterRender("remove-quote");
          }}>Add sample Offer C</button>
        </div>
      </Dialog>
      <Dialog id="edit-comparison" title="Edit comparison values" dialogRef={editDialog}>
        <p className="muted">Change any value below. Manual entries are marked in the table.</p>
        <form id="edit-form" onSubmit={saveEntries}>
          <label htmlFor="edit-offer">Offer</label>
          <select id="edit-offer" value={selectedOffer} onChange={(event) => setSelectedOffer(event.currentTarget.value as OfferId)}>
            {offerIds.map((id) => <option key={id} value={id}>{offers[id].label} · {offers[id].company}</option>)}
          </select>
          <div className="edit-fields" key={selectedOffer + "-" + editorVersion}>
            {rows.map((row) => (
              <label key={row.id}>
                {row.label}
                <input name={row.id} maxLength={150} defaultValue={valueFor(state, row, selectedOffer)} />
              </label>
            ))}
          </div>
          <div className="doc-actions">
            <button className="primary" type="submit">Save values</button>
            <button className="quiet" type="button" onClick={() => {
              updateEntries({});
              setEditorVersion((current) => current + 1);
              focusAfterRender("edit-offer");
            }}>Restore document values</button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
