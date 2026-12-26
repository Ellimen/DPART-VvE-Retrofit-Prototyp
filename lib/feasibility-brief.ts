import type { Assessment } from "./assessment-model.ts";
import { selectedScenarios, type FeasibilityData, type RenovationScenario } from "./feasibility-model.ts";
import { ownerDecisionText } from "./decision-text.ts";
import { energyLabelState } from "./energy-label.ts";
import { isObviousPlaceholder } from "./text-quality.ts";
import { visibleFieldNames } from "./visible-field-names.ts";

const number = (value: number | null) => value === null ? "Not estimated" : new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
function range(low: number | null, high: number | null, unit: string) {
  if (low === null && high === null) return "Not estimated";
  if (low === null) return "Low: Not estimated; high: " + number(high) + " " + unit;
  if (high === null) return "Low: " + number(low) + " " + unit + "; high: Not estimated";
  return low === high ? number(low) + " " + unit : number(low) + "–" + number(high) + " " + unit;
}
const cell = (text: string) => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
export type BriefBlock =
  | { kind: "title" | "section" | "scenario" | "text"; text: string; label?: string }
  | { kind: "status"; text: string; label: string }
  | { kind: "table"; rows: string[][] };

function readerText(text: string) {
  return visibleFieldNames(ownerDecisionText(text)).replace(/\bMJOP\b/g, "long-term maintenance plan").replace(/\bPV(?: panels)?\b/g, "solar panels");
}
const paragraph = (text: string, label?: string): BriefBlock => ({ kind: "text", text: readerText(text), label });
const section = (text: string): BriefBlock => ({ kind: "section", text });
function entered(value: string | undefined, missing: string, unfinished = missing) {
  return !value?.trim() ? missing : isObviousPlaceholder(value) ? unfinished : value.trim();
}
export const ownerTechnicalStatus: Record<RenovationScenario["technicalStatus"], string> = {
  "Not checked": "Not checked yet",
  "Needs specialist": "Expert check needed",
  "Feasible": "Assessed as technically possible",
  "Not feasible": "Assessed as not technically possible",
};

export function briefAddress(building: Assessment["building"]) {
  const address = building.address.trim(), city = building.city.trim();
  const words = (value: string) => " " + value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  return [address, city && !words(address).includes(words(city)) ? city : ""].filter(Boolean).join(", ") || "Not recorded";
}
function energyLabel(building: Assessment) {
  const state = energyLabelState(building);
  if (!state.display) return "Not recorded in the building information.";
  if (state.display === "Multiple labels recorded") return "Several different labels are recorded. Check which homes or parts of the building each label covers.";
  return state.display;
}

export function decisionBriefBlocks(building: Assessment, data: FeasibilityData): BriefBlock[] {
  const selected = selectedScenarios(data);
  const blocks: BriefBlock[] = [
    { kind: "title", text: "Renovation options — " + (building.building.name || "Our building") },
    section("What the owners are being asked to decide"),
    paragraph("This paper compares possible improvements to our building and explains which options are proposed for further investigation."),
    paragraph("We are at the first assessment stage: we have reviewed the building information and compared possible improvements. Costs and technical questions still need checking.", "Where we are now:"),
    paragraph("At the next owners meeting, the owners vote on which options to investigate further, ask for changes or more information, or decide not to continue.", "Next decision:"),
    paragraph("The figures below are early estimates. The exact work, construction start date and duration, funding and the cost for each owner have not yet been fixed."),
    paragraph("This paper does not record an owners’ vote. Choosing an option for further investigation does not approve building work."),
    section("Building"),
    paragraph(briefAddress(building.building), "Address:"),
    paragraph(energyLabel(building), "Recorded energy label:"),
    ...(data.reviewNotes.trim() ? [section("Notes about the building"), paragraph(entered(data.reviewNotes, "", "The building notes still need to be written."))] : []),
    section("Options to consider"),
    ...(!data.scenarios.length ? [paragraph("No renovation options have been described yet.")] : []),
    ...data.scenarios.flatMap((row): BriefBlock[] => [
      { kind: "scenario", text: entered(row.title, "Unnamed option", "Option name still to be added") },
      paragraph(entered(row.measures, "The proposed work has not been described.", "The proposed work still needs to be described."), "Work proposed:"),
      { kind: "status", label: "Technical status:", text: ownerTechnicalStatus[row.technicalStatus] },
      paragraph(entered(row.technicalFinding, "No technical assessment has been described.", "The technical assessment still needs to be written."), "What is known so far:"),
      { kind: "table", rows: [
        ["Item", "Estimate"],
        [row.costBasis === "Total investment" ? "Total estimated cost" : row.costBasis === "Additional investment" ? "Extra cost above planned maintenance" : "Estimated cost (what is included is unclear)", range(row.costLow, row.costHigh, "EUR")],
        [row.benefitType === "Energy generation" ? "Energy generated each year" : "Energy saved each year", range(row.savingsLow, row.savingsHigh, "kWh/year")],
      ] },
      paragraph(entered(row.specialistCheck, "No further checks have been recorded.", "The checks still need to be described."), "Checks still needed:"),
      paragraph(entered(row.estimateNote, "No estimate notes have been recorded.", "The estimate notes still need to be written."), "Assumptions and missing cost or energy information:"),
      ...(row.additionalBenefits?.trim() ? [paragraph(entered(row.additionalBenefits, "", "Other benefits still need to be described."), "Other benefits:")] : []),
      ...(row.decisionRemarks?.trim() ? [paragraph(entered(row.decisionRemarks, "", "The other points still need to be written."), "Other points to consider:")] : []),
    ]),
    section("Options proposed for further investigation"),
    ...(selected.length ? selected.map(row => paragraph(entered(row.title, "Unnamed option", "Option name still to be added"))) : [paragraph("No options have been proposed for further investigation yet.")]),
    ...(selected.length > 1 ? [paragraph("These options are proposed for further investigation. Their budgets remain separate and have not been added together.")] : []),
    paragraph(entered(data.decisionReason, "A reason for the proposed choice has not been provided.", "A clear reason for the proposed choice still needs to be written."), "Why these options are proposed:"),
    section("Questions for the owners meeting"),
    paragraph(entered(data.decisionQuestions, "No questions included.", "The questions for the meeting still need to be prepared.")),
  ];
  const text = JSON.stringify(blocks), units: string[] = [];
  if (/kWh/.test(text)) units.push("kWh/year means the amount of energy saved or generated in one year.");
  if (/\bk?Wp\b/.test(text)) units.push("Wp and kWp describe the rated power of solar panels; kWh describes the electricity they produce over time.");
  if (units.length) blocks.push(section("Energy units explained"), paragraph(units.join(" ")));
  return blocks;
}

export function decisionBriefText(building: Assessment, data: FeasibilityData) {
  return decisionBriefBlocks(building, data).map(block => {
    if (block.kind === "table") {
      const rows = block.rows.map(row => "| " + row.map(cell).join(" | ") + " |");
      rows.splice(1, 0, "| --- | --- |");
      return rows.join("\n");
    }
    if (block.kind === "status") return "**" + block.label + " " + block.text + "**";
    const prefix = { title: "# ", section: "## ", scenario: "### ", text: "" }[block.kind];
    return prefix + (block.label ? "**" + block.label + "** " : "") + block.text;
  }).join("\n\n");
}
