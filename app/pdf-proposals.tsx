"use client";

import { useState, type ReactNode } from "react";
import { toggleImportCandidate, type ImportCandidate } from "../lib/mjop-import";
import { buildingFactConflicts, factLabels, type ImportPreview } from "../lib/mjop-schema";
import { listWindow } from "../lib/list-view";
import { Icon, sectionIcons } from "./icons";
import { ListPager } from "./record-list";

const sections = ["Building", "Components", "Maintenance", "Energy", "Notes", "Extra properties"];

function ReviewNotice<T>({ title, items, detailed, children }: { title: string; items: T[]; detailed: boolean; children: (item: T, index: number) => ReactNode }) {
  const [page, setPage] = useState(0);
  const view = listWindow(items, "", page, 5, () => "");
  return <details className="review-notice" open={detailed}><summary>{title}<Icon name="chevron" /></summary><div className="review-notice-body"><ul>{view.items.map((item, i) => <li key={view.start + i}>{children(item, view.start + i - 1)}</li>)}</ul>{items.length > 5 && <ListPager {...view} onPage={setPage} />}</div></details>;
}

function EvidenceList({ sources, pdfUrl }: { sources: { page: number; quote: string }[]; pdfUrl: string }) {
  const [page, setPage] = useState(0);
  const view = listWindow(sources, "", page, 5, () => "");
  return <>{view.items.map((evidence, i) => <div key={view.start + i}><blockquote>{evidence.quote}</blockquote>{pdfUrl && <a className="source" href={pdfUrl + "#page=" + evidence.page} target="_blank" rel="noopener noreferrer">Check PDF page {evidence.page}</a>}</div>)}{sources.length > 5 && <ListPager {...view} onPage={setPage} />}</>;
}

