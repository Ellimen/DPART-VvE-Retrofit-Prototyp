import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment, parseAssessment, ValidationError } from "../lib/assessment-model.ts";
import { assessmentReadiness } from "../lib/assessment-readiness.ts";
import { taskSnapshot } from "../lib/task-context.ts";
import { emptyBuildingRecord } from "../lib/mjop-schema.ts";
import { uiModules } from "./helpers/render-ui.mjs";

test("an existing building database gains an unknown heritage status without losing records", () => {
  const directory = mkdtempSync(join(tmpdir(), "vve-heritage-")), path = join(directory, "building.sqlite");
  let db = openAssessmentDatabase(path);
  try {
    const saved = db.save(newAssessment()); db.close();
    const legacy = new DatabaseSync(path);
    legacy.exec("ALTER TABLE buildings DROP COLUMN heritage_status"); legacy.close();
    db = openAssessmentDatabase(path);
    assert.deepEqual(db.read(), saved);
    const updated = db.read(); updated.building.heritageStatus = "Yes";
    db.save(parseAssessment(updated)); db.close(); db = openAssessmentDatabase(path);
    assert.equal(db.read().building.heritageStatus, "Yes");
    assert.deepEqual(db.read().components, saved.components);
    assert.equal(taskSnapshot(db.read()).building.heritageStatus, "Yes");
    assert.equal(emptyBuildingRecord(db.read()).building.heritageStatus, "Unknown");
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("heritage status accepts yes, no and unknown without making it a completion requirement", () => {
  const record = newAssessment(); record.building.address = "Teststraat 1";
  for (const value of ["Yes", "No", "Unknown"]) {
    record.building.heritageStatus = value;
    assert.equal(parseAssessment(record).building.heritageStatus, value);
    assert.ok(assessmentReadiness(record).every(check => check.done));
  }
  delete record.building.heritageStatus;
  assert.equal(parseAssessment(record).building.heritageStatus, "Unknown");
  record.building.heritageStatus = "Listed because it is old";
  assert.throws(() => parseAssessment(record), ValidationError);
});

test("heritage help stays available when the saved field is locked", async () => {
  const modules = uiModules();
  try {
    const { HeritageStatusField } = await modules.load("app/heritage-status-field.tsx");
    const { TaskEditScope } = await modules.load("app/assessment-field.tsx");
    const html = renderToStaticMarkup(h(TaskEditScope, { readOnly: true }, h(HeritageStatusField, { value: "Yes", onChange() { throw Error("No edits expected"); } })));
    assert.match(html, /<select[^>]*disabled=""/);
    assert.match(html, /<option selected="">Yes<\/option>/);
    const help = html.match(/<button[^>]*aria-label="About historic or protected buildings"[^>]*>/)[0];
    assert.match(help, /type="button"/); assert.match(help, /aria-expanded="false"/);
    assert.doesNotMatch(help, /disabled/);
  } finally { modules.close(); }
});
