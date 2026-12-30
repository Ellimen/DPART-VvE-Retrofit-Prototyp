import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { emptyAssessment, newAssessment, parseAssessment } from "../lib/assessment-model.ts";
import { assessmentReadiness } from "../lib/assessment-readiness.ts";
import { GET, POST } from "../app/api/assessment/completion/route.ts";
const directory = mkdtempSync(join(tmpdir(), "vve-empty-")); let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); });
after(() => rmSync(directory, { recursive: true, force: true }));

test("new and cleared databases stay empty across reopen, including partial saves", () => {
  let db = openAssessmentDatabase(); assert.deepEqual(db.read(), emptyAssessment());
  const partial = db.read(); partial.building.homes = 30; db.save(parseAssessment(partial)); db.close();
  db = openAssessmentDatabase(); assert.equal(db.read().building.homes, 30); assert.equal(db.read().building.name, ""); assert.equal(db.read().components.length, 0); db.close();
  const sql = new DatabaseSync(process.env.VVE_DATABASE_PATH);
  sql.exec("PRAGMA foreign_keys=OFF; DELETE FROM buildings;"); sql.close();
  db = openAssessmentDatabase(); assert.deepEqual(db.read(), emptyAssessment()); db.close();
});

test("only the exact untouched legacy example is removed; saved and directly edited data survive", () => {
  let db = openAssessmentDatabase(); db.save(newAssessment()); db.close();
  let sql = new DatabaseSync(process.env.VVE_DATABASE_PATH);
  sql.exec("UPDATE buildings SET revision=0,is_example=1,updated_at=''"); sql.close();
  db = openAssessmentDatabase(); const migrated = db.read(); assert.equal(migrated.building.name, ""); assert.equal(migrated.components.length, 0); assert.equal(migrated.building.revision, 1); db.close();
  db = openAssessmentDatabase(); const own = newAssessment(); own.building.revision = db.read().building.revision; own.building.name = "My real VvE"; db.save(own); db.close();
  db = openAssessmentDatabase(); assert.equal(db.read().building.name, "My real VvE"); db.close();
  sql = new DatabaseSync(process.env.VVE_DATABASE_PATH); sql.exec("UPDATE buildings SET revision=0,is_example=1,updated_at=''"); sql.close();
  db = openAssessmentDatabase(); assert.equal(db.read().building.name, "My real VvE"); assert.equal(db.read().components.length, 3); db.close();
});

test("completion requires saved essentials and locks edits until explicit Reopen", async () => {
  const request = (revision, complete) => new Request("http://localhost/api/assessment/completion", { method: "POST", body: JSON.stringify({ revision, complete }) });
  assert.equal((await POST(request(0, true))).status, 400);
  let db = openAssessmentDatabase(); const full = newAssessment(); full.building.address = "Teststraat 1";
  assert.ok(assessmentReadiness(full).every(check => check.done));
  const saved = db.save(full); db.close();
  assert.equal((await POST(request(0, true))).status, 409);
  assert.equal((await POST(request(saved.building.revision, true))).status, 200);
  assert.equal(GET().status, 200); assert.equal((await GET().json()).complete, true);
  db = openAssessmentDatabase();
  try {
    assert.equal(db.completion(), true);
    const original = db.read(), changed = structuredClone(original); changed.building.homes = 25;
    assert.throws(() => db.save(changed), /Open 1\.3 and choose Reopen this step/);
    assert.throws(() => db.setMjopAvailability("yes"), /Open 1\.3 and choose Reopen this step/);
    assert.deepEqual(db.read(), original); assert.equal(db.completion(), true);
    db.setCompletion(saved.building.revision, false);
    db.save(changed); assert.equal(db.completion(), false);
  } finally { db.close(); }
  assert.equal((await POST(request(saved.building.revision + 1, true))).status, 200);
  assert.equal((await POST(request(saved.building.revision + 1, false))).status, 200);
  assert.equal((await GET().json()).complete, false);
});
