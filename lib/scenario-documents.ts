export const scenarioStartTodo = "Do you already have a document describing your renovation scenarios? Upload it to Mr VvE to draft the scenarios for review, or create a scenario yourself.";

type ScenarioDocumentHelp = { title: string; instruction: string; button: string; reopen: string; prompt: string };
const help: Record<string, ScenarioDocumentHelp> = {
  "feasibility-2": {
    title: "Already have a document describing your scenarios?",
    instruction: "Ask it to draft the scenarios from the document, then review the proposed fields and choose Save selected changes. Any cost or energy figures you accept are carried forward to the cost comparison in 2.1.4, with their source information.",
    button: "Upload scenario document",
    reopen: "Choose Reopen this step to add or change scenarios.",
    prompt: "Create scenarios for this building using the attached document. Prepare scenario names, measures and scope as field changes for review. Also include any explicitly documented investment ranges, investment basis, annual energy figures in kWh and estimate assumptions with their source passages, so I can review them in the cost comparison later. Leave unsupported information unknown. Do not select preferred scenarios or change other study fields.",
  },
  "feasibility-3": {
    title: "Already have a technical report for your scenarios?",
    instruction: "Ask it to draft technical findings and specialist checks for your existing scenarios from the document, then review the proposed fields and choose Save selected changes.",
    button: "Upload technical document",
    reopen: "Choose Reopen this step to change the technical checks.",
    prompt: "Use the attached technical report to prepare changes to the technical status, technical finding and specialist check fields of my existing renovation scenarios. Match the document to the recorded scenarios; ask if a target is unclear. Keep uncertainty explicit and only record conclusions supported by the document. Prepare field changes for review. Limit changes to the existing scenarios and their technical fields. Leave scenario scopes and comparison inputs unchanged.",
  },
  "feasibility-4": {
    title: "Already have cost estimates or energy calculations?",
    instruction: "Ask it to fill investment ranges, annual energy benefits and assumptions for your existing scenarios from the document, then review the proposed fields and choose Save selected changes.",
    button: "Upload cost or energy document",
    reopen: "Choose Reopen this step to change the comparison inputs.",
    prompt: "Use the attached cost estimate or energy calculation to fill the investment ranges, annual energy benefits and assumptions of my existing renovation scenarios. Match values to the recorded scenarios; ask if a target is unclear. Preserve the document's investment basis, units and periods. Leave unsupported figures unknown and prepare field changes for review. Limit changes to the existing scenarios and their comparison inputs. Leave all other study fields unchanged.",
  },
};
export function scenarioDocumentHelp(view: string): ScenarioDocumentHelp | null {
  return Object.hasOwn(help, view) ? help[view] : null;
}

export function openScenarioDocumentUpload(view: string): void {
  if (scenarioDocumentHelp(view)) window.dispatchEvent(new CustomEvent("vve:attach-step-files", { detail: { view } }));
}
