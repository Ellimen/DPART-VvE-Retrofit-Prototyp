import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as directory from "../app/api/projects/route.ts";
import * as assessment from "../app/api/assessment/route.ts";
import * as feasibility from "../app/api/feasibility/route.ts";
import * as knowledge from "../app/api/chat/knowledge/route.ts";
import * as images from "../app/api/chat/attachments/[id]/route.ts";
import * as reset from "../app/api/demo-reset/route.ts";
import { DatabaseSync } from "node:sqlite";
import { inProject } from "../lib/project-db.ts";
import { projectKey, projectApiUrl } from "../lib/project.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { storeChatImage } from "../lib/chat-assets.ts";
import { chatStorageKey } from "../lib/chat-model.ts";
import { clearDemoBrowserData } from "../lib/demo-browser.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const folder = mkdtempSync(join(tmpdir(), "vve-projects-"));
let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(folder, ++index + ".sqlite"); });
after(() => {
  assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
  rmSync(folder, { recursive: true, force: true });
});

const request = (id, method = "GET", data) => new Request("http://localhost/api/test" + (id ? "?project=" + id : ""), {
  method, headers: { origin: "http://localhost", "Content-Type": "application/json" }, body: JSON.stringify(data),
});
async function create(name) {
  const result = await directory.POST(request(null, "POST", { name }));
  assert.equal(result.status, 201);
  return result.json();
}

test("existing projects survive setup, parallel edits, renaming and a different project's reset", async () => {
  const db = openAssessmentDatabase();
  const original = newAssessment();
  original.building.name = "Parkhof";
  original.building.address = "Teststraat 3";
  const saved = db.save(original);
  db.setCompletion(saved.building.revision, true);
  db.close();
  const [{ buildingName, assessmentComplete }] = await directory.GET().json();
  assert.equal(buildingName, "Parkhof");
  assert.equal(assessmentComplete, true);
  const a = await create("  Roof A  "), b = await create("Facade B");
  assert.equal(a.name, "Roof A");
  const save = async (id, name) => {
    const record = await (await assessment.GET(request(id))).json();
    assert.equal(record.building.name, "");
    record.building.name = name;
    record.building.address = "Teststraat 1";
    assert.equal((await assessment.PUT(request(id, "PUT", record))).status, 200);
  };
  await Promise.all([save(a.id, "Building A"), save(b.id, "Building B")]);
  const study = await feasibility.GET(request(a.id)).json();
  study.data.reviewed = true;
  const { revision, buildingRevision, data } = study;
  assert.equal((await feasibility.PUT(request(a.id, "PUT", { revision, buildingRevision, data }))).status, 200);
  assert.equal((await feasibility.GET(request(a.id)).json()).data.reviewed, true);
  assert.equal((await feasibility.GET(request(b.id)).json()).data.reviewed, false);
  assert.equal((await directory.PATCH(request(null, "PATCH", { id: a.id, name: "Roof A2" }))).status, 200);
  const list = await directory.GET().json();
  assert.deepEqual(list.map(item => item.buildingName), ["Parkhof", "Building A", "Building B"]);
  assert.equal(list[1].name, "Roof A2");
  assert.equal((await reset.POST(request(b.id, "POST", { confirmation: "RESET" }))).status, 200);
  assert.deepEqual((await directory.GET().json()).map(item => item.buildingName), ["Parkhof", "Building A", ""]);
  assert.equal((await (await assessment.GET(request())).json()).building.name, "Parkhof");
});

test("project context follows async chat work and keeps saved memories and image reads separate", async () => {
  const { id } = await create("Solar");
  const putImage = inProject(async () => {
    await new Promise(resolve => setImmediate(resolve));
    return Response.json(storeChatImage("test.png", Buffer.from("sample")));
  });
  const [image, memory] = await Promise.all([
    putImage(request(id)), knowledge.POST(request(null, "POST", { title: "Test", text: "Saved for Parkhof only" })),
  ]);
  assert.equal(memory.status, 200);
  const { assetId } = await image.json();
  const getImage = project => images.GET(request(project), { params: Promise.resolve({ id: assetId }) });
  assert.equal((await getImage(id)).status, 200);
  assert.equal((await getImage("default")).status, 404);
  assert.match(await (await knowledge.GET(request())).text(), /Test/);
  assert.doesNotMatch(await (await knowledge.GET(request(id))).text(), /Test/);
  assert.equal((await reset.POST(request(null, "POST", { confirmation: "RESET" }))).status, 200);
  assert.equal((await getImage(id)).status, 200);
  assert.equal((await directory.GET().json()).length, 2);
});

