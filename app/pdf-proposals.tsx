"use client";

import { MoreInformation } from "./more-information";
import { useState, type ReactNode } from "react";
import { toggleImportCandidate, type ImportCandidate } from "../lib/mjop-import";
import { buildingFactConflicts, factLabels, type ImportPreview } from "../lib/mjop-schema";
import { ConditionBadge, EnergyLabelBadge, RatedText } from "./rating-badges";
import { Icon, sectionIcons } from "./icons";

const sections = ["Building", "Components", "Maintenance", "Energy", "Notes", "Extra properties"];

function ReviewNotice<T>({ title, items, detailed, children }: { title: string; items: T[]; detailed: boolean; children: (item: T, index: number) => ReactNode }) {
  return <details className="review-notice"><summary>{title}<Icon name="chevron" /></summary><div className="review-notice-body"><ul>{items.map((item, i) => <li key={i}>{children(item, i)}</li>)}</ul></div></details>;
}

function EvidenceList({ sources, pdfUrl }: { sources: { page: number; quote: string }[]; pdfUrl: string }) {
  return <>{sources.map((evidence, i) => <div key={i}><blockquote>{evidence.quote}</blockquote>{pdfUrl && <a className="source" href={pdfUrl + "#page=" + evidence.page} target="_blank" rel="noopener noreferrer">Check PDF page {evidence.page}</a>}</div>)}</>;
}

