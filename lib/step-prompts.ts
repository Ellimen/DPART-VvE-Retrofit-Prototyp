import { nextWorkflowStep, type StepId } from "../app/prototype.ts";

export type StepPrompt = { label: string; prompt: string };
const scenarioPrompt: StepPrompt = { label: "Suggest renovation scenarios", prompt: "Draft at least two renovation scenarios based on my saved building, components, maintenance and energy information from 1.3. Preserve existing scenarios, leave unsupported figures unknown, and prepare the proposed additions for review." };
const overviewPrompts: StepPrompt[] = [scenarioPrompt, { label: "What should I consider?", prompt: "What should I pay attention to in my feasibility study, based on the actual recorded building information and current scenarios? Highlight the main uncertainties without inventing missing facts." }];
const assessmentPrompts: StepPrompt[] = [
  { label: "What information is missing?", prompt: "Which required information is still missing in my current 1.3 building assessment, and where should I enter it? Distinguish required information from optional details." },
  { label: "Summarise my building", prompt: "Summarise my recorded building condition, maintenance and energy information. Clearly identify important unknown or outdated details." },
];

/** Curated questions are grounded by the chat when clicked, not generated as new obligations. */
export function stepPrompts(view: string, context: { assessmentComplete: boolean; completed: StepId[]; hasPreferredScenario?: boolean }): StepPrompt[] {
  if (view === "assessment") return assessmentPrompts;
  if (view === "feasibility") return overviewPrompts;
  if (view === "workflow") {
    const next = nextWorkflowStep(context.assessmentComplete, context.completed);
    return [
      { label: "Explain my next step", prompt: "Explain my next unfinished project workflow step using my actual saved progress. What is its purpose, what do I need, and what should I do next?" },
      ...(next?.id === "1.3" ? [assessmentPrompts[0]] : next?.id === "2.1" ? [scenarioPrompt] : [{ label: "Prepare the owners' vote", prompt: "Help me prepare the upcoming D2 owners' vote using my saved scenario decision brief. What information and unresolved questions should the owners receive? Do not assume a vote has taken place." }]),
    ];
  }
  const prompts: Record<string, StepPrompt[]> = {
    "feasibility-1": [assessmentPrompts[1], { label: "What should I review?", prompt: "Which components and linked maintenance items need particular attention in my 2.1.1 review? Use their actual condition, planned years and unknown information; do not assume past planned work was completed." }],
    "feasibility-2": [scenarioPrompt, { label: "Check component links", prompt: "Which of my actual available building components fit each recorded renovation scenario? Use only recorded names and explain when no suitable component exists." }],
    "feasibility-3": [{ label: "Draft technical checks", prompt: "Prepare preliminary technical findings and specific specialist checks for my recorded renovation scenarios, based on the saved 1.3 data. Keep uncertainties explicit, do not certify feasibility, and prepare field changes for review." }, { label: "What is still uncertain?", prompt: "What technical uncertainties remain for my current scenarios, and what evidence or specialist input would resolve them?" }],
    "feasibility-4": [{ label: "Compare costs and benefits", prompt: "Compare my recorded scenario investment ranges and annual energy benefits on the same stated scope. Explain important uncertainties; leave unsupported figures unknown." }, { label: "Check my assumptions", prompt: "Which assumptions, missing estimates or inconsistent scopes should I check before completing the costs and energy comparison in 2.1.4?" }],
    "feasibility-5": [context.hasPreferredScenario ? { label: "Draft the reason", prompt: "Draft a concise reason for my already selected preferred scenario using its recorded measures, comparison and uncertainties. Prepare the reason as a field change for review without selecting a different scenario." } : { label: "Help compare my options", prompt: "Help me compare my recorded scenarios so I can choose a preferred option. Explain the tradeoffs and uncertainties without choosing or saving one for me." }, { label: "Draft meeting questions", prompt: "Draft the questions for the owners meeting from my actual scenario decision brief and unresolved checks. Prepare them as field changes for review." }],
  };
  return prompts[view] ?? [];
}