test("unknown or ambiguous project requests cannot fall back to the original database", async () => {
  assert.equal((await assessment.GET(request("../outside"))).status, 404);
  assert.equal((await assessment.GET(request("00000000-0000-4000-8000-000000000000"))).status, 404);
  assert.equal((await assessment.GET(request("default&project=default"))).status, 400);
  assert.equal((await directory.POST(request(null, "POST", { name: "  " }))).status, 400);
  assert.equal((await directory.PATCH(request(null, "PATCH", { id: "missing", name: "New" }))).status, 404);
});

test("browser chat keys and reset are scoped to one project and keep existing URL parameters", () => {
  const keys = [chatStorageKey, chatStorageKey + "-step-assessment"];
  const values = new Set(["default", "other"].flatMap(id => keys.map(key => projectKey(id, key))));
  const storage = { get length() { return values.size; }, key: i => [...values][i], removeItem: key => values.delete(key) };
  assert.equal(values.size, 4);
  clearDemoBrowserData(storage, "other");
  assert.deepEqual([...values], keys);
  assert.equal(projectApiUrl("other", "/api/chat/knowledge?id=1"), "/api/chat/knowledge?id=1&project=other");
});

test("dashboard links, adjacent tasks and workflow hints identify the right project and step", async () => {
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: "export function AssessmentProvider({children}){return children;} export function useAssessment(){return {record:null,loading:false,assessmentComplete:false};}",
  });
  try {
    const { Dashboard, Workflow } = await modules.load("app/workspace.tsx");
    const { TaskTimeline } = await modules.load("app/task-timeline.tsx");
    const active = { id: "default", name: "Roof A" };
    const other = { id: "other", name: "Facade B", buildingName: "Tower", city: "Venlo", homes: 10, componentCount: 2, energyLabel: "", assessmentComplete: true, completed: ["2.1.1"] };
    const html = renderToStaticMarkup(h(Dashboard, { state: { completed: [] }, directory: { active, entries: [active, other] } }));
    assert.match(html, /Roof A/);
    assert.match(html, /Facade B/);
    for (const hash of ["workflow", "feasibility-2"]) assert.ok(html.includes('href="?project=other#' + hash + '"'));
    assert.doesNotMatch(html, /Mr VvE|Your building overview/);
    const timeline = view => renderToStaticMarkup(h(TaskTimeline, { view, assessmentComplete: true, completed: ["2.1.1"] }));
    assert.match(timeline("feasibility-2"), /href="#feasibility-1".*aria-current="step".*2\.1\.2.*href="#feasibility-3"/);
    assert.match(timeline("feasibility-5"), /href="#workflow\?step=D2"/);
    assert.match(timeline("assessment"), /href="#workflow\?step=D1".*href="#feasibility-1"/);
    const workflow = renderToStaticMarkup(h(Workflow, { completed: [], projectName: "Roof A" }));
    assert.match(workflow, /Roof A/);
    assert.doesNotMatch(workflow, /Decisions across phases/);
    for (const [step, hint] of [["3.2", "Quotes and funding"], ["3.3", "Project-specific permissions"]]) {
      const row = workflow.split('data-workflow-step="' + step + '"')[1].split("</li>")[0];
      assert.ok(row.includes(hint) && row.includes('aria-expanded="false"'));
    }
  } finally { modules.close(); }
});

