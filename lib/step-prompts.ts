import type { StepId } from "../app/prototype.ts";
import { decisionDraftInstructions } from "./decision-text.ts";

export type StepPrompt = { label: string; prompt: string };
const scenarioPrompt: StepPrompt = { label: "Suggest renovation scenarios", prompt: "Draft one or more renovation scenarios based on my saved building, components, maintenance and energy information from 1.3. Preserve existing scenarios, leave unsupported figures unknown, and prepare the proposed additions for review." };
const nextStepPrompt: StepPrompt = { label: "Explain my next step", prompt: "Explain my next unfinished project step using my actual saved progress. Give its step number, purpose and what I need to do there. If 1.3 is incomplete, start there; otherwise follow the first unfinished 2.1 substep. When all five are complete, explain how to prepare for the owners vote on a scenario without assuming a vote has taken place. Keep this overview focused on navigation and preparation; leave drafting scenarios, technical findings, estimates and decision text to their respective substeps." };
const overviewPrompts: StepPrompt[] = [
  { label: "Explain the five steps", prompt: "Explain how the five substeps of 2.1 Study feasibility fit together: 2.1.1 reviews building information and energy advice, 2.1.2 defines renovation scenarios, 2.1.3 checks technical feasibility, 2.1.4 compares estimated costs and energy benefits, and 2.1.5 prepares the scenario decision. Keep this a short overview of the process and where to do each task; do not draft scenarios or field changes here." },
  nextStepPrompt,
];
const assessmentPrompts: StepPrompt[] = [
  { label: "What information is missing?", prompt: "Which required information is still missing in my current 1.3 building assessment, and where should I enter it? Distinguish required information from optional details." },
  { label: "Summarise my building", prompt: "Summarise my recorded building condition, maintenance and energy information. Clearly identify important unknown or outdated details." },
];

/** Curated questions are grounded by the chat when clicked, not generated as new obligations. */
export function stepPrompts(view: string, context: { assessmentComplete: boolean; completed: StepId[]; hasPreferredScenario?: boolean }): StepPrompt[] {
  if (view === "assessment") return assessmentPrompts;
  if (view === "feasibility") return overviewPrompts;
  if (view === "workflow") {
    return [
      nextStepPrompt,
      { label: "Summarise my progress", prompt: "Summarise my actual saved project progress: distinguish completed steps from pending steps, identify the next unfinished step by number and title, and highlight recorded open questions. Keep this an overview without drafting scenarios or changing fields. Do not treat prepared information as a completed step or assume an owners' vote has taken place." },
    ];
  }
  const prompts: Record<string, StepPrompt[]> = {
    "feasibility-1": [assessmentPrompts[1], { label: "What should I review?", prompt: "Which components and linked maintenance items need particular attention in my 2.1.1 review? Use their actual condition, planned years and unknown information; do not assume past planned work was completed." }],
    "feasibility-2": [scenarioPrompt, { label: "Check component links", prompt: "Which of my actual available building components fit each recorded renovation scenario? Use only recorded names and explain when no suitable component exists." }],
    "feasibility-3": [{ label: "Draft technical checks", prompt: "Prepare preliminary technical findings and specific specialist checks for my recorded renovation scenarios, based on the saved 1.3 data. Keep uncertainties explicit, do not certify feasibility, and prepare field changes for review." }, { label: "What is still uncertain?", prompt: "What technical uncertainties remain for my current scenarios, and what evidence or specialist input would resolve them?" }],
    "feasibility-4": [{ label: "Compare costs and benefits", prompt: "Compare my recorded scenario investment ranges and annual energy benefits on the same stated scope. Explain important uncertainties; leave unsupported figures unknown." }, { label: "Check my assumptions", prompt: "Which assumptions, missing estimates or inconsistent scopes should I check before completing the costs and energy comparison in 2.1.4?" }],
    "feasibility-5": [context.hasPreferredScenario ? { label: "Draft the reason", prompt: "Draft a concise reason for my already selected scenarios using their recorded measures, comparisons and uncertainties. Prepare the reason as a field change for review without changing the selection." } : { label: "Help compare my options", prompt: "Help me compare my recorded scenarios so I can choose which option or options to develop further. Explain the tradeoffs and uncertainties without choosing or saving any for me." }, { label: "Draft meeting questions", prompt: "Draft the questions for the owners meeting from my actual scenario decision brief and unresolved checks. Prepare them as field changes for review." }],
  };
  const result = prompts[view] ?? [];
  return view === "feasibility-5" ? result.map(item => ({ ...item, prompt: item.prompt + " " + decisionDraftInstructions })) : result;
}
