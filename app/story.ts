import { feasibilitySteps, type StepId } from "./prototype";

export const project = {
  name: "VvE Den Hof",
  city: "Eindhoven",
  homes: 24,
  heatingBaselineMwh: 240,
  plannedRoofMaintenance: "€55,000",
};

export const scenarios = [
  {
    id: "A",
    title: "Roof insulation",
    measures: "Add roof insulation while the planned roof replacement is carried out.",
    reason: "Uses the planned roof work and keeps the scope small.",
    evidence: "Roof replacement is already in the maintenance plan.",
    checks: "Ask a roof specialist to check moisture and the roof build-up before specifying insulation.",
    lowCost: 24000,
    highCost: 34000,
    lowSavings: 18,
    highSavings: 26,
    tradeoff: "Lowest extra investment and smallest expected energy benefit.",
  },
  {
    id: "B",
    title: "Roof and wall insulation",
    measures: "Add roof insulation and fill suitable external wall cavities.",
    reason: "Could address cold walls as well as heat loss through the roof.",
    evidence: "The building assessment shows cavities in parts of the façade.",
    checks: "Check cavity width, moisture and façade condition. Determine whether an ecological assessment is needed.",
    lowCost: 46000,
    highCost: 65000,
    lowSavings: 34,
    highSavings: 48,
    tradeoff: "Higher expected savings than A, with cavity suitability still open.",
  },
  {
    id: "C",
    title: "Roof, walls and glazing",
    measures: "Combine the measures in B with insulating glazing in the older windows in scope.",
    reason: "Also addresses draughts and discomfort near older windows.",
    evidence: "The assessment records older glazing in 18 homes. Frames and ventilation differ between homes.",
    checks: "Check the cavities, whether the frames can take the proposed glazing, how ventilation will work and which windows fall within the VvE’s scope.",
    lowCost: 94000,
    highCost: 130000,
    lowSavings: 48,
    highSavings: 66,
    tradeoff: "Highest expected energy benefit, highest cost and more checks on windows and ventilation.",
  },
] as const;

export const preferredScenario = scenarios[1];
export const scenarioProposal = "Work out scenario B in more detail. It combines work already planned for the roof with a larger potential energy benefit than A, while keeping the window work in C outside the proposed scope for now.";

const euros = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export function costRange(scenario: (typeof scenarios)[number]) {
  return euros.format(scenario.lowCost) + "–" + euros.format(scenario.highCost);
}

export const baselineDocuments = [
  {
    id: "assessment",
    title: "Building assessment from 1.3",
    summary: "The roof covering is due for replacement. Some walls have cavities and 18 homes still have older glazing.",
    text: "The 1.3 team inspected the roof, accessible façade sections and a sample of windows. It recorded worn roof coverings, wall cavities visible in parts of the building and older glazing in 18 homes. The condition of the internal cavities and individual window frames has yet to be verified.",
  },
  {
    id: "maintenance",
    title: "Long-term maintenance plan (MJOP)",
    summary: "The VvE has scheduled " + project.plannedRoofMaintenance + " for roof replacement in 2028.",
    text: "The maintenance plan schedules roof-covering replacement in 2028 with a provisional allowance of " + project.plannedRoofMaintenance + ". This is planned maintenance. The scenario estimates show the extra investment for energy improvements beyond this allowance.",
  },
  {
    id: "energy",
    title: "Preliminary energy advice",
    summary: "The space-heating baseline is " + project.heatingBaselineMwh + " MWh/year. The advice identifies the roof, walls and older glazing as areas to investigate.",
    text: "The example advisor uses " + project.heatingBaselineMwh + " MWh/year as the input-energy baseline for space heating in the shared heating system. Roof, wall and window measures are compared as packages. The savings are screening estimates that depend on the condition found during further checks and how the building is used.",
  },
] as const;

export const guidance: Record<StepId, string> = {
  "2.1.1": "Read the building assessment, maintenance plan and energy advice. Check which findings are supported and what the board still needs to know.",
  "2.1.2": "Use the scheduled roof work to define three packages that differ in scope, cost and how much heat loss they could address.",
  "2.1.3": "Record what appears feasible for each package and identify the specialist checks to take forward in C2, where needed after D2.",
  "2.1.4": "Compare the additional investment and annual heating savings on the same baseline. Keep the estimates as ranges.",
  "2.1.5": "Summarise the options, the trade-offs and the open checks. State clearly what owners are being asked to decide at D2.",
};

type ChatAnswer = { text: string; step?: StepId };
export type Message = ({ kind: "question" } | { kind: "answer"; step?: StepId }) & { text: string };
export type ChatState = {
  active: string;
  threads: { id: string; title: string; messages: Message[] }[];
};

export const chatPrompts = [
  "Which documents should we review?",
  "What checks do we need for scenario B?",
  "How do costs and savings compare?",
  "What are owners voting on at D2?",
];

export function chatAnswer(question: string): ChatAnswer {
  const text = question.toLowerCase();
  if (/d2|vote|brief|owners.*decid|recommend/.test(text)) {
    return { text: scenarioProposal + " D2 selects an option to study further. Approval of the work and budget comes at D4.", step: "2.1.5" };
  }
  if (/check|inspect|cavit|technical|ecolog|c2/.test(text) && !/document|review|mjop|advice/.test(text)) {
    return { text: "For scenario B, check the roof build-up and moisture, then inspect the wall cavities and façade. Check whether an ecological assessment is needed. Take required specialist assessments forward under C2 after D2.", step: "2.1.3" };
  }
  if (/cost|budget|saving|price|benefit|mwh/.test(text)) {
    const ranges = scenarios.map((scenario) => scenario.id + ": " + costRange(scenario) + ", " + scenario.lowSavings + "–" + scenario.highSavings + " MWh/year.").join(" ");
    return { text: "The estimated costs are extra to the planned roof maintenance. " + ranges, step: "2.1.4" };
  }
  if (/scenario|option|measur|package|roof|walls|glazing/.test(text)) {
    return { text: "A adds insulation during roof replacement. B adds wall insulation. C combines B with insulating glazing in the older windows in scope.", step: "2.1.2" };
  }
  if (/document|review|assessment|advice|mjop|maintenance|baseline/.test(text)) {
    return { text: "Start with the building assessment from 1.3, the long-term maintenance plan (MJOP) and the preliminary energy advice.", step: "2.1.1" };
  }
  return { text: "Try asking about the example documents, renovation scenarios, technical checks, estimated costs or the D2 decision brief." };
}

export const initialChat: ChatState = {
  active: "feasibility",
  threads: [{
    id: "feasibility",
    title: "Insulating VvE Den Hof",
    messages: [
      { kind: "question", text: chatPrompts[0] },
      { kind: "answer", ...chatAnswer(chatPrompts[0]) },
    ],
  }],
};

export function stepFor(id: StepId) {
  return feasibilitySteps.find((step) => step.id === id);
}
