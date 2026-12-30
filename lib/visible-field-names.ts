export const visibleFieldLabels: Record<string, string> = {
  additionalBenefits: "Additional benefits", decisionRemarks: "Additional remarks", decisionReason: "Reason for the proposed choice", decisionQuestions: "Questions for the owners meeting",
  selectedScenarioId: "Scenario to develop further", selectedScenarioIds: "Scenarios to develop further", technicalFinding: "Technical finding", specialistCheck: "Specialist check", technicalStatus: "Technical status",
  estimateNote: "Assumptions or why an estimate is unknown", costLow: "Investment — low (EUR)", costHigh: "Investment — high (EUR)", savingsLow: "Annual energy benefit — low (kWh/year)", savingsHigh: "Annual energy benefit — high (kWh/year)",
  costBasis: "Investment basis", benefitType: "Energy benefit type", componentIds: "Building components in scope", reviewNotes: "Review notes", floorAreaM2: "Usable floor area", areaM2: "Area", constructionYear: "Construction year",
  heritageStatus: "Historic / protected building", assessmentDate: "Assessment date", periodStart: "Period start", periodEnd: "Period end", maintenancePlan: "Multi-year maintenance plan (MJOP)", energyAdvice: "Energy advice",
  cycleYears: "Repeat cycle (years)", valueText: "Value", valueNumber: "Value", componentId: "Applies to", estimateProvenance: "Sources for the estimates", maintenanceSource: "Maintenance source", assessmentSource: "Assessment source", energyAdviceSource: "Energy advice source",
};
const names = new RegExp("\\b(?:" + Object.keys(visibleFieldLabels).join("|") + ")\\b", "g");
export const visibleFieldNames = (text: string) => text.replace(names, key => visibleFieldLabels[key]);
