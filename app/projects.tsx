"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { projectLink, type Project, type ProjectSummary } from "../lib/project";
import { nextWorkspaceStep, taskLabels, type View } from "./prototype";
import { useProject } from "./project-context";
import { EnergyLabelBadge } from "./rating-badges";
import { Dialog } from "./project-ui";
import { Icon } from "./icons";

type Entry = ProjectSummary | (Project & { unavailable: true });

export function useProjectDirectory(dashboard: boolean) {
  const { id } = useProject();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(n => n + 1), []);
  const wasDashboard = useRef(dashboard);
  useEffect(() => {
    const leavingDashboard = wasDashboard.current && !dashboard;
    wasDashboard.current = dashboard;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/projects", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const results: Entry[] = await response.json();
        if (!controller.signal.aborted) { setEntries(results); setError(false); }
      } catch { if (!controller.signal.aborted) setError(true); }
    }
    if (!leavingDashboard || !entries.length) void load();
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [dashboard, refresh, version]);
  return { entries, error, refresh, active: entries.find(item => item.id === id) };
}
export type Directory = ReturnType<typeof useProjectDirectory>;

function displayName(entry: Entry) {
  return entry.name || ("buildingName" in entry && entry.buildingName.trim()) || "Renovation project";
}

export function ProjectSwitcher({ directory, view, name }: { directory: Directory; view: View; name: string }) {
  const { id } = useProject();
  return <label className="project-switcher">
    <span>Project</span>
    <select aria-label="Active project" value={id} title={name} onChange={event => {
      const next = event.target.value;
      if (next !== id) window.location.assign(projectLink(next, view === "chat" || view === "dashboard" ? view : "workflow"));
    }}>
      <option value={id}>{name}</option>
      {directory.entries.filter(item => item.id !== id).map(item =>
        <option value={item.id} disabled={"unavailable" in item} key={item.id}>{displayName(item)}</option>)}
    </select>
  </label>;
}

export function ProjectList({ active, directory, loading, loadError }: {
  active: ProjectSummary; directory?: Directory; loading: boolean; loadError?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  function open(project?: Entry) {
    setEditing(project ?? null);
    setName(project ? displayName(project) : "");
    setError("");
    dialog.current?.showModal();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/projects", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editing?.id, name: name.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      dialog.current?.close();
      directory?.refresh();
      if (!editing) window.location.assign(projectLink(result.id, "dashboard"));
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save your project."); }
    finally { setSaving(false); }
  }
  const projects = [active, ...(directory?.entries ?? []).filter(entry => entry.id !== active.id)];
  return <>
    <div className="projects-heading">
      <h1 id="dashboard-title" tabIndex={-1}>Dashboard</h1>
      <button className="primary" type="button" aria-haspopup="dialog" onClick={() => open()}><span aria-hidden="true">＋</span> New project</button>
    </div>
    {directory?.error && <p role="alert">Could not load the project list. <button className="quiet" type="button" onClick={directory.refresh}>Try again</button></p>}
    <div className="projects-grid">
      {projects.map(entry => {
        if ("unavailable" in entry) return <article className="dashboard-project" key={entry.id}><h2>{displayName(entry)}</h2><p role="alert">Project data unavailable.</p></article>;
        const current = entry.id === active.id;
        const pending = current && loading;
        const next = nextWorkspaceStep(entry.assessmentComplete, entry.completed);
        const title = displayName(entry);
        const link = (view: View) => current ? "#" + view : projectLink(entry.id, view);
        const location = [entry.buildingName !== title && entry.buildingName, entry.city].filter(Boolean).join(" · ");
        return <article key={entry.id} className="dashboard-project" data-current={current} aria-labelledby={"project-" + entry.id}>
          <div className="project-hero">
            <div className="project-title-row">
              <p className="eyebrow">{current ? "Active project" : "Project"}</p>
              <button type="button" className="quiet" disabled={saving} aria-label={"Rename " + title} onClick={() => open(entry)}>Rename</button>
            </div>
            <h2 id={"project-" + entry.id}>{title}</h2>
            {location && <p className="muted">{location}</p>}
            <div className="project-actions">
              <a className="primary" href={link("workflow")}>Open project workflow <span aria-hidden="true">→</span></a>
              <a className="secondary" href={link("chat")}><Icon name="chat" />VvE chat</a>
            </div>
          </div>
          <dl className="project-facts">
            <div><dt>Homes</dt><dd>{pending ? "…" : entry.homes ?? "Unknown"}</dd></div>
            <div><dt>Components</dt><dd>{pending ? "…" : entry.componentCount}</dd></div>
            <div><dt>Energy label</dt><dd>{pending ? "…" : <EnergyLabelBadge value={entry.energyLabel} />}</dd></div>
          </dl>
          <div className="dashboard-next">
            {current && loadError ? <p role="alert">{loadError}</p> : pending ? <p role="status">Loading your next step.</p> : next ? <>
              <p className="eyebrow">{taskLabels.nextOpen}</p>
              <a className="next-step-link" href={link(next.view)}>{next.id} · {next.title}<span aria-hidden="true">→</span></a>
            </> : <>
              <p className="eyebrow">2.1 completed</p>
              <a className="next-step-link" href={link("feasibility-5")}>Review decision brief <span aria-hidden="true">→</span></a>
            </>}
          </div>
        </article>;
      })}
    </div>
    <Dialog id="project-editor" dialogRef={dialog} title={editing ? "Rename project" : "New project"}>
      <form className="project-form" onSubmit={submit}>
        <label>Project name<input autoFocus required maxLength={100} value={name} placeholder="e.g. Parkhof Bloei renovation" onChange={event => setName(event.target.value)} /></label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={!name.trim() || saving}>{saving ? "Saving…" : editing ? "Save name" : "Create project"}</button>
      </form>
    </Dialog>
  </>;
}
