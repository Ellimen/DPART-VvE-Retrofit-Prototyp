"use client";
import { BuildingVisualSummary } from "./building-visual-summary";
import { MoreInformation } from "./more-information";
import { useEffect, useRef, useState } from "react";
import { GroupNavigation } from "./assessment-groups";
import { useAssessment } from "./assessment-state";
import { Icon, buildingGroupIcons } from "./icons";
import { buildingGroups, componentGroup, groupCounts, type GroupFilter } from "../lib/assessment-groups";
import { energyLabelState, isEnergyLabelProperty } from "../lib/energy-label";
import { ConditionBadge, EnergyLabelBadge } from "./rating-badges";
import { isEnergyRatingName } from "../lib/ratings";
import { componentSortOptions, sortSummaryComponents, maintenanceHeadline, maintenanceCalendarYear, type ComponentSort, componentReviewChecks, maintenanceByYear } from "../lib/building-summary";
import { splitAssessmentNotes } from "../lib/assessment-notes";
import type { Maintenance } from "../lib/assessment-model";
import { UpcomingWorkFilter, useUpcomingWorkFilter } from "./upcoming-work-filter";
import { searchBuildingRecords } from "../lib/record-search";
import { readBuildingReviewTarget, revealBuildingReviewTarget, reviewComponentId, reviewMaintenanceId, type BuildingReviewTarget } from "../lib/building-review-navigation";

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
function MaintenanceSummary({ rows, detailed, upcomingOnly, year, expanded = false }: { rows: Maintenance[]; detailed: boolean; upcomingOnly: boolean; year: number; expanded?: boolean }) {
  const groups = maintenanceByYear(rows, year);
  function list(items: Maintenance[]) {
    return <ul className="summary-work">{items.map(row => <li key={row.id} id={reviewMaintenanceId(row.id)} tabIndex={-1}><span>{row.action || "Work not described"}</span><small>{row.year ?? "Year unknown"}{row.cost !== null && " · " + money.format(row.cost)}</small>{row.cycleYears !== null && <MoreInformation className="summary-source" title="Repeat interval" preload={detailed}>Every {row.cycleYears} years</MoreInformation>}{row.source && <MoreInformation className="summary-source" title="Source" preload={detailed}><p>{row.source}</p></MoreInformation>}</li>)}</ul>;
  }
  return <div className="summary-maintenance">
    {!!groups.upcoming.length && <div><h4>Current and upcoming work</h4>{list(groups.upcoming)}</div>}
    {!upcomingOnly && !!groups.past.length && <details open={expanded}><summary>Past planned work · {groups.past.length}</summary>{list(groups.past)}</details>}
    {!upcomingOnly && !!groups.undated.length && <details open={expanded}><summary>Work without a planned year · {groups.undated.length}</summary>{list(groups.undated)}</details>}
    {!rows.length ? <p className="muted">No maintenance recorded for this component.</p> : upcomingOnly && !groups.upcoming.length && <p className="muted">No current or upcoming work recorded.</p>}
  </div>;
}

