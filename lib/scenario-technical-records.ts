import type { Component } from "./assessment-model.ts";
import { buildingGroups, componentGroup } from "./assessment-groups.ts";
import type { RenovationScenario } from "./feasibility-model.ts";

export function groupedTechnicalRecords(componentIds: string[], components: Component[]) {
  const ids = [...new Set(componentIds)];
  const selected = ids.flatMap(id => {
    const component = components.find(row => row.id === id);
    return component ? [component] : [];
  });
  return {
    count: selected.length,
    missing: ids.filter(id => !components.some(row => row.id === id)),
    groups: buildingGroups.map(group => ({ ...group, components: selected.filter(row => componentGroup(row) === group.id) })).filter(group => group.components.length),
  };
}
export function technicalRecordsQuestion(scenario: Pick<RenovationScenario, "title" | "measures">, component?: Component) {
  const request = component
    ? "What do these component technical records mean? Explain them in plain language, including any technical terms, units or abbreviations. Distinguish recorded facts from assumptions and open questions. If wording is ambiguous, say what needs clarification. Do not infer missing specifications or assign a new technical conclusion."
    : "What are component technical records in this step? Explain the difference between saved insulation or installation details, recorded notes and the scenario's technical finding. How can they help with the technical checks, and what does missing information mean? Keep the explanation short and understandable.";
  return request + "\n\nI am in step 2.1.3 Check technical feasibility. These records are saved information, not a completed feasibility assessment.\n" + JSON.stringify({
    scenario: { title: scenario.title, measures: scenario.measures.slice(0, 2000) },
    ...(component ? { component: { name: component.name, location: component.location, insulationOrInstallation: component.insulation, recordedNotes: component.notes, evidenceStatus: component.status } } : {}),
  });
}

export function technicalStatusQuestion(scenario: Pick<RenovationScenario, "title" | "measures" | "technicalStatus">) {
  return "What do the Technical status choices in step 2.1.3 mean: Not checked, Feasible, Needs specialist and Not feasible? Explain how to choose a status using recorded findings or an advisor's conclusion, and what to do when information is missing. This is a question, not a request to change the status. Keep it short and understandable.\n\n" + JSON.stringify({ scenario: scenario.title, measures: scenario.measures.slice(0, 2000), currentStatus: scenario.technicalStatus });
}
