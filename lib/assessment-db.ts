import { projectDatabasePath } from "./project-db.ts";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { buildingId, emptyAssessment, newAssessment, type Assessment } from "./assessment-model.ts";
import { type MjopAvailability, ValidationError } from "./assessment-model.ts";
import { assessmentReadiness } from "./assessment-readiness.ts";

export class RevisionConflict extends Error {}

// SQLite rows contain ordinary typed columns, including individual extra properties.
// JSON is used only for HTTP transport, never as the database storage model.
export function openAssessmentDatabase(path = projectDatabasePath()) {
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE IF NOT EXISTS workflow_completion (step TEXT PRIMARY KEY, revision INTEGER NOT NULL) STRICT");
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS buildings (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL,
      construction_year INTEGER, homes INTEGER, floor_area_m2 REAL, assessment_date TEXT NOT NULL,
      summary TEXT NOT NULL, assessment_source TEXT NOT NULL, maintenance_plan TEXT NOT NULL,
      maintenance_source TEXT NOT NULL, energy_advice TEXT NOT NULL, energy_advice_source TEXT NOT NULL,
      revision INTEGER NOT NULL, is_example INTEGER NOT NULL, updated_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS components (
      id TEXT NOT NULL, building_id TEXT NOT NULL REFERENCES buildings(id), name TEXT NOT NULL,
      kind TEXT NOT NULL, location TEXT NOT NULL, area_m2 REAL, condition INTEGER,
      insulation TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL, notes TEXT NOT NULL,
      PRIMARY KEY(building_id, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS maintenance (
      id TEXT NOT NULL, building_id TEXT NOT NULL REFERENCES buildings(id), component_id TEXT,
      action TEXT NOT NULL, year INTEGER, cost REAL, cycle_years INTEGER, source TEXT NOT NULL,
      PRIMARY KEY(building_id, id), FOREIGN KEY(building_id, component_id) REFERENCES components(building_id, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS energy_records (
      id TEXT NOT NULL, building_id TEXT NOT NULL REFERENCES buildings(id), carrier TEXT NOT NULL,
      amount REAL, unit TEXT NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL,
      scope TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(building_id, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS building_notes (
      id TEXT NOT NULL, building_id TEXT NOT NULL REFERENCES buildings(id), component_id TEXT,
      text TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY(building_id, id),
      FOREIGN KEY(building_id, component_id) REFERENCES components(building_id, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS building_properties (
      id TEXT NOT NULL, building_id TEXT NOT NULL REFERENCES buildings(id), component_id TEXT,
      name TEXT NOT NULL, value_text TEXT, value_number REAL, unit TEXT NOT NULL, source TEXT NOT NULL,
      CHECK ((value_text IS NULL) != (value_number IS NULL)), PRIMARY KEY(building_id, id),
      FOREIGN KEY(building_id, component_id) REFERENCES components(building_id, id)
    ) STRICT;`);

  // Preserve existing records while adding optional, explicit navigation categories.
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!db.prepare("PRAGMA table_info(buildings)").all().some(column => column.name === "heritage_status")) db.exec("ALTER TABLE buildings ADD COLUMN heritage_status TEXT NOT NULL DEFAULT 'Unknown'");
    for (const table of ["components", "maintenance"]) {
      const columns = db.prepare(`PRAGMA table_info(${table})`).all();
      if (!columns.some(column => column.name === "category")) db.exec(`ALTER TABLE ${table} ADD COLUMN category TEXT NOT NULL DEFAULT ''`);
    }
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); db.close(); throw error; }

  function writeRows(a: Assessment) {
    const b = a.building;
    db.prepare(`INSERT INTO buildings (id,name,city,address,construction_year,homes,floor_area_m2,assessment_date,summary,assessment_source,maintenance_plan,maintenance_source,energy_advice,energy_advice_source,revision,is_example,updated_at,heritage_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, city=excluded.city, address=excluded.address,
      construction_year=excluded.construction_year, homes=excluded.homes, floor_area_m2=excluded.floor_area_m2,
      assessment_date=excluded.assessment_date, summary=excluded.summary, assessment_source=excluded.assessment_source,
      maintenance_plan=excluded.maintenance_plan, maintenance_source=excluded.maintenance_source,
      energy_advice=excluded.energy_advice, energy_advice_source=excluded.energy_advice_source,
      revision=excluded.revision, is_example=excluded.is_example, updated_at=excluded.updated_at, heritage_status=excluded.heritage_status`).run(
      b.id, b.name, b.city, b.address, b.constructionYear, b.homes, b.floorAreaM2, b.assessmentDate, b.summary,
      b.assessmentSource, b.maintenancePlan, b.maintenanceSource, b.energyAdvice, b.energyAdviceSource, b.revision, Number(b.isExample), b.updatedAt, b.heritageStatus ?? "Unknown",
    );
    for (const table of ["maintenance", "energy_records", "building_notes", "building_properties", "components"]) db.prepare(`DELETE FROM ${table} WHERE building_id = ?`).run(b.id);
    const component = db.prepare("INSERT INTO components (id,building_id,name,kind,location,area_m2,condition,insulation,source,status,notes,category) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const r of a.components) component.run(r.id, b.id, r.name, r.kind, r.location, r.areaM2, r.condition, r.insulation, r.source, r.status, r.notes, r.group ?? "");
    const maintenance = db.prepare("INSERT INTO maintenance (id,building_id,component_id,action,year,cost,cycle_years,source,category) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const r of a.maintenance) maintenance.run(r.id, b.id, r.componentId || null, r.action, r.year, r.cost, r.cycleYears, r.source, r.group ?? "");
    const energy = db.prepare("INSERT INTO energy_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const r of a.energy) energy.run(r.id, b.id, r.carrier, r.amount, r.unit, r.periodStart, r.periodEnd, r.scope, r.source, r.status);
    const note = db.prepare("INSERT INTO building_notes VALUES (?, ?, ?, ?, ?)");
    for (const r of a.notes) note.run(r.id, b.id, r.componentId || null, r.text, r.source);
    const property = db.prepare("INSERT INTO building_properties VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const r of a.properties) property.run(r.id, b.id, r.componentId || null, r.name, r.valueText, r.valueNumber, r.unit, r.source);
  }

  db.exec("CREATE TABLE IF NOT EXISTS mjop_intake (building_id TEXT PRIMARY KEY REFERENCES buildings(id) ON DELETE CASCADE, answer TEXT NOT NULL CHECK(answer IN ('yes','no','later'))) STRICT");

  // Create a blank workspace; migrate only the exact untouched legacy example.
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db.prepare("SELECT revision,is_example FROM buildings WHERE id = ?").get(buildingId);
    if (!existing) { db.prepare("DELETE FROM mjop_intake WHERE building_id=?").run(buildingId); writeRows(emptyAssessment()); db.prepare("DELETE FROM workflow_completion WHERE step='1.3'").run(); }
    else if (existing.revision === 0 && existing.is_example === 1 && JSON.stringify(read()) === JSON.stringify(newAssessment())) {
      const empty = emptyAssessment(); empty.building.revision = 1; writeRows(empty);
    }
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); db.close(); throw error; }

  function read(): Assessment {
    const b = db.prepare(`SELECT id, name, city, address, construction_year AS constructionYear, homes,
      floor_area_m2 AS floorAreaM2, heritage_status AS heritageStatus, assessment_date AS assessmentDate, summary, assessment_source AS assessmentSource,
      maintenance_plan AS maintenancePlan, maintenance_source AS maintenanceSource, energy_advice AS energyAdvice,
      energy_advice_source AS energyAdviceSource, revision, is_example AS isExample, updated_at AS updatedAt
      FROM buildings WHERE id = ?`).get(buildingId)!;
    const components = db.prepare("SELECT id, name, kind, location, area_m2 AS areaM2, condition, insulation, source, status, notes, category FROM components WHERE building_id = ? ORDER BY rowid").all(buildingId);
    const maintenance = db.prepare("SELECT id, COALESCE(component_id, '') AS componentId, action, year, cost, cycle_years AS cycleYears, source, category FROM maintenance WHERE building_id = ? ORDER BY rowid").all(buildingId);
    const energy = db.prepare("SELECT id, carrier, amount, unit, period_start AS periodStart, period_end AS periodEnd, scope, source, status FROM energy_records WHERE building_id = ? ORDER BY rowid").all(buildingId);
    const notes = db.prepare("SELECT id, COALESCE(component_id, '') AS componentId, text, source FROM building_notes WHERE building_id = ? ORDER BY rowid").all(buildingId);
    const properties = db.prepare("SELECT id, COALESCE(component_id, '') AS componentId, name, value_text AS valueText, value_number AS valueNumber, unit, source FROM building_properties WHERE building_id = ? ORDER BY rowid").all(buildingId);
    return {
      building: { ...b, isExample: Boolean(b.isExample) },
      components: components.map(({ category, ...r }) => ({ ...r, ...(category ? { group: category } : {}) })), maintenance: maintenance.map(({ category, ...r }) => ({ ...r, ...(category ? { group: category } : {}) })),
      energy: energy.map((r) => ({ ...r })), notes: notes.map((r) => ({ ...r })), properties: properties.map((r) => ({ ...r })),
    } as unknown as Assessment;
  }

  function save(a: Assessment): Assessment {
    db.exec("BEGIN IMMEDIATE");
    try {
      const current = db.prepare("SELECT revision FROM buildings WHERE id = ?").get(buildingId)!;
      if (current.revision !== a.building.revision) throw new RevisionConflict("This record changed in another tab. Reload the saved record before saving again.");
      if (completion()) throw new ValidationError("Open 1.3 and choose Reopen this step before editing the completed building assessment.");
      const next = { ...a, building: { ...a.building, revision: a.building.revision + 1, isExample: false, updatedAt: new Date().toISOString() } };
      writeRows(next);
      db.prepare("DELETE FROM workflow_completion WHERE step='1.3'").run();
      db.exec("COMMIT");
      return next;
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function mjopAvailability(): MjopAvailability | null {
    const answer = db.prepare("SELECT answer FROM mjop_intake WHERE building_id=?").get(buildingId)?.answer;
    if (answer) return answer as MjopAvailability;
    const plan = read().building.maintenancePlan;
    return plan === "MJOP" || plan === "DMJOP" ? "yes" : plan === "Not available" ? "no" : null;
  }
  function setMjopAvailability(answer: MjopAvailability) {
    if (completion()) throw new ValidationError("Open 1.3 and choose Reopen this step before changing its MJOP answer.");
    if (!["yes", "no", "later"].includes(answer)) throw new ValidationError("Choose an MJOP answer.");
    db.prepare("INSERT INTO mjop_intake VALUES (?,?) ON CONFLICT(building_id) DO UPDATE SET answer=excluded.answer").run(buildingId, answer);
    return answer;
  }
  function completion() {
    return Boolean(db.prepare("SELECT 1 FROM workflow_completion w JOIN buildings b ON b.revision = w.revision WHERE w.step = '1.3' AND b.id = ?").get(buildingId));
  }
  function setCompletion(revision: number, complete: boolean) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const current = read();
      if (current.building.revision !== revision) throw new RevisionConflict("Building data changed. Reload before completing 1.3.");
      if (complete && assessmentReadiness(current).some(check => !check.done)) throw new ValidationError("Complete and save the required building information first.");
      if (complete) db.prepare("INSERT INTO workflow_completion VALUES ('1.3',?) ON CONFLICT(step) DO UPDATE SET revision=excluded.revision").run(revision);
      else db.prepare("DELETE FROM workflow_completion WHERE step='1.3'").run();
      db.exec("COMMIT"); return complete;
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function resetDemo() {
    db.exec("BEGIN IMMEDIATE");
    try {
      const empty = emptyAssessment();
      // Old tabs must not be able to restore a pre-reset record with a stale save.
      empty.building.revision = read().building.revision + 1;
      empty.building.updatedAt = new Date().toISOString();
      const exists = (table: string) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
      for (const table of ["feasibility_component_links", "feasibility_scenarios", "feasibility_completion", "feasibility_suspended_completion", "chat_chunks", "chat_pdf_pages", "chat_pdf_documents", "chat_knowledge", "chat_images", "mjop_intake", "workflow_completion"]) {
        if (exists(table)) db.exec(`DELETE FROM ${table}`);
      }
      if (exists("feasibility_projects")) db.exec(`UPDATE feasibility_projects SET revision=revision+1,
        reviewed_revision=NULL, reviewed=0, review_notes='', baseline_scope='', baseline_kwh=NULL,
        selected_scenario_id='', decision_reason='', decision_questions='', updated_at=''`);
      writeRows(empty);
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  return { read, save, completion, setCompletion, mjopAvailability, setMjopAvailability, resetDemo, close: () => db.close() };
}
