import { projectDatabasePath } from "./project-db.ts";
import { DatabaseSync } from "node:sqlite";
import { openAssessmentDatabase, RevisionConflict } from "./assessment-db.ts";
import { buildingId, ValidationError } from "./assessment-model.ts";
import { feasibilitySteps, type StepId } from "../app/prototype.ts";
import { emptyFeasibility, feasibilityDataSchema, feasibilityMissing, firstChangedStep, type FeasibilityData, type FeasibilityRecord, type RenovationScenario } from "./feasibility-model.ts";

export function openFeasibilityDatabase(path = projectDatabasePath()) {
  const assessment = openAssessmentDatabase(path);
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS feasibility_projects (
      building_id TEXT PRIMARY KEY REFERENCES buildings(id), revision INTEGER NOT NULL, reviewed_revision INTEGER,
      reviewed INTEGER NOT NULL, review_notes TEXT NOT NULL, baseline_scope TEXT NOT NULL, baseline_kwh REAL,
      selected_scenario_id TEXT NOT NULL, decision_reason TEXT NOT NULL, decision_questions TEXT NOT NULL, updated_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS feasibility_scenarios (
      building_id TEXT NOT NULL REFERENCES buildings(id), id TEXT NOT NULL, position INTEGER NOT NULL,
      title TEXT NOT NULL, measures TEXT NOT NULL, technical_status TEXT NOT NULL, technical_finding TEXT NOT NULL,
      specialist_check TEXT NOT NULL, cost_low REAL, cost_high REAL, savings_low REAL, savings_high REAL,
      estimate_note TEXT NOT NULL, source TEXT NOT NULL, benefit_type TEXT NOT NULL DEFAULT 'Energy savings', cost_basis TEXT NOT NULL DEFAULT 'Additional investment', PRIMARY KEY(building_id,id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS feasibility_component_links (
      building_id TEXT NOT NULL, scenario_id TEXT NOT NULL, component_id TEXT NOT NULL,
      PRIMARY KEY(building_id,scenario_id,component_id), FOREIGN KEY(building_id,scenario_id) REFERENCES feasibility_scenarios(building_id,id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS feasibility_completion (building_id TEXT NOT NULL REFERENCES buildings(id), step TEXT NOT NULL, PRIMARY KEY(building_id,step)) STRICT;
    CREATE TABLE IF NOT EXISTS feasibility_suspended_completion (building_id TEXT NOT NULL REFERENCES buildings(id), step TEXT NOT NULL, building_revision INTEGER NOT NULL, PRIMARY KEY(building_id,step)) STRICT;`);
  db.prepare("INSERT OR IGNORE INTO feasibility_projects (building_id,revision,reviewed_revision,reviewed,review_notes,baseline_scope,baseline_kwh,selected_scenario_id,decision_reason,decision_questions,updated_at) VALUES (?,0,NULL,0,'','',NULL,'','','','')").run(buildingId);
  if (!db.prepare("PRAGMA table_info(feasibility_projects)").all().some(column => column.name === "selected_scenario_ids")) db.exec("ALTER TABLE feasibility_projects ADD COLUMN selected_scenario_ids TEXT");
  if (!db.prepare("PRAGMA table_info(feasibility_scenarios)").all().some(column => column.name === "estimate_provenance")) db.exec("ALTER TABLE feasibility_scenarios ADD COLUMN estimate_provenance TEXT NOT NULL DEFAULT '[]'");
  if (!db.prepare("PRAGMA table_info(feasibility_scenarios)").all().some(column => column.name === "benefit_type")) db.exec("ALTER TABLE feasibility_scenarios ADD COLUMN benefit_type TEXT NOT NULL DEFAULT 'Energy savings'");
  if (!db.prepare("PRAGMA table_info(feasibility_scenarios)").all().some(column => column.name === "cost_basis")) db.exec("ALTER TABLE feasibility_scenarios ADD COLUMN cost_basis TEXT NOT NULL DEFAULT 'Additional investment'");
  for (const column of ["additional_benefits", "decision_remarks"]) {
    if (!db.prepare("PRAGMA table_info(feasibility_scenarios)").all().some(existing => existing.name === column)) db.exec(`ALTER TABLE feasibility_scenarios ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
  }
  if (!db.prepare("PRAGMA table_info(feasibility_scenarios)").all().some(column => column.name === "technical_provenance")) db.exec("ALTER TABLE feasibility_scenarios ADD COLUMN technical_provenance TEXT NOT NULL DEFAULT '[]'");
  function progress(buildingRevision: number) {
    const row = db.prepare("SELECT * FROM feasibility_projects WHERE building_id=?").get(buildingId)!;
    const stale = row.reviewed_revision !== null && row.reviewed_revision !== buildingRevision;
    const assessmentComplete = assessment.completion();
    const saved = new Set(db.prepare("SELECT step FROM feasibility_completion WHERE building_id=?").all(buildingId).map(item => item.step));
    const completed = stale || !assessmentComplete ? [] : feasibilitySteps.filter(step => saved.has(step.id)).map(step => step.id);
    return { row, stale, assessmentComplete, completed };
  }
  function overview() {
    const record = assessment.read();
    const { assessmentComplete, completed } = progress(record.building.revision);
    return { record, assessmentComplete, completed };
  }
  function read(): FeasibilityRecord {
    const buildingRevision = assessment.read().building.revision;
    const { row, stale, completed } = progress(buildingRevision);
    const scenarios = db.prepare(`SELECT id,title,measures,technical_status AS technicalStatus,technical_finding AS technicalFinding,
      specialist_check AS specialistCheck,cost_low AS costLow,cost_high AS costHigh,savings_low AS savingsLow,savings_high AS savingsHigh,
      estimate_note AS estimateNote,source,benefit_type AS benefitType,cost_basis AS costBasis,additional_benefits AS additionalBenefits,decision_remarks AS decisionRemarks,estimate_provenance AS estimateProvenance,technical_provenance AS technicalProvenance FROM feasibility_scenarios WHERE building_id=? ORDER BY position`).all(buildingId).map(scenario => ({ ...scenario,
      estimateProvenance: JSON.parse(String(scenario.estimateProvenance)),
      technicalProvenance: JSON.parse(String(scenario.technicalProvenance)),
      componentIds: db.prepare("SELECT component_id FROM feasibility_component_links WHERE building_id=? AND scenario_id=? ORDER BY rowid").all(buildingId, scenario.id).map(link => link.component_id),
    })) as unknown as RenovationScenario[];
    return { revision: Number(row.revision), buildingRevision, reviewedRevision: row.reviewed_revision === null ? null : Number(row.reviewed_revision), updatedAt: String(row.updated_at),
      completed,
      data: { ...emptyFeasibility(), reviewed: !stale && Boolean(row.reviewed), reviewNotes: String(row.review_notes), scenarios,
        baselineScope: String(row.baseline_scope), baselineKwh: row.baseline_kwh === null ? null : Number(row.baseline_kwh),
        selectedScenarioId: String(row.selected_scenario_id), ...(row.selected_scenario_ids === null ? {} : { selectedScenarioIds: JSON.parse(String(row.selected_scenario_ids)) }), decisionReason: String(row.decision_reason), decisionQuestions: String(row.decision_questions) } };
  }
  function save(revision: number, buildingRevision: number, input: unknown): FeasibilityRecord {
    const data = feasibilityDataSchema.parse(input);
    db.exec("BEGIN IMMEDIATE");
    try {
      const current = read();
      if (current.revision !== revision) throw new RevisionConflict("Feasibility data changed in another tab. Reload before saving.");
      if (current.buildingRevision !== buildingRevision) throw new RevisionConflict("The building record changed. Reload and review the current 1.3 information before saving.");
      const building = assessment.read();
      if (data.scenarios.some(scenario => scenario.componentIds.some(id => !building.components.some(component => component.id === id)))) throw new ValidationError("Review removed building-component links in 2.1.2.");
      const changed = firstChangedStep(current.data, data);
      const changedStep = feasibilitySteps[changed]?.id;
      if (changedStep && current.completed.includes(changedStep)) throw new ValidationError(`Open ${changedStep} and choose Reopen this step before editing this completed step.`);
      // A new building review renews the prerequisites. Preserve only actual past completions.
      if (data.reviewed && current.reviewedRevision !== buildingRevision) {
        const previous = db.prepare("SELECT step FROM feasibility_completion WHERE building_id=?").all(buildingId);
        for (const row of previous) if (row.step !== "2.1.1") db.prepare("INSERT OR REPLACE INTO feasibility_suspended_completion VALUES (?,?,?)").run(buildingId, row.step, buildingRevision);
        db.prepare("UPDATE feasibility_suspended_completion SET building_revision=? WHERE building_id=?").run(buildingRevision, buildingId);
      }
      const keep = current.completed.filter(step => feasibilitySteps.findIndex(item => item.id === step) < changed);
      db.prepare(`UPDATE feasibility_projects SET revision=revision+1,reviewed_revision=?,reviewed=?,review_notes=?,baseline_scope=?,baseline_kwh=?,
        selected_scenario_id=?,selected_scenario_ids=?,decision_reason=?,decision_questions=?,updated_at=? WHERE building_id=?`).run(
        data.reviewed ? buildingRevision : null, Number(data.reviewed), data.reviewNotes, data.baselineScope, data.baselineKwh,
        data.selectedScenarioId, data.selectedScenarioIds === undefined ? null : JSON.stringify(data.selectedScenarioIds), data.decisionReason, data.decisionQuestions, new Date().toISOString(), buildingId);
      db.prepare("DELETE FROM feasibility_scenarios WHERE building_id=?").run(buildingId);
      const insert = db.prepare("INSERT INTO feasibility_scenarios (building_id,id,position,title,measures,technical_status,technical_finding,specialist_check,cost_low,cost_high,savings_low,savings_high,estimate_note,source,benefit_type,cost_basis,additional_benefits,decision_remarks,estimate_provenance,technical_provenance) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      data.scenarios.forEach((row, index) => {
        insert.run(buildingId, row.id, index, row.title, row.measures, row.technicalStatus, row.technicalFinding, row.specialistCheck, row.costLow, row.costHigh, row.savingsLow, row.savingsHigh, row.estimateNote, row.source, row.benefitType, row.costBasis, row.additionalBenefits, row.decisionRemarks, JSON.stringify(row.estimateProvenance), JSON.stringify(row.technicalProvenance));
        for (const componentId of row.componentIds) db.prepare("INSERT INTO feasibility_component_links VALUES (?,?,?)").run(buildingId, row.id, componentId);
      });
      db.prepare("DELETE FROM feasibility_completion WHERE building_id=?").run(buildingId);
      for (const step of keep) db.prepare("INSERT INTO feasibility_completion VALUES (?,?)").run(buildingId, step);
      db.exec("COMMIT"); return read();
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function complete(revision: number, step: StepId, done: boolean): FeasibilityRecord {
    db.exec("BEGIN IMMEDIATE");
    try {
      const current = read(), index = feasibilitySteps.findIndex(item => item.id === step);
      if (current.revision !== revision) throw new RevisionConflict("Feasibility data changed. Reload before completing this step.");
      if (index < 0) throw new ValidationError("Choose a feasibility step.");
      if (done) {
        if (!assessment.completion()) throw new ValidationError("Complete and save 1.3 first.");
        if (feasibilitySteps.slice(0, index).some(item => !current.completed.includes(item.id))) throw new ValidationError("Complete the earlier feasibility steps first.");
        const missing = feasibilityMissing(current.data, step, assessment.read());
        if (missing.length) throw new ValidationError(missing[0]);
        db.prepare("INSERT OR IGNORE INTO feasibility_completion VALUES (?,?)").run(buildingId, step);
        db.prepare("DELETE FROM feasibility_suspended_completion WHERE building_id=? AND step=?").run(buildingId, step);
        const suspended = new Set(db.prepare("SELECT step FROM feasibility_suspended_completion WHERE building_id=? AND building_revision=?").all(buildingId, current.buildingRevision).map(row => row.step));
        for (const next of feasibilitySteps.slice(index + 1)) {
          if (!suspended.has(next.id) || feasibilityMissing(current.data, next.id, assessment.read()).length) break;
          db.prepare("INSERT OR IGNORE INTO feasibility_completion VALUES (?,?)").run(buildingId, next.id);
          db.prepare("DELETE FROM feasibility_suspended_completion WHERE building_id=? AND step=?").run(buildingId, next.id);
        }
      } else for (const item of feasibilitySteps.slice(index)) {
        if (current.completed.includes(item.id)) db.prepare("INSERT OR REPLACE INTO feasibility_suspended_completion VALUES (?,?,?)").run(buildingId, item.id, current.buildingRevision);
        db.prepare("DELETE FROM feasibility_completion WHERE building_id=? AND step=?").run(buildingId, item.id);
      }
      db.prepare("UPDATE feasibility_projects SET revision=revision+1,updated_at=? WHERE building_id=?").run(new Date().toISOString(), buildingId);
      db.exec("COMMIT"); return read();
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  return { read, overview, save, complete, close() { db.close(); assessment.close(); } };
}
