import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase, RevisionConflict } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { storeChatImage, chatImageResponse } from "../lib/chat-assets.ts";
import { POST } from "../app/api/demo-reset/route.ts";
import { clearDemoBrowserData, resetDemoFromBrowser, projectStorageKey, demoResetStorageKey, reloadAfterDemoReset, isDemoResetReload } from "../lib/demo-browser.ts";
import { chatStorageKey, stepChatStorageKey } from "../lib/chat-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

async function databaseFixture(run) {
  const directory = mkdtempSync(join(tmpdir(), "vve-demo-reset-"));
  const previous = process.env.VVE_DATABASE_PATH;
  const path = join(directory, "demo.sqlite"); process.env.VVE_DATABASE_PATH = path;
  try { await run(path); }
  finally {
    if (previous === undefined) delete process.env.VVE_DATABASE_PATH; else process.env.VVE_DATABASE_PATH = previous;
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep));
    rmSync(directory, { recursive: true, force: true });
  }
}
const request = (body = { confirmation: "RESET" }, origin = "http://localhost", site = "same-origin") => new Request("http://localhost/api/demo-reset", { method: "POST", headers: { Origin: origin, "Sec-Fetch-Site": site, "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

test("confirmed reset clears every demo data store and invalidates pre-reset saves", async () => databaseFixture(async () => {
  const building = openAssessmentDatabase(), study = openFeasibilityDatabase(), knowledge = openKnowledge();
  try {
    const data = newAssessment(); data.building.name = "Reset VvE"; data.building.address = "Teststraat 1";
    const saved = building.save(data); building.setMjopAvailability("yes"); building.setCompletion(saved.building.revision, true);
    let studyRecord = study.read();
    studyRecord = study.save(studyRecord.revision, saved.building.revision, { ...emptyFeasibility(), reviewed: true, scenarios: [{ ...newScenario("roof-option"), title: "Roof insulation", measures: "Insulate the shared roof.", componentIds: ["roof"] }] });
    studyRecord = study.complete(studyRecord.revision, "2.1.1", true);
    knowledge.put("doc-reset", "Plan.pdf", "RESET-TEST document", "document", { pageCount: 1, pages: [{ page: 1, text: "RESET-TEST page" }] });
    knowledge.put("memory-reset", "Remembered fact", "RESET-TEST memory", "memory");
    knowledge.put("change-reset", "Pending changes", "RESET-TEST proposal", "change");
    const image = storeChatImage("test.png", Buffer.from("image bytes"));
    assert.equal(chatImageResponse(image.assetId).status, 200);
    for (const invalid of [request({}, "https://elsewhere.example"), request({}, "http://localhost", "cross-site"), request({}, ""), request({}), request("not JSON"), request("x".repeat(1025))]) {
      assert.ok([400, 403].includes((await POST(invalid)).status));
      assert.deepEqual(building.read(), saved);
      assert.equal(knowledge.list().length, 2);
    }
    const response = await POST(request());
    assert.equal(response.status, 200); assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), { reset: true });
    const blank = building.read();
    assert.equal(blank.building.name, ""); assert.equal(blank.building.floorAreaM2, null);
    for (const key of ["components", "maintenance", "energy", "notes", "properties"]) assert.deepEqual(blank[key], []);
    assert.equal(blank.building.revision, saved.building.revision + 1);
    assert.equal(building.completion(), false); assert.equal(building.mjopAvailability(), null);
    const emptyStudy = study.read();
    assert.deepEqual(emptyStudy.data, emptyFeasibility()); assert.deepEqual(emptyStudy.completed, []);
    assert.ok(emptyStudy.revision > studyRecord.revision);
    assert.throws(() => building.save(saved), RevisionConflict);
    assert.throws(() => study.save(studyRecord.revision, saved.building.revision, studyRecord.data), RevisionConflict);
    assert.deepEqual(knowledge.list(), []); assert.deepEqual(knowledge.search("RESET-TEST"), []);
    assert.equal(knowledge.get("change-reset"), undefined);
    assert.equal(knowledge.pdfPageCount("doc-reset"), null); assert.equal(knowledge.pdfPage("doc-reset", 1), undefined);
    assert.equal(chatImageResponse(image.assetId).status, 404);
    assert.equal((await POST(request())).status, 200, "a blank workspace can be reset again");
  } finally { knowledge.close(); study.close(); building.close(); }
}));

test("reset works before optional stores exist and rolls back all stores on a deletion failure", async () => databaseFixture(async path => {
  const building = openAssessmentDatabase();
  try {
    building.resetDemo(); assert.deepEqual(building.read().components, []);
    const data = newAssessment(); data.building.revision = building.read().building.revision;
    const saved = building.save(data);
    const knowledge = openKnowledge();
    try { knowledge.put("keep", "Keep", "ROLLBACK evidence", "document"); } finally { knowledge.close(); }
    const sql = new DatabaseSync(path);
    try {
      sql.exec("CREATE TRIGGER reject_reset BEFORE DELETE ON maintenance BEGIN SELECT RAISE(ABORT,'Reset test failure'); END");
      assert.throws(() => building.resetDemo(), /Reset test failure/);
      assert.deepEqual(building.read(), saved);
      const after = openKnowledge();
      try { assert.equal(after.get("keep").text, "ROLLBACK evidence"); assert.equal(after.search("ROLLBACK").length, 1); } finally { after.close(); }
      sql.exec("DROP TRIGGER reject_reset");
    } finally { sql.close(); }
  } finally { building.close(); }
}));

function browserStorage() {
  const items = new Map([[projectStorageKey, "preferences"], [chatStorageKey, "chat"], [stepChatStorageKey("assessment"), "step chat"], [stepChatStorageKey("feasibility-2"), "another step"], ["unrelated-app", "keep"], [chatStorageKey + "-unrelated", "keep too"]]);
  return { get length() { return items.size; }, key: i => [...items.keys()][i] ?? null, getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: key => items.delete(key) };
}

test("browser cleanup is scoped to the demo and occurs only after a successful confirmed reset", async () => {
  const storage = browserStorage(); let calls = 0;
  await assert.rejects(() => resetDemoFromBrowser(async () => Response.json({ error: "Try again" }, { status: 500 }), storage), /Try again/);
  assert.equal(storage.getItem(chatStorageKey), "chat"); assert.equal(storage.getItem(projectStorageKey), "preferences");
  await resetDemoFromBrowser(async (url, init) => {
    calls++; assert.equal(url, "/api/demo-reset"); assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { confirmation: "RESET" });
    return Response.json({ reset: true });
  }, storage);
  assert.equal(calls, 1);
  for (const key of [projectStorageKey, chatStorageKey, stepChatStorageKey("assessment"), stepChatStorageKey("feasibility-2")]) assert.equal(storage.getItem(key), null);
  assert.equal(storage.getItem("unrelated-app"), "keep"); assert.equal(storage.getItem(chatStorageKey + "-unrelated"), "keep too");
  assert.ok(storage.getItem(demoResetStorageKey));
  clearDemoBrowserData(storage); assert.equal(storage.getItem("unrelated-app"), "keep");
  assert.equal(isDemoResetReload(), false);
  let reloaded = 0;
  const location = { hash: "#assessment", reload() { reloaded++; } };
  reloadAfterDemoReset(location);
  assert.equal(location.hash, "#dashboard"); assert.equal(reloaded, 1);
  assert.equal(isDemoResetReload(), true, "confirmed reset reload is exempt from unsaved-draft warnings");
});

test("the dashboard reset tool and confirmation start closed and show the deletion scope", async () => {
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const AssessmentProvider=({children})=>children;export const useAssessment=()=>({record:null,loading:false,assessmentComplete:false});` });
  try {
    const { Dashboard } = await modules.load("app/workspace.tsx");
    const html = renderToStaticMarkup(h(Dashboard, { state: { completed: [], detail: "compact", delivery: "auto" } }));
    assert.match(html, /<details class="demo-tools"><summary>Demo tools/);
    assert.match(html, /aria-haspopup="dialog"[^>]*>Reset demo/);
    assert.match(html, /Delete demo data/); assert.match(html, />Cancel</);
    assert.match(html, /everyone using this instance/); assert.match(html, /Unsaved edits/);
    assert.doesNotMatch(html, /<(?:dialog|details)[^>]*\sopen(?:[=>\s])/);
  } finally { modules.close(); }
});
