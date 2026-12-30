import type { RenovationScenario } from "./feasibility-model.ts";

export const estimateNoticePrefix = "vve-estimate-origin-ack-v1:";
export const matchingEstimateSources = (scenario: RenovationScenario) => (scenario.estimateProvenance ?? []).filter(entry =>
  scenario[entry.field] === entry.value && (!entry.costBasis || entry.costBasis === scenario.costBasis) && (!entry.benefitType || entry.benefitType === scenario.benefitType));

export function estimateNoticeSignature(scenario: RenovationScenario) {
  return JSON.stringify(matchingEstimateSources(scenario));
}

export function estimateAcceptanceText(scenario: RenovationScenario) {
  const entries = matchingEstimateSources(scenario), steps = [...new Set(entries.flatMap(row => row.acceptedInStep ? [row.acceptedInStep] : []))];
  if (steps.length && steps.every(step => ["2.1.1", "2.1.2", "2.1.3"].includes(step))) return "in an earlier step (" + steps.join(", ") + ")";
  if (steps.length === 1 && steps[0] === "2.1.4") return "in this cost-comparison step";
  return "earlier in Mr VvE";
}
