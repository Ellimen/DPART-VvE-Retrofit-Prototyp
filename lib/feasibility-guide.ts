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
    purpose: "Set out the renovation options to present to the VvE members before their vote on further investigation.",
    goal: "A clear outline of every scenario for an initial comparison of technical possibilities, rough costs, energy effects and other benefits. This comparison will help the VvE members vote on which options to investigate further.",
    approach: "Create a scenario for each option. Give it a clear name and outline the main measures, such as roof insulation together with solar panels. If you already have a document describing the scenarios, use Upload scenario document to attach it to Mr VvE and request draft scenarios for review. Linking components connects the options to their condition and planned maintenance in later checks. Add alternatives or a maintenance-only option if they help the comparison.",
    consideration: "Your own ideas and initial assessments are a useful starting point. Record assumptions and uncertainties. The next tasks add a preliminary technical and cost comparison. Detailed technical, financial and work planning comes later for the options the members choose to investigate further.",
  },
  "2.1.3": {
    purpose: "Give the VvE members a first technical view of each scenario before they decide which options to investigate further.",
    goal: "An initial technical assessment of every scenario, with a status, a short explanation and open questions. Make clear what is your own assessment and what still needs expert confirmation, so the members can compare the options.",
    approach: "Select each scenario on the left. Choose its technical status and explain your initial finding using the available building information. Use Needs specialist when expert confirmation is still needed and describe what should be checked. If you already have a technical report, use Upload technical document to prepare findings for review.",
    consideration: "You can record your own initial assessment and unresolved questions without proving feasibility now. State its limits and uncertainties. Specialist assessments and detailed work specifications follow later for the options chosen for further investigation. An AI draft is not a specialist assessment.",
  },
  "2.1.4": {
    purpose: "Give the VvE members a rough comparison of costs and energy effects before they vote on which scenarios to investigate further.",
    goal: "Preliminary investment and annual energy estimates for each option still being compared, or a clear explanation of what remains unknown. These estimates support the members' choice; they are not a detailed budget, funding plan or contractor quote.",
    approach: "Select each scenario and enter low and high estimates from available documents or your own initial estimates. Explain their basis and assumptions. Use the same investment basis when comparing options, and distinguish energy savings from energy generation. If a figure is unknown, leave it empty and explain what is missing. Use Upload cost or energy document if you already have estimates or calculations.",
    consideration: "Your own rough estimates can be used if you explain their assumptions and uncertainty. Check how planned maintenance affects the comparison. Detailed budgets, funding, costs for each owner and work scheduling are developed later. An installer or energy adviser can help refine the estimates when needed.",
  },
  "2.1.5": {
    purpose: "Present all scenarios and their preliminary comparison in a clear decision brief so the VvE members can vote on which options to investigate further.",
    goal: "A decision brief covering every scenario, the main differences, your recommendation and any open questions. It should help the VvE members choose one or more options for further study, ask for more information or decide not to proceed.",
    approach: "Review all scenarios and their initial technical findings, rough costs and expected benefits. Select one or more options to recommend for further investigation and explain your recommendation. Add useful benefits and open questions, then review and download the decision brief to present all options to the members.",
    consideration: "The members make the decision at their meeting. Your recommendation and completing this task do not record a vote or approve construction. Detailed technical, financial and work planning comes later if the project continues. Selecting several options does not combine them or add their budgets together.",
  },
};