export function PdfProposals({ preview, candidates, checked, onChecked, detail, pdfUrl, saving, onApply, onDismiss, onSuggested }: {
  preview: ImportPreview; candidates: ImportCandidate[]; checked: string[]; onChecked: (ids: string[]) => void;
  detail: "compact" | "detailed"; pdfUrl: string; saving: boolean; onApply: () => void; onDismiss: () => void; onSuggested?: () => void;
}) {
  const [section, setSection] = useState(candidates[0]?.section ?? "Building");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const detailed = detail === "detailed";
  const conflicts = buildingFactConflicts(preview.extraction.facts);
  const sectionRows = candidates.filter((r) => r.section === section && (!onlyConflicts || r.conflict));
  const view = listWindow(sectionRows, query, page, detailed ? 10 : 8, (r) => r.title + " " + r.proposed);
  const selected = new Set(checked);
  const selectedCount = candidates.filter((r) => selected.has(r.id)).length;
  function changeSection(name: string) { setSection(name); setPage(0); setQuery(""); setOnlyConflicts(false); }
  function choose(candidate: ImportCandidate, value: boolean) { onChecked(toggleImportCandidate(checked, candidates, candidate.id, value)); }

  return <div className={"import-preview proposal-" + detail}>
    <div className="proposal-heading"><div><p className="eyebrow">PDF RESULTS</p><h3>Choose information to add</h3><p className="muted">{preview.document.filename} · {candidates.length} proposals · {preview.document.pageCount} pages</p></div><span className="status">{detailed ? "Detailed view" : "Quick view"}</span></div>
    <p className="muted">Review the current values and what will happen if selected. Apply your selection to this building, then save. Check the PDF sources first.</p>
    {!!preview.review?.skippedEntryCount && <ReviewNotice key={detail + "skipped"} title={preview.review.skippedEntryCount + " skipped proposals · review reasons"} items={preview.review.skippedEntries} detailed={detailed}>{(entry) => <><strong>{entry.field ? factLabels[entry.field] : entry.path}</strong> · Section {entry.section} · PDF pages {entry.pages.join(", ")}<ul>{entry.issues.map((issue, i) => <li key={i}><code>{issue.path}</code>: {issue.message}</li>)}</ul></>}</ReviewNotice>}
    {preview.review && preview.review.skippedEntryCount > preview.review.skippedEntries.length && <p className="muted">Details are available for the first {preview.review.skippedEntries.length} skipped proposals. Split the report to inspect the remaining {preview.review.skippedEntryCount - preview.review.skippedEntries.length}.</p>}
    {conflicts.length > 0 && <div className="proposal-conflicts"><p><strong>{conflicts.length} building {conflicts.length === 1 ? "field has" : "fields have"} different values.</strong> {conflicts.map(r => r.label).join(", ")}. Choose at most one value per field; these alternatives start unchecked.</p><button type="button" className="secondary" onClick={() => { changeSection("Building"); setOnlyConflicts(true); }}>Review alternatives</button></div>}
    {!!preview.extraction.warnings.length && <ReviewNotice key={detail + "warnings"} title={preview.extraction.warnings.length + (preview.extraction.warnings.length === 1 ? " document check" : " document checks")} items={preview.extraction.warnings} detailed={detailed}>{(warning) => warning}</ReviewNotice>}
    <div className="import-apply"><div><strong>{selectedCount} of {candidates.length} selected</strong><span className="muted">Adds to the draft. Save building data afterwards.</span></div><button type="button" className="primary" disabled={!selectedCount || saving} onClick={onApply}><Icon name="check" />Apply {selectedCount} selected</button></div>
    <nav className="proposal-categories" aria-label="PDF proposal categories">{sections.map(name => {
      const rows = candidates.filter(r => r.section === name), count = rows.filter(r => selected.has(r.id)).length;
      return <button type="button" key={name} className={section === name ? "proposal-category selected" : "proposal-category"} disabled={!rows.length} aria-pressed={section === name} onClick={() => changeSection(name)}><Icon name={sectionIcons[name]} /><span>{name}<small>{count} selected / {rows.length} found</small></span></button>;
    })}</nav>
    <div className="proposal-selection-tools"><button type="button" className="quiet" onClick={() => onSuggested ? onSuggested() : onChecked(candidates.filter(r => r.selected).map(r => r.id))}>Select suggested entries</button><button type="button" className="quiet" onClick={() => onChecked([])}>Clear selection</button></div>
    {candidates.length > 0 ? <section className="proposal-list" aria-label={section + " proposals"}>
      <div className="proposal-list-heading"><h4>{section}{onlyConflicts ? " · alternatives" : ""}</h4>{onlyConflicts && <button className="quiet" type="button" onClick={() => { setOnlyConflicts(false); setPage(0); }}>Show all building facts</button>}</div>
      {sectionRows.length > 5 && <label className="list-search"><Icon name="search" /><span className="sr-only">Search {section} proposals</span><input type="search" value={query} placeholder={"Search " + section.toLowerCase()} onChange={(e) => { setQuery(e.target.value); setPage(0); }} /></label>}
      {view.items.map(r => <article className={"import-candidate" + (selected.has(r.id) ? " is-selected" : "")} key={r.id}>
        <label className="import-choice"><input type="checkbox" checked={selected.has(r.id)} onChange={(e) => choose(r, e.target.checked)} /><span><strong>{r.title}</strong><span className="proposal-value">{r.proposed}</span></span>{r.conflict && <span className="status sim">Choose one</span>}</label>
        <p className="proposal-current muted">Current: {r.existing}</p>
        {r.outcome && <p className="proposal-outcome"><strong>If selected:</strong> {r.outcome}</p>}
        {!!r.comparisons?.length && <details className="proposal-comparison" key={r.id + detail + "comparison"} open={detailed}><summary>Compare fields · {r.comparisons.length}<Icon name="chevron" /></summary><div className="table-wrap" role="region" aria-label={"Current and PDF values for " + r.title} tabIndex={0}><table className="comparison-table"><thead><tr><th scope="col">Field</th><th scope="col">Current</th><th scope="col">From PDF</th><th scope="col">If selected</th></tr></thead><tbody>{r.comparisons.map((value, i) => <tr key={i}><th scope="row">{value.label}</th><td>{value.current}</td><td>{value.proposed}</td><td><span className={"comparison-effect effect-" + value.effect.toLowerCase().replaceAll(" ", "-")}>{value.effect}</span></td></tr>)}</tbody></table></div></details>}
        <details className="proposal-evidence" key={r.id + detail} open={detailed}><summary>{detailed ? "Value and sources" : "Show full value and sources"}<span>PDF p. {r.page}{(r.sources?.length ?? 0) > 1 ? " + more" : ""}</span></summary><div><p><strong>From PDF:</strong> {r.proposed}</p>{r.conflict && <p className="muted">Selecting this alternative deselects other values for {r.title}.</p>}<EvidenceList sources={r.sources ?? [{ page: r.page, quote: r.quote }]} pdfUrl={pdfUrl} /></div></details>
      </article>)}
      {!view.total && <p className="muted">No matching proposals in this category.</p>}
      <ListPager {...view} onPage={(next) => { setPage(next); }} />
    </section> : <p>{preview.review?.skippedEntryCount ? "No usable proposals remain. Review the skipped entries or enter the information manually in 1.3." : "No usable building information was found. Check the document notices or try another report."}</p>}
    <button type="button" className="quiet" onClick={onDismiss}>Dismiss preview</button>
  </div>;
}
