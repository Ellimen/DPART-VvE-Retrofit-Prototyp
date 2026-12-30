import type { RenovationScenario } from "./feasibility-model.ts";
export const technicalFields = ["technicalStatus", "technicalFinding", "specialistCheck"] as const;
export const technicalNoticePrefix = "vve-technical-origin-ack-v1:";
export function scopeTechnicalChecks(text: string) {
  return (text.match(/[^.!?\n]+(?:[.!?](?=\s|$)|$)/g) ?? []).map(line => line.trim()).filter(line =>
    /\b(?:must|should|needs?|required|before|verify|check|assess|inspect)\b/i.test(line)
    && /\b(?:check|verify|assess|inspect|confirm)\w*\b/i.test(line)
    && /\b(?:roof|load|structur\w*|shad\w*|connection|fire|heating|ventilat\w*|window\w*|insulat\w*|noise|electric\w*|engineer|installer)\b/i.test(line)
    && !/\b(?:no|not|never)\s+(?:specialist\s+)?(?:check|assessment|inspection)\s+(?:is\s+)?required/i.test(line)).join("\n");
}
export function technicalScopePatch(row: RenovationScenario): Partial<RenovationScenario> {
  const checks = scopeTechnicalChecks(row.measures);
  if (!checks) return {};
  const patch: Partial<RenovationScenario> = {};
  if (!row.technicalFinding.trim()) patch.technicalFinding = ("Preliminary screening: the scenario scope records checks that are still needed before implementation.\n" + checks).slice(0, 4000);
  if (!row.specialistCheck.trim()) patch.specialistCheck = checks;
  if (row.technicalStatus === "Not checked" && /\b(?:engineer|installer|specialist|structural)\b/i.test(checks) && (patch.technicalFinding || patch.specialistCheck)) patch.technicalStatus = "Needs specialist";
  const entries = technicalFields.flatMap(field => typeof patch[field] === "string" ? [{ field, value: patch[field] as string, source: "Measures and scope", quote: checks.slice(0, 900), origin: "scenario" as const }] : []);
  if (entries.length) patch.technicalProvenance = [...(row.technicalProvenance ?? []).filter(entry => !entries.some(next => next.field === entry.field)), ...entries];
  return patch;
}
export const matchingTechnicalSources = (row: RenovationScenario) => (row.technicalProvenance ?? []).filter(entry => row[entry.field] === entry.value);

export const earlierTechnicalSources = (row: RenovationScenario) => matchingTechnicalSources(row).filter(entry => entry.origin === "scenario" || entry.acceptedInStep === "2.1.1" || entry.acceptedInStep === "2.1.2");
