import type { Assessment, BuildingNote } from "./assessment-model.ts";

const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, " ").replace(/[.。]$/, "");
/** Keep imported evidence in storage, but show repeated building facts with Building. */
export function splitAssessmentNotes(a: Assessment) {
  const b = a.building;
  const repeated = new Set<string>();
  const fields: [string[], string | number | null][] = [
    [["Name", "Building name", "Gebouw", "Naam"], b.name],
    [["City", "Plaats", "Stad", "Ort"], b.city],
    [["Address", "Adres", "Adresse"], b.address],
    [["Construction year", "Bouwjaar", "Baujahr"], b.constructionYear],
    [["Number of homes", "Aantal woningen", "Wohnungen"], b.homes],
    [["Historic / protected building", "Heritage status"], b.heritageStatus ?? "Unknown"],
  ];
  for (const [labels, value] of fields) {
    if (value === null || value === "") continue;
    for (const label of labels) repeated.add(normalize(label + ": " + value));
  }
  const buildingEvidence: BuildingNote[] = [], notes: BuildingNote[] = [];
  for (const note of a.notes) {
    const importedFact = /^mjop-[a-f0-9]{16}-fact-\d+(?:-source-\d+)?(?:-\d+)?$/i.test(note.id);
    (note.componentId === "" && (importedFact || repeated.has(normalize(note.text))) ? buildingEvidence : notes).push(note);
  }
  return { notes, buildingEvidence };
}
