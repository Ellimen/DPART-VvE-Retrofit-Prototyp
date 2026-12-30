import { feasibilityDataSchema, type FeasibilityData } from "./feasibility-model.ts";
export type FeasibilityFieldError = { scenarioId?: string; field: string; label: string; message: string };
const labels: Record<string,string> = { costLow:"Investment — low (EUR)", costHigh:"Investment — high (EUR)", savingsLow:"Annual energy benefit — low (kWh/year)", savingsHigh:"Annual energy benefit — high (kWh/year)", selectedScenarioId:"Scenarios to develop further", selectedScenarioIds:"Scenarios to develop further", decisionReason:"Reason for the proposed choice" };
export function feasibilityFieldErrors(data: unknown): FeasibilityFieldError[] {
  const result = feasibilityDataSchema.safeParse(data);
  if (result.success) return [];
  const rows = (data as FeasibilityData | undefined)?.scenarios ?? [];
  return result.error.issues.map(issue => {
    const row = issue.path[0] === "scenarios" && typeof issue.path[1] === "number" ? rows[issue.path[1]] : undefined;
    const field = String(issue.path.at(-1)), label = labels[field] ?? field;
    const message = field === "costHigh" && row && row.costLow !== null && row.costHigh !== null && row.costLow > row.costHigh ? "The high investment must be at least the low investment." : field === "savingsHigh" && row && row.savingsLow !== null && row.savingsHigh !== null && row.savingsLow > row.savingsHigh ? "The high annual energy benefit must be at least the low annual energy benefit." : issue.message;
    return { scenarioId: row?.id, field, label: (row?.title ? row.title + " · " : "") + label, message };
  });
}