type SummarySection = "building" | "components" | "energy" | "notes";
export function BuildingSummary({ detail = "compact", initialSection = "building", initialGroup, initialSort = "default", initialQuery = "", year = maintenanceCalendarYear(), visual = false, onConfirmReview }: { visual?: boolean; onConfirmReview?: () => void; detail?: "compact" | "detailed"; year?: number; initialSection?: SummarySection; initialGroup?: GroupFilter | "whole"; initialSort?: ComponentSort; initialQuery?: string }) {
  const { record, loading, error, dirty, reload } = useAssessment();
  const [section, setSection] = useState<SummarySection>(initialSection);
  const [groupsOpen, setGroupsOpen] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState<GroupFilter | "whole" | undefined>(initialGroup);
  const [sort, setSort] = useState<ComponentSort>(initialSort);
  const [query, setQuery] = useState(initialQuery);
  const { upcomingOnly, setUpcomingOnly, toggle } = useUpcomingWorkFilter(detail === "detailed");
  const [target, setTarget] = useState<BuildingReviewTarget | null>(null);
  const revealed = useRef("");
  useEffect(() => {
    const update = () => setTarget(readBuildingReviewTarget(window.location.hash));
    update(); window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    if (!target || !record) return;
    const component = record.components.find(component => component.id === target.componentId);
    setSection("components"); setGroupsOpen(true); setSelectedGroup(component ? componentGroup(component) : target.componentId ? "all" : "whole");
    setQuery(""); setUpcomingOnly(false); revealed.current = "";
  }, [target, record, setUpcomingOnly]);
  useEffect(() => {
    if (!target || !record || loading || section !== "components" || upcomingOnly || query) return;
    const key = JSON.stringify(target);
    if (revealed.current === key) return;
    const frame = requestAnimationFrame(() => { if (revealBuildingReviewTarget(target)) revealed.current = key; });
    return () => cancelAnimationFrame(frame);
  }, [target, record, loading, section, selectedGroup, upcomingOnly, query]);
  if (loading) return <p role="status">Loading the saved building summary.</p>;
  if (!record) return <div role="alert"><p>{error || "No building record available."}</p><button type="button" className="secondary" onClick={() => void reload()}>Try again</button></div>;
  const b = record.building, detailed = detail === "detailed";
  const notes = splitAssessmentNotes(record).notes;
  const buildingEvidence = splitAssessmentNotes(record).buildingEvidence;
  const buildingNotes = notes.filter(row => !row.componentId);
  const properties = record.properties.filter(row => energyLabelState(record).multiple || !isEnergyLabelProperty(row));
  const visibleMaintenance = upcomingOnly ? maintenanceByYear(record.maintenance, year).upcoming : record.maintenance;
  const components = upcomingOnly ? record.components.filter(component => visibleMaintenance.some(row => row.componentId === component.id)) : record.components;
  const matches = searchBuildingRecords(components, visibleMaintenance, query);
  const visibleGeneralWork = matches.maintenance.filter(row => !row.componentId || !record.components.some(component => component.id === row.componentId));
  const counts = groupCounts(components, componentGroup);
  const filter = selectedGroup ?? (query.trim() ? "all" : buildingGroups.find(group => counts[group.id] > 0)?.id ?? "all");
  const visibleComponents = sortSummaryComponents(matches.components.filter(row => filter === "all" || componentGroup(row) === filter), matches.maintenance, sort);
  const tabs = [{ id: "building" as const, label: "Building", icon: "building" as const }, { id: "components" as const, label: "Components", icon: "layers" as const, count: record.components.length }, { id: "energy" as const, label: "Energy", icon: "energy" as const, count: record.energy.length }, { id: "notes" as const, label: "Notes and values", icon: "note" as const, count: buildingNotes.length + properties.filter(row => !row.componentId).length }];
  return <div className="building-summary">
    <h2>Saved building summary</h2>
    {dirty && <p className="example-output">There are unsaved changes in 1.3. This summary shows the last saved record; save those changes before confirming the review.</p>}
    <div className="building-review-layout"><nav className="assessment-tabs summary-navigation" aria-label="Saved building summary sections">{tabs.map(tab => <div key={tab.id}><button type="button" className={section === tab.id ? "selected" : ""} aria-pressed={section === tab.id} aria-expanded={tab.id === "components" ? section === tab.id && groupsOpen : undefined} onClick={() => { if (section === tab.id && tab.id === "components") setGroupsOpen(open => !open); else { setSection(tab.id); setGroupsOpen(true); } }}><Icon name={tab.icon} /><span>{tab.label}</span>{tab.count !== undefined && <span className="count-badge">{tab.count}</span>}{tab.id === "components" && <Icon name="chevron" className="group-toggle" />}</button>{groupsOpen && tab.id === "components" && section === "components" && <><GroupNavigation section="Components" selected={filter === "whole" ? "" : filter} counts={counts} total={components.length} onSelect={setSelectedGroup} /><button type="button" className={filter === "whole" ? "assessment-subgroup selected" : "assessment-subgroup"} aria-pressed={filter === "whole"} onClick={() => setSelectedGroup("whole")}><Icon name="building" /><span>Whole-building work</span><span className="count-badge">{visibleGeneralWork.length}</span></button></>}</div>)}{onConfirmReview && <button type="button" className="secondary review-navigation" aria-controls="review-confirmation" onClick={onConfirmReview}><Icon name="check" /><span>Go to review confirmation</span><span aria-hidden="true">↓</span></button>}</nav><div className="summary-panel" id="saved-summary-panel" tabIndex={-1}>
    {section === "building" && <>{visual ? <BuildingVisualSummary record={record} onOpenGroup={group => { setSection("components"); setGroupsOpen(true); setSelectedGroup(group); setUpcomingOnly(false); requestAnimationFrame(() => { const panel = document.getElementById("saved-summary-panel"); panel?.focus({ preventScroll: true }); panel?.scrollIntoView({ block: "nearest" }); }); }} onOpenEnergy={() => setSection("energy")} /> : <dl className="building-facts"><div><dt>Building</dt><dd>{b.name || "Unknown"}</dd></div><div><dt>Location</dt><dd>{[b.address, b.city].filter(Boolean).join(", ") || "Unknown"}</dd></div><div><dt>Built</dt><dd>{b.constructionYear ?? "Unknown"}</dd></div><div><dt>Historic / protected building</dt><dd>{b.heritageStatus ?? "Unknown"}</dd></div><div><dt>Homes</dt><dd>{b.homes ?? "Unknown"}</dd></div><div><dt>Recorded energy label</dt><dd><EnergyLabelBadge value={energyLabelState(record).display} /></dd></div>{(detailed || b.floorAreaM2 !== null) && <div><dt>Usable floor area</dt><dd>{b.floorAreaM2 === null ? "Unknown" : b.floorAreaM2 + " m²"}</dd></div>}</dl>}
    <section className="summary-section"><h3>Building condition{b.assessmentDate && <small> · {b.assessmentDate}</small>}</h3><p>{b.summary || "No condition summary recorded."}</p>{b.assessmentSource && <MoreInformation className="summary-source" title="Assessment source" preload={detailed}><p>{b.assessmentSource}</p></MoreInformation>}</section>
    <div className="summary-record-counts"><button type="button" className="secondary" onClick={() => { setSection("components"); setGroupsOpen(true); }}><Icon name="layers" />{record.components.length} components · {record.maintenance.length} maintenance items</button><button type="button" className="secondary" onClick={() => setSection("energy")}><Icon name="energy" />{record.energy.length} energy records</button></div></>}
    {section === "energy" && <section className="summary-section"><h3>Energy</h3><p>Recorded energy label: <EnergyLabelBadge value={energyLabelState(record).display} /></p>{record.energy.length ? <ul className="summary-energy">{record.energy.map(row => <li key={row.id}><strong>{row.carrier} · {row.scope}</strong><span>{row.amount === null ? "Consumption unknown" : row.amount + " " + row.unit} · {row.periodStart || "Start unknown"} – {row.periodEnd || "End unknown"}</span>{row.source && <MoreInformation className="summary-source" title="Source" preload={detailed}><p>{row.source}</p></MoreInformation>}</li>)}</ul> : <p>No energy consumption recorded.</p>}{b.energyAdvice && <p><strong>Energy advice: </strong>{b.energyAdvice}</p>}{b.energyAdviceSource && <MoreInformation className="summary-source" title="Energy advice source" preload={detailed}><p>{b.energyAdviceSource}</p></MoreInformation>}</section>
    }
    {section === "components" && <section className="summary-section"><label className="list-search summary-record-search"><Icon name="search" /><span className="sr-only">Search components and maintenance</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); if (event.target.value.trim()) setSelectedGroup("all"); }} placeholder="Search components, maintenance or year" /></label><div className="summary-component-header"><h3>Components and their maintenance <small> / {filter === "whole" ? "Whole-building work" : filter === "all" ? "All" : buildingGroups.find(group => group.id === filter)?.label}</small></h3>
      <div className="summary-component-tools"><UpcomingWorkFilter active={upcomingOnly} onToggle={toggle} year={year}>{filter !== "whole" && <label><span className="sr-only">Sort components</span><select value={sort} onChange={event => setSort(event.target.value as ComponentSort)}>{componentSortOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>}</UpcomingWorkFilter></div></div>{detailed && <p className="muted">Work is grouped by its planned year relative to {year}.</p>}
      {visibleComponents.map(component => {
        const group = componentGroup(component);
        const work = matches.maintenance.filter(row => row.componentId === component.id);
        const visibleWork = upcomingOnly ? maintenanceByYear(work, year).upcoming : work;
        const upcoming = maintenanceByYear(visibleWork, year).upcoming;
        const checks = [...componentReviewChecks(component), ...notes.filter(row => row.componentId === component.id).map(row => row.text)];
        return <details className="summary-component" id={reviewComponentId(component.id)} tabIndex={-1} key={component.id} open={Boolean(query.trim())}><summary className="summary-component-heading"><Icon name={buildingGroupIcons[group]} /><span className="summary-component-title"><strong>{component.name || "Unnamed component"}</strong><span className="muted summary-component-meta">{[buildingGroups.find(item => item.id === group)!.label, component.location].filter(Boolean).join(" · ")}{" · "}<ConditionBadge value={component.condition} inline /></span><small>{visibleWork.length} {visibleWork.length === 1 ? "maintenance item" : "maintenance items"}{checks.length > 0 && " · Information to check"}</small>{upcoming.length > 0 ? <span className="summary-upcoming-work"><span className="summary-upcoming-label">Upcoming:</span><span className="summary-upcoming-items">{upcoming.map(row => <span className="summary-upcoming-item" key={row.id}><span>{row.year}</span><span>{row.action || "Work not described"}</span></span>)}</span></span> : visibleWork.length > 0 && <small className="component-work-summary">{maintenanceHeadline(visibleWork, year)}</small>}</span><Icon name="chevron" /></summary><div className="summary-component-body"><MaintenanceSummary rows={work} detailed={detailed} upcomingOnly={upcomingOnly} year={year} expanded={Boolean(query.trim())} />
          {component.insulation && <p>{component.insulation}</p>}
          {!!checks.length && <div className="summary-checks"><strong>Information to check</strong><ul>{[...new Set(checks)].map((text, index) => <li key={index}>{text}</li>)}</ul></div>}
          {component.source && <MoreInformation className="summary-source" title="Component source" preload={detailed}><p>{component.source}</p></MoreInformation>}
          {notes.filter(row => row.componentId === component.id && row.source).map(row => <MoreInformation className="summary-source" key={row.id} title="Note source" preload={detailed}><p>{row.source}</p></MoreInformation>)}
          {!!properties.filter(row => row.componentId === component.id).length && <details className="summary-extra"><summary>Other recorded values</summary><ul>{properties.filter(row => row.componentId === component.id).map(row => <li key={row.id}>{row.name}: {isEnergyRatingName(row.name) ? <EnergyLabelBadge value={row.valueText ?? row.valueNumber} /> : row.valueNumber ?? row.valueText ?? "Unknown"} {row.unit}{row.source && <small>{row.source}</small>}</li>)}</ul></details>}
        </div></details>;
      })}
      {!visibleComponents.length && filter !== "whole" && !(filter === "all" && visibleGeneralWork.length) && <p>{query.trim() ? "No components or linked maintenance match your search in this category." : upcomingOnly ? "No work is planned in this category from " + year + " onwards. Select All recorded maintenance to see every component." : "No components recorded in this category."}</p>}
      {filter === "whole" && !visibleGeneralWork.length && <p>{query.trim() ? "No whole-building maintenance matches your search." : upcomingOnly ? "No whole-building work is planned from " + year + " onwards. Select All recorded maintenance to include past and undated records." : "No whole-building maintenance recorded."}</p>}
      {(filter === "all" || filter === "whole") && visibleGeneralWork.length > 0 && <article className="summary-component" id={reviewComponentId("")} tabIndex={-1}><h4>Whole-building maintenance</h4><MaintenanceSummary rows={visibleGeneralWork} detailed={detailed} upcomingOnly={upcomingOnly} year={year} expanded={Boolean(query.trim())} /></article>}
    </section>
    }
    {section === "notes" && <><h3>Other building notes and values</h3>{buildingNotes.length === 0 && !properties.some(row => !row.componentId) && <p>No other building notes or values recorded.</p>}{(buildingNotes.length > 0 || properties.some(row => !row.componentId)) && <details className="summary-extra"><summary>Other building notes and values</summary><ul>{buildingNotes.map(row => <li key={row.id}>{row.text}{row.source && <small>{row.source}</small>}</li>)}{properties.filter(row => !row.componentId).map(row => <li key={row.id}>{row.name}: {isEnergyRatingName(row.name) ? <EnergyLabelBadge value={row.valueText ?? row.valueNumber} /> : row.valueNumber ?? row.valueText ?? "Unknown"} {row.unit}{row.source && <small>{row.source}</small>}</li>)}</ul></details>}
    </>}
    {section === "building" && (buildingEvidence.length > 0 || b.maintenanceSource || b.maintenancePlan !== "Unknown") && <MoreInformation className="summary-source" title="Building documents and sources" preload={detailed}>{b.maintenancePlan !== "Unknown" && <p>Maintenance plan: {b.maintenancePlan}</p>}{b.maintenanceSource && <p>{b.maintenanceSource}</p>}{buildingEvidence.map(row => <p key={row.id}>{row.text}{row.source && " · " + row.source}</p>)}</MoreInformation>}
  </div></div></div>;
}
