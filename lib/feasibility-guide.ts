import type { StepId } from "../app/prototype.ts";

export type TaskGuide = { purpose: string; goal: string; approach: string; consideration: string };

export const assessmentGuide: TaskGuide = {
  purpose: "Understand your building before deciding what to renovate.",
  goal: "One shared record of the building, its main components and its energy use.",
  approach: "Use the records you already have. Enter the building details, the assessment date, at least one component and an energy-use record with its period and scope. Save the information, then complete this task.",
  consideration: "The assessment summary, sources, floor area, energy label and maintenance plan are optional. Focus on the information you think is relevant to the energy renovation. The record does not need to be 100% complete, and you can return to this step to add or update information later. An inspector or energy adviser can help you understand the condition and possible improvements.",
};

export const feasibilityGuide: Record<StepId, TaskGuide> = {
  "2.1.1": {
    purpose: "Check that the renovation study starts from the right building information.",
    goal: "A reviewed building summary, with missing or outdated information identified.",
    approach: "Read the summary and compare it with the records you have. Correct information in 1.3, the previous step, only when needed. When you have reviewed it, choose Go to review confirmation in the left navigation, select I have reviewed the building information below the summary, then save and complete this task.",
    consideration: "You are confirming that you reviewed the information. This does not replace a building inspection. Optional information may remain unknown; record important questions in Review notes.",
  },
  "2.1.2": {
    purpose: "Describe the renovation options you want to compare.",
    goal: "Clearly described renovation options to compare for technical feasibility, indicative costs, energy effects and other benefits, so you can choose which option or options to develop further.",
    approach: "Create a scenario for each option. Give it a clear name and describe the measures, such as roof insulation together with solar panels. If you already have a document describing the scenarios, use Upload scenario document to attach it to Mr VvE and request draft scenarios for review. Linking components connects the options to their condition and planned maintenance in later checks. Add alternatives or a maintenance-only option if they help the comparison.",
    consideration: "An energy adviser can help combine measures that work well together. Detailed technical checks and estimates come in the following tasks.",
  },
  "2.1.3": {
    purpose: "Find out which options appear possible and which technical questions need an answer.",
    goal: "A technical status and explanation for every scenario, with any specialist checks clearly described.",
    approach: "Select each scenario on the left. Choose its technical status and explain your finding using the known building information. If a specialist is needed, describe the question they should check. If you have a technical report, use Upload technical document to prepare findings for review.",
    consideration: "You may need an engineer, installer or energy adviser to check issues such as roof loads, moisture or heating connections. Record uncertainty openly; an AI draft is not a specialist assessment.",
  },
  "2.1.4": {
    purpose: "Understand what each option may cost and what energy benefit it may provide.",
    goal: "Comparable estimates for the investment and annual energy benefit, with assumptions and unknowns explained.",
    approach: "Select each scenario and enter low and high estimates. Use the same investment basis when comparing options, and distinguish energy savings from energy generation. If a figure is unknown, leave it empty and explain what is missing. Use Upload cost or energy document if you already have estimates or calculations.",
    consideration: "Ask an installer or energy adviser for realistic costs and energy estimates. Check how planned maintenance affects the comparison. These are early estimates; detailed funding and costs for each owner are worked out later with financial support where needed.",
  },
  "2.1.5": {
    purpose: "Prepare a clear proposal for the owners to discuss and vote on.",
    goal: "One or more scenarios proposed for further development, a reason for the choice and a decision brief with the remaining questions.",
    approach: "Compare the options, select one or more scenarios you recommend and explain why they suit the building. Add benefits and open questions, then review and download the decision brief to share with the owners.",
    consideration: "The owners still need to vote on which scenarios to develop further. Selecting several options does not combine them or add their budgets together. Completing this task does not record a vote or approve construction.",
  },
};
