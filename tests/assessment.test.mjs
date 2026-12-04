import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openAssessmentDatabase, RevisionConflict } from "./helpers/assessment-fixture.mjs";
import { newAssessment, parseAssessment, ValidationError, missingAssessmentInfo } from "../lib/assessment-model.ts";

test("typed rows and building-specific properties survive closing and reopening SQLite", () => {
  const directory = mkdtempSync(join(tmpdir(), "vve-assessment-"));
  const path = join(directory, "assessment.sqlite");
  let db = openAssessmentDatabase(path);
  try {
    const input = db.read();
    input.building.name = "VvE Test";
    input.building.floorAreaM2 = null;
    input.components.push({ ...input.components[0], id: "second-roof", name: "Garage roof", areaM2: 0 });
    input.properties = [
      { id: "width", componentId: "", name: "Courtyard width", valueNumber: 1.8, valueText: null, unit: "m", source: "Survey, p. 4" },
      { id: "access", componentId: "second-roof", name: "Roof access", valueNumber: null, valueText: "Through apartment 12", unit: "", source: "Inspection notes" },
    ];
    input.maintenance[0].cost = 0;
    const saved = db.save(parseAssessment(input));
    db.close();
    db = openAssessmentDatabase(path);
    assert.deepEqual(db.read(), saved);
    assert.equal(saved.building.revision, input.building.revision + 1);
    assert.equal(saved.building.isExample, false);
    assert.equal(saved.maintenance[0].cost, 0);
    assert.equal(saved.building.floorAreaM2, null);
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("saving empty lists never reseeds deleted example data", () => {
  const db = openAssessmentDatabase(":memory:");
  try {
    const data = db.read();
    data.components = []; data.maintenance = []; data.notes = []; data.properties = []; data.energy = [];
    const saved = db.save(parseAssessment(data));
    assert.deepEqual(db.read(), saved);
    assert.equal(db.read().components.length, 0);
    assert.ok(missingAssessmentInfo(saved).some((text) => text.includes("energy consumption")));
  } finally { db.close(); }
});

test("stale revisions are rejected without overwriting a newer record", () => {
  const db = openAssessmentDatabase(":memory:");
  try {
    const tabOne = parseAssessment(db.read());
    const tabTwo = parseAssessment(db.read());
    tabOne.building.name = "First save";
    const saved = db.save(tabOne);
    tabTwo.building.name = "Stale save";
    assert.throws(() => db.save(tabTwo), RevisionConflict);
    assert.deepEqual(db.read(), saved);
  } finally { db.close(); }
});

test("a failed relational write rolls back the entire assessment", () => {
  const db = openAssessmentDatabase(":memory:");
  try {
    const before = db.read();
    const invalid = structuredClone(before);
    invalid.building.name = "Must not be committed";
    invalid.maintenance[0].componentId = "missing-component";
    assert.throws(() => db.save(invalid), /FOREIGN KEY/);
    assert.deepEqual(db.read(), before);
  } finally { db.close(); }
});

test("arbitrary property names and note text remain parameterised data", () => {
  const db = openAssessmentDatabase(":memory:");
  try {
    const data = db.read();
    const text = "'); DROP TABLE buildings; --";
    data.notes[0].text = text;
    data.properties = [{ id: "custom", componentId: "", name: text, valueNumber: -0.5, valueText: null, unit: "m", source: "Survey" }];
    db.save(parseAssessment(data));
    assert.equal(db.read().notes[0].text, text);
    assert.equal(db.read().properties[0].name, text);
    assert.equal(db.read().building.id, "den-hof");
  } finally { db.close(); }
});

test("validation rejects invalid types, references, duplicate IDs and ambiguous properties", () => {
  const changes = [
    (a) => { a.building.homes = "24"; },
    (a) => { a.building.id = "another-building"; },
    (a) => { a.building.constructionYear = 2020.5; },
    (a) => { a.building.assessmentDate = "2026-02-31"; },
    (a) => { a.components.push(a.components[0]); },
    (a) => { a.maintenance[0].componentId = "missing"; },
    (a) => { a.components[0].condition = 8; },
    (a) => { a.energy[0].unit = "m³"; },
    (a) => { a.energy[0].periodEnd = "2020-01-01"; },
    (a) => { a.notes[0].text = " "; },
    (a) => { a.properties.push({ id: "bad", componentId: "", name: "Width", valueText: "one", valueNumber: 1, unit: "m", source: "" }); },
    (a) => { a.properties.push({ id: "bad", componentId: "", name: "Width", valueText: null, valueNumber: null, unit: "m", source: "" }); },
    (a) => { a.notes = Array.from({ length: 101 }, (_, i) => ({ id: String(i), componentId: "", text: "Note", source: "" })); },
  ];
  for (const change of changes) {
    const data = newAssessment(); change(data);
    assert.throws(() => parseAssessment(data), ValidationError);
  }
});

test("unknown values stay null while valid zero values remain zero", () => {
  const data = newAssessment();
  data.energy[0].amount = 0;
  data.components[0].areaM2 = 0;
  data.maintenance[0].cost = null;
  const parsed = parseAssessment(data);
  assert.equal(parsed.energy[0].amount, 0);
  assert.equal(parsed.components[0].areaM2, 0);
  assert.equal(parsed.maintenance[0].cost, null);
});
