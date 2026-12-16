import type { Assessment } from "./assessment-model.ts";
import type { FeasibilityData } from "./feasibility-model.ts";
const number = (value: number | null) => value === null ? "Not estimated" : new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
const range = (low: number | null, high: number | null, unit: string) => low === null || high === null ? "Not estimated" : `${number(low)}–${number(high)} ${unit}`;
const cell = (text: string) => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
export function decisionBriefText(building: Assessment, data: FeasibilityData) {
  const selected = data.scenarios.find(row => row.id === data.selectedScenarioId);
  const investmentTable = [
    "| Scenario | Investment basis | Low estimate (EUR) | High estimate (EUR) |",
    "| --- | --- | ---: | ---: |",
    ...data.scenarios.map(row => `| ${cell(row.title || "Unnamed scenario")} | ${cell(row.costBasis ?? "Additional investment")} | ${number(row.costLow)} | ${number(row.costHigh)} |`),
  ].join("\n");
  return [
    `# Scenario decision brief — ${building.building.name || "Building name not recorded"}`,
    "## Purpose and current stage",
    "**Purpose:** Help the owners understand the renovation scenarios and decide whether an option should be developed further.",
    "**Current stage:** Phase 2 - In-depth, step 2.1.5 Prepare the scenario decision. This is the end of the preliminary feasibility study (2.1), before the D2 owners' vote.",
    "**Next step:** At D2, the owners vote on a scenario for further development. They can choose a proposed scenario, ask for changes or more information, or decide not to proceed with any scenario.",
    "This is a scenario draft, not a final renovation plan. The construction start date and duration, detailed specifications, exact project costs, funding and the cost for each owner have not been fixed at this stage. These are worked out in later planning steps if the project continues. The investment figures below are preliminary estimates.",
    "No vote or approval of renovation work is recorded by this brief. Choosing a scenario for further study does not by itself approve construction.",
    "## Building",
    `Location: ${[building.building.address, building.building.city].filter(Boolean).join(", ") || "Location not recorded"}`,
    `Historic / protected building: ${building.building.heritageStatus ?? "Unknown"}.`,
    "## Building review", data.reviewNotes || "No additional review notes.",
    "## Indicative investment by scenario",
    "The investment basis shows whether an estimate covers total investment or only additional cost above planned maintenance. Estimates with different bases cannot be compared directly. A total project budget cannot be inferred from an additional-investment estimate.",
    data.scenarios.length ? investmentTable : "No scenarios recorded yet.",
    "## Scenario outlines",
    ...data.scenarios.flatMap(row => [
      `### ${row.title || "Unnamed scenario"}`, row.measures || "Scope not recorded.",
      `**Technical screening:** ${row.technicalStatus}. ${row.technicalFinding || "No technical finding recorded."}`,
      `**Annual ${row.benefitType.toLowerCase()}:** ${range(row.savingsLow, row.savingsHigh, "kWh/year")}.`,
      `**Open technical checks:** ${row.specialistCheck || "None recorded"}.`,
      `**Estimate assumptions and unknowns:** ${row.estimateNote || "None recorded"}.`,
      ...(row.additionalBenefits?.trim() ? ["**Additional benefits:**", row.additionalBenefits.trim()] : []),
      ...(row.decisionRemarks?.trim() ? ["**Additional remarks:**", row.decisionRemarks.trim()] : []),
    ]),
    "## Proposed choice", selected?.title || "No preferred scenario selected.", data.decisionReason || "Reason not recorded.",
    "## Questions for the owners meeting", data.decisionQuestions || "None recorded.",
  ].join("\n\n");
}