export function PdfProposals({ preview, candidates, checked, onChecked, detail, pdfUrl, saving, onApply, onDismiss, onSuggested }: {
  preview: ImportPreview; candidates: ImportCandidate[]; checked: string[]; onChecked: (ids: string[]) => void;
  detail: "compact" | "detailed"; pdfUrl: string; saving: boolean; onApply: () => void; onDismiss: () => void; onSuggested?: () => void;
}) {
  const [section, setSection] = useState(candidates[0]?.section ?? "Building");
  const [query, setQuery] = useState("");
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const detailed = detail === "detailed";
  const conflicts = buildingFactConflicts(preview.extraction.facts);
  const sectionRows = candidates.filter((r) => r.section === section && (!onlyConflicts || r.conflict));
  const search = query.trim().toLocaleLowerCase();
  const visible = sectionRows.filter(row => !search || (row.title + " " + row.proposed).toLocaleLowerCase().includes(search));
  const groups = new Map<string, ImportCandidate[]>();
  for (const row of visible) {
    const component = row.comparisons?.find(value => value.label === "Applies to")?.proposed ?? "";
    const key = row.field ? "field:" + row.field : row.section === "Extra properties" ? "property:" + row.title.trim().toLocaleLowerCase() + ":" + component : row.id;
    const group = groups.get(key) ?? []; group.push(row); groups.set(key, group);
  }
  const selected = new Set(checked);
  const selectedCount = candidates.filter((r) => selected.has(r.id)).length;
  function changeSection(name: string) { setSection(name); setQuery(""); setOnlyConflicts(false); }
  function choose(candidate: ImportCandidate, value: boolean) { onChecked(toggleImportCandidate(checked, candidates, candidate.id, value)); }

  return <div className={"import-preview proposal-" + detail}>
    <div className="proposal-heading"><div><p className="eyebrow">PDF RESULTS</p><h3>Choose information to add</h3><p className="muted">{preview.document.filename} · {candidates.length} proposals · {preview.document.pageCount} pages</p></div><div className="proposal-heading-actions"><button type="button" className="secondary action-danger" disabled={saving} onClick={onDismiss}>Cancel import</button></div></div>
    <p className="muted">{detailed ? "Review current values, changes and PDF sources. Apply your selection, then save." : "Choose the values to add, then save your building data."}</p>
    {Boolean(preview.review?.skippedEntryCount || conflicts.length || preview.extraction.warnings.length) && <MoreInformation title="Review import checks" preload={detailed}>
    {!!preview.review?.skippedEntryCount && <ReviewNotice key={detail + "skipped"} title={preview.review.skippedEntryCount + " skipped proposals · review reasons"} items={preview.review.skippedEntries} detailed={detailed}>{(entry) => <><strong>{entry.field ? factLabels[entry.field] : entry.path}</strong> · Section {entry.section} · PDF pages {entry.pages.join(", ")}<ul>{entry.issues.map((issue, i) => <li key={i}><code>{issue.path}</code>: {issue.message}</li>)}</ul></>}</ReviewNotice>}
    {preview.review && preview.review.skippedEntryCount > preview.review.skippedEntries.length && <p className="muted">Details are available for the first {preview.review.skippedEntries.length} skipped proposals. Split the report to inspect the remaining {preview.review.skippedEntryCount - preview.review.skippedEntries.length}.</p>}
    {conflicts.length > 0 && <div className="proposal-conflicts"><p><strong>{conflicts.length} building {conflicts.length === 1 ? "field has" : "fields have"} different values.</strong> {conflicts.map(r => r.label).join(", ")}. Choose at most one value per field; these alternatives start unchecked.</p><button type="button" className="secondary" onClick={() => { changeSection("Building"); setOnlyConflicts(true); }}>Review alternatives</button></div>}
    {!!preview.extraction.warnings.length && <ReviewNotice key={detail + "warnings"} title={preview.extraction.warnings.length + (preview.extraction.warnings.length === 1 ? " document check" : " document checks")} items={preview.extraction.warnings} detailed={detailed}>{(warning) => warning}</ReviewNotice>}
    </MoreInformation>}
    <div className="import-apply"><div><strong>{selectedCount} of {candidates.length} selected</strong><span className="muted">Adds to the draft. Save building data afterwards.</span></div><button type="button" className="primary action-save" disabled={!selectedCount || saving} onClick={onApply}><Icon name="check" />Apply {selectedCount} selected</button></div>
    <nav className="proposal-categories" aria-label="PDF proposal categories">{sections.map(name => {
      const rows = candidates.filter(r => r.section === name), count = rows.filter(r => selected.has(r.id)).length;
      return <button type="button" key={name} className={section === name ? "proposal-category selected" : "proposal-category"} disabled={!rows.length} aria-pressed={section === name} onClick={() => changeSection(name)}><Icon name={sectionIcons[name]} /><span>{name}<small>{count} selected / {rows.length} found</small></span></button>;
    })}</nav>
    <div className="proposal-selection-tools"><button type="button" className="quiet" onClick={() => onSuggested ? onSuggested() : onChecked(candidates.filter(r => r.selected).map(r => r.id))}>Select suggested entries</button><button type="button" className="quiet action-danger" onClick={() => onChecked([])}>Clear selection</button></div>
    {candidates.length > 0 ? <section className="proposal-list" aria-label={section + " proposals"}>
      <div className="proposal-list-heading"><h4>{section}{onlyConflicts ? " · alternatives" : ""}</h4>{onlyConflicts && <button className="quiet" type="button" onClick={() => { setOnlyConflicts(false); }}>Show all building facts</button>}</div>
      {sectionRows.length > 5 && <label className="list-search"><Icon name="search" /><span className="sr-only">Search {section} proposals</span><input type="search" value={query} placeholder={"Search " + section.toLowerCase()} onChange={(e) => { setQuery(e.target.value); }} /></label>}
      {[...groups].map(([key, rows]) => <div className={rows.length > 1 ? "proposal-alternatives" : "proposal-single"} key={key} aria-label={rows.length > 1 ? "Alternatives for " + rows[0].title : undefined}>{rows.map(r => <article className={"import-candidate" + (selected.has(r.id) ? " is-selected" : "")} key={r.id}>
        <label className="import-choice"><input type="checkbox" checked={selected.has(r.id)} onChange={(e) => choose(r, e.target.checked)} /><span><strong>{r.title}</strong><span className="proposal-value"><RatedText text={r.proposed} rating={r.rating} side="after" /></span></span>{r.conflict && <span className={detailed ? "status sim" : "proposal-choice-hint"}>Choose one</span>}</label>
        {r.dependsOn && selected.has(r.id) && <p className="muted proposal-applies">Includes component: {candidates.find(candidate => candidate.id === r.dependsOn)?.title}</p>}
        <p className="proposal-current muted">Current: <RatedText text={r.existing} rating={r.rating} side="before" /></p>
        {(r.section === "Extra properties" || r.section === "Notes") && <p className="muted proposal-applies">Component: {r.comparisons?.find(value => value.label === "Applies to")?.proposed || "Whole building"}</p>}
        <MoreInformation title="Details and sources" preload={detailed}>
        {r.outcome && <p className="proposal-outcome"><strong>If selected:</strong> {r.outcome}</p>}
        {!!r.comparisons?.length && <details className="proposal-comparison" key={r.id + detail + "comparison"}><summary>Compare fields · {r.comparisons.length}<Icon name="chevron" /></summary><div className="table-wrap" role="region" aria-label={"Current and PDF values for " + r.title} tabIndex={0}><table className="comparison-table"><thead><tr><th scope="col">Field</th><th scope="col">Current</th><th scope="col">From PDF</th><th scope="col">If selected</th></tr></thead><tbody>{r.comparisons.map((value, i) => <tr key={i}><th scope="row">{value.label}</th><td>{value.rating === "condition" ? <ConditionBadge value={value.current} /> : value.rating === "energy" ? <EnergyLabelBadge value={value.current} /> : value.current}</td><td>{value.rating === "condition" ? <ConditionBadge value={value.proposed} /> : value.rating === "energy" ? <EnergyLabelBadge value={value.proposed} /> : value.proposed}</td><td><span className={"comparison-effect effect-" + value.effect.toLowerCase().replaceAll(" ", "-")}>{value.effect}</span></td></tr>)}</tbody></table></div></details>}
        <details className="proposal-evidence" key={r.id + detail}><summary>{detailed ? "Value and sources" : "Show full value and sources"}<span>PDF p. {r.page}{(r.sources?.length ?? 0) > 1 ? " + more" : ""}</span></summary><div><p><strong>From PDF:</strong> <RatedText text={r.proposed} rating={r.rating} side="after" /></p>{r.conflict && <p className="muted">Selecting this alternative deselects other values for {r.title}.</p>}<EvidenceList sources={r.sources ?? [{ page: r.page, quote: r.quote }]} pdfUrl={pdfUrl} /></div></details></MoreInformation>
      </article>)}</div>)}
      {!visible.length && <p className="muted">No matching proposals in this category.</p>}
    </section> : <p>{preview.review?.skippedEntryCount ? (detailed ? "No usable proposals remain. Review the skipped entries or enter the information manually in 1.3." : "No values are ready to import. Review the import checks or try another PDF.") : "No usable building information was found. Check the document notices or try another report."}</p>}
    <div className="proposal-footer-actions"><button type="button" className="secondary action-danger" disabled={saving} onClick={onDismiss}>Cancel import</button><button type="button" className="primary action-save" disabled={!selectedCount || saving} onClick={onApply}>Apply {selectedCount} selected</button></div>
  </div>;
}
