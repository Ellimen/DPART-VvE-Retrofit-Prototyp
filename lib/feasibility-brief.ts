import type { Assessment } from "./assessment-model.ts";
import type { FeasibilityData } from "./feasibility-model.ts";
const range = (low: number | null, high: number | null, unit: string) => low === null || high === null ? "Not estimated" : `${low}–${high} ${unit}`;
export function decisionBriefText(building: Assessment, data: FeasibilityData) {
  const selected = data.scenarios.find(row => row.id === data.selectedScenarioId);
  return [
    `# Scenario decision brief — ${building.building.name || "Building name not recorded"}`,
    `Building: ${[building.building.address, building.building.city].filter(Boolean).join(", ") || "Location not recorded"}`,
    "Draft for D2: choose a scenario to work out further. No vote or approval of renovation work is recorded by this document.",
    "## Building review", data.reviewNotes || "No additional review notes.",
    `Energy scope: ${data.baselineScope || "Not recorded"}${data.baselineKwh === null ? "" : ` · Annual baseline: ${data.baselineKwh} kWh`}`,
    ...data.scenarios.flatMap(row => [
      `## ${row.title || "Unnamed scenario"}`, row.measures || "Scope not recorded.",
      `Technical status: ${row.technicalStatus}. ${row.technicalFinding}`,
      `${row.costBasis ?? "Additional investment"}: ${range(row.costLow, row.costHigh, "EUR")}. ${row.benefitType}: ${range(row.savingsLow, row.savingsHigh, "kWh/year")}.`,
      `Open checks: ${row.specialistCheck || "None recorded"}. Estimate assumptions: ${row.estimateNote || "None recorded"}.`,
      ...(row.source ? [`Source: ${row.source}`] : []),
    ]),
    "## Proposed choice", selected?.title || "No preferred scenario selected.", data.decisionReason || "Reason not recorded.",
    "## Questions for the owners meeting", data.decisionQuestions || "None recorded.",
  ].join("\n\n");
}
