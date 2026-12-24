import type { Assessment } from "./assessment-model.ts";
import { selectedScenarios, type FeasibilityData } from "./feasibility-model.ts";
import { ownerDecisionText } from "./decision-text.ts";
const number = (value: number | null) => value === null ? "Not estimated" : new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
function range(low: number | null, high: number | null, unit: string) {
  if (low === null && high === null) return "Not estimated";
  if (low === null) return `Low: Not estimated; high: ${number(high)} ${unit}`;
  if (high === null) return `Low: ${number(low)} ${unit}; high: Not estimated`;
  return low === high ? `${number(low)} ${unit}` : `${number(low)}–${number(high)} ${unit}`;
}
const cell = (text: string) => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
export type BriefBlock =
  | { kind: "title" | "section" | "scenario" | "text"; text: string; label?: string }
  | { kind: "table"; rows: string[][] };

const paragraph = (text: string, label?: string): BriefBlock => ({ kind: "text", text: ownerDecisionText(text), label });
const section = (text: string): BriefBlock => ({ kind: "section", text });

export function decisionBriefBlocks(building: Assessment, data: FeasibilityData): BriefBlock[] {
  const selected = selectedScenarios(data);
  return [
    { kind: "title", text: `Scenario decision brief — ${building.building.name || "Building name not recorded"}` },
    section("Purpose and current stage"),
    paragraph("Help the owners understand the renovation scenarios and decide which option or options should be developed further.", "Purpose:"),
    paragraph("Phase 2 - In-depth, step 2.1.5 Prepare the scenario decision. This is the end of the preliminary feasibility study (2.1), before the owners vote on which renovation scenario to develop further.", "Current stage:"),
    paragraph("At the next owners meeting, the owners vote on one or more scenarios for further development. They can choose proposed scenarios, ask for changes or more information, or decide not to proceed with any scenario.", "Next step:"),
    paragraph("This is a scenario draft, not a final renovation plan. The construction start date and duration, detailed specifications, exact project costs, funding and the cost for each owner have not been fixed at this stage. These are worked out in later planning steps if the project continues. The investment figures below are preliminary estimates."),
    paragraph("No vote or approval of renovation work is recorded by this brief. Choosing a scenario for further study does not by itself approve construction."),
    section("Building"),
    paragraph(`Location: ${[building.building.address, building.building.city].filter(Boolean).join(", ") || "Location not recorded"}`),
    paragraph(`Historic / protected building: ${building.building.heritageStatus ?? "Unknown"}.`),
    section("Building review"), paragraph(data.reviewNotes || "No additional review notes."),
    section("Scenario outlines"),
    ...(!data.scenarios.length ? [paragraph("No scenarios recorded yet.")] : []),
    ...data.scenarios.flatMap((row): BriefBlock[] => [
      { kind: "scenario", text: row.title || "Unnamed scenario" }, paragraph(row.measures || "Scope not recorded."),
      paragraph(`${row.technicalStatus}. ${row.technicalFinding || "No technical finding recorded."}`, "Technical screening:"),
      { kind: "table", rows: [
        ["Item", "Estimate"],
        [row.costBasis === "Not specified" ? "Investment (basis not specified)" : row.costBasis ?? "Additional investment", range(row.costLow, row.costHigh, "EUR")],
        ["Annual " + row.benefitType.toLowerCase(), range(row.savingsLow, row.savingsHigh, "kWh/year")],
      ] },
      paragraph(`${row.specialistCheck || "None recorded"}.`, "Open technical checks:"),
      paragraph(`${row.estimateNote || "None recorded"}.`, "Estimate assumptions and unknowns:"),
      ...(row.additionalBenefits?.trim() ? [paragraph(row.additionalBenefits.trim(), "Additional benefits:")] : []),
      ...(row.decisionRemarks?.trim() ? [paragraph(row.decisionRemarks.trim(), "Additional remarks:")] : []),
    ]),
    section("Proposed choice"), ...(selected.length ? selected.map(row => paragraph(row.title || "Unnamed scenario")) : [paragraph("No scenarios selected for further development.")]), ...(selected.length > 1 ? [paragraph("These options are proposed for further development. Their budgets remain separate and have not been added together.")] : []), paragraph(data.decisionReason || "Reason not recorded."),
    section("Questions for the owners meeting"), paragraph(data.decisionQuestions || "None recorded."),
  ];
}

export function decisionBriefText(building: Assessment, data: FeasibilityData) {
  return decisionBriefBlocks(building, data).map(block => {
    if (block.kind === "table") {
      const rows = block.rows.map(row => "| " + row.map(cell).join(" | ") + " |");
      rows.splice(1, 0, "| --- | --- |");
      return rows.join("\n");
    }
    const prefix = { title: "# ", section: "## ", scenario: "### ", text: "" }[block.kind];
    return prefix + (block.label ? "**" + block.label + "** " : "") + block.text;
  }).join("\n\n");
}
