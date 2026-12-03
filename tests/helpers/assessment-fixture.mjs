import { openAssessmentDatabase as openDatabase } from "../../lib/assessment-db.ts";
import { newAssessment } from "../../lib/assessment-model.ts";
export { RevisionConflict } from "../../lib/assessment-db.ts";
// Existing-data tests opt into fixtures explicitly. The application starts empty.
export function openAssessmentDatabase(path) {
  const db = openDatabase(path);
  const current = db.read();
  if (current.building.revision === 0 && !current.building.name && !current.components.length) db.save(newAssessment());
  return db;
}