test("deletion removes only the chosen project, including uploaded records, and permits an empty catalogue", async () => {
  const { projectFile, projects, projectExists } = await import("../lib/project-db.ts");
  const { existsSync } = await import("node:fs");
  const a = await create("Roof A"), b = await create("Roof B");
  const original = openAssessmentDatabase(); const originalData = newAssessment(); originalData.building.name = "Original";
  original.save(originalData); original.close();
  assert.equal((await knowledge.POST(request(null, "POST", { title: "Test", text: "Original-only knowledge" }))).status, 200);
  assert.equal((await directory.DELETE(request(null, "DELETE", { id: a.id, confirmation: a.id }))).status, 200);
  assert.equal(existsSync(projectFile(a.id)), false);
  assert.equal((await assessment.GET(request(a.id))).status, 404);
  assert.equal((await assessment.GET(request())).status, 200);
  assert.equal((await directory.DELETE(request(null, "DELETE", { id: "default", confirmation: "default" }))).status, 200);
  assert.deepEqual(projects().map(p => p.id), [b.id]);
  assert.equal(projectExists("default"), false);
  assert.equal((await assessment.GET(request())).status, 404);
  assert.equal((await assessment.GET(request(b.id))).status, 200);
  const primary = new DatabaseSync(process.env.VVE_DATABASE_PATH);
  try {
    assert.deepEqual(primary.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name), ["workspace_projects"]);
  } finally { primary.close(); }
  assert.equal((await directory.DELETE(request(null, "DELETE", { id: b.id, confirmation: b.id }))).status, 200);
  assert.deepEqual(await directory.GET().json(), []);
  assert.deepEqual(projects(), [], "reading the catalogue must not recreate the demo");
  const next = await create("New start");
  assert.deepEqual(projects().map(p => p.id), [next.id]);
  assert.equal((await assessment.GET(request(next.id))).status, 200);
});

test("deletion needs confirmation, rejects cross-site and invalid IDs, and waits for active requests", async () => {
  const { id } = await create("In use");
  assert.equal((await directory.DELETE(request(null, "DELETE", { id }))).status, 400);
  assert.equal((await directory.DELETE(request(null, "DELETE", { id: "../outside", confirmation: "../outside" }))).status, 404);
  const cross = new Request("http://localhost/api/projects", { method: "DELETE", headers: { origin: "https://other.invalid" }, body: JSON.stringify({ id, confirmation: id }) });
  assert.equal((await directory.DELETE(cross)).status, 403);
  let release;
  const running = inProject(async () => { await new Promise(resolve => { release = resolve; }); return Response.json({ ok: true }); })(request(id));
  const pending = await directory.DELETE(request(null, "DELETE", { id, confirmation: id }));
  assert.equal(pending.status, 409); assert.match((await pending.json()).error, /busy/);
  release(); await running;
  assert.equal((await directory.DELETE(request(null, "DELETE", { id, confirmation: id }))).status, 200);
  assert.equal((await directory.DELETE(request(null, "DELETE", { id, confirmation: id }))).status, 404);
});

test("project cards retain catalogue order when the active project changes and have no chat shortcut", async () => {
  const modules = uiModules();
  try {
    const { ProjectList } = await modules.load("app/projects.tsx");
    const entries = ["first", "second", "third"].map(id => ({ id, name: id, buildingName: id, city: "", homes: 17, componentCount: 7, energyLabel: "", assessmentComplete: false, completed: [] }));
    for (const active of [entries[0], entries[2]]) {
      const html = renderToStaticMarkup(h(ProjectList, { active, directory: { entries }, loading: false }));
      const cards = [...html.matchAll(/<article[^>]*aria-labelledby="project-([^"]+)"/g)].map(row => row[1]);
      assert.deepEqual(cards, entries.map(row => row.id));
      assert.equal((html.match(/Open project workflow/g) ?? []).length, 3);
      assert.doesNotMatch(html, /VvE chat|Demo tools|Reset demo/);
      assert.equal((html.match(/aria-label="Project settings for (?:first|second|third)"/g) ?? []).length, 3);
    }
    const empty = renderToStaticMarkup(h(ProjectList, { directory: { entries: [] }, loading: false }));
    assert.match(empty, /No projects yet/); assert.doesNotMatch(empty, /dashboard-project"/);
  } finally { modules.close(); }
});

test("deleting a project clears its chats without clearing shared appearance or another project", async () => {
  const { clearProjectBrowserData, navigateAfterProjectDeletion, isDemoResetReload } = await import("../lib/demo-browser.ts");
  const { themeStorageKey } = await import("../lib/theme.ts");
  const values = new Set([chatStorageKey, chatStorageKey + "-step-assessment", projectKey("other", chatStorageKey), themeStorageKey, "unrelated"]);
  const storage = { get length() { return values.size; }, key: i => [...values][i], removeItem: key => values.delete(key) };
  clearProjectBrowserData(storage, "default");
  assert.deepEqual([...values], [projectKey("other", chatStorageKey), themeStorageKey, "unrelated"]);
  let destination; navigateAfterProjectDeletion({ assign: url => { destination = url; } });
  assert.equal(destination, "/#dashboard"); assert.equal(isDemoResetReload(), true, "confirmed deletion does not trigger a misleading unsaved-edits warning");
});
