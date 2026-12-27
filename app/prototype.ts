export type FeasibilityView =
  | "feasibility-1"
  | "feasibility-2"
  | "feasibility-3"
  | "feasibility-4"
  | "feasibility-5";

export type View = "dashboard" | "workflow" | "assessment" | "feasibility" | "chat" | FeasibilityView;

export function phaseForView(view: View): 1 | 2 | undefined {
  if (view === "assessment") return 1;
  if (view === "feasibility" || view.startsWith("feasibility-")) return 2;
  return undefined;
}

export const feasibilitySteps = [
  {
    id: "2.1.1",
    view: "feasibility-1",
    title: "Review the building and energy advice",
    description: "Review the building assessment, any available multi-year maintenance plan (MJOP), sustainable version (DMJOP) and energy advice. Identify missing or outdated information.",
  },
  {
    id: "2.1.2",
    view: "feasibility-2",
    title: "Define renovation scenarios",
    description: "Outline the renovation options for an initial comparison and an owners' vote on further investigation.",
  },
  {
    id: "2.1.3",
    view: "feasibility-3",
    title: "Check technical feasibility",
    description: "Record an initial technical assessment of each scenario and the questions that may need expert confirmation later.",
  },
  {
    id: "2.1.4",
    view: "feasibility-4",
    title: "Compare estimated costs and energy benefits",
    description: "Compare preliminary investment and energy estimates, with assumptions and uncertainty, to support the owners' choice.",
  },
  {
    id: "2.1.5",
    view: "feasibility-5",
    title: "Prepare the scenario decision",
    description: "Present all scenarios, their initial comparison and a recommendation so the owners can vote on which options to investigate further.",
  },
] as const satisfies readonly {
  id: string;
  view: FeasibilityView;
  title: string;
  description: string;
}[];

export type FeasibilityStep = (typeof feasibilitySteps)[number];
export type StepId = FeasibilityStep["id"];

export const taskLabels = {
  current: "Current task",
  nextOpen: "Next open task",
  previous: "Previous task",
  next: "Next task",
} as const;

export function resolveView(hash: string): View {
  const view = hash.replace(/^#/, "").split("?")[0];
  if (view === "feasibility") return "workflow";
  if (view === "workflow" || view === "assessment" || view === "chat") return view;
  return feasibilitySteps.find((step) => step.view === view)?.view ?? "dashboard";
}


export function workflowTargetFromHash(hash: string): string {
  const [view, query] = hash.replace(/^#/, "").split("?");
  if (view === "feasibility") return "2.1";
  return view === "workflow" ? new URLSearchParams(query).get("step") ?? "" : "";
}

/** The dashboard follows the saved completion state, never skips onboarding. */
export function nextWorkspaceStep(assessmentComplete: boolean, completed: StepId[]) {
  if (!assessmentComplete) return {
    id: "1.3", view: "assessment", title: "Assess the building",
    description: "Finish and save the building details, then complete 1.3.",
  } as const;
  return nextStep(completed);
}

type WorkflowStep = {
  id: string;
  title: string;
  description: string;
  completed?: boolean;
  marker?: "decision" | "conditional" | "mixed" | "approval";
};

export const phases: { title: string; steps: WorkflowStep[] }[] = [
  {
    title: "Onboarding",
    steps: [
      {
        id: "1.1",
        completed: true,
        title: "Recognise the need",
        description: "Check if the VvE is ready. Set up a board or working group. Tell owners about the plans and ask residents what matters to them.",
      },
      {
        id: "1.2",
        completed: true,
        title: "Gather information",
        description: "Collect building details, energy-use data, the deed of division and any available multi-year maintenance plan (MJOP). Look at the first renovation options.",
      },
      {
        id: "D1",
        completed: true,
        title: "Mandate to investigate or commission a plan",
        description: "Decide whether to investigate or have a master plan prepared. Agree on a budget if needed.",
        marker: "decision",
      },
      {
        id: "1.3",
        title: "Assess the building",
        description: "Record the building’s condition. Check its energy use and where it could save energy.",
      },
    ],
  },
  {
    title: "In-depth",
    steps: [
      {
        id: "2.1",
        title: "Study feasibility",
        description: "Prepare an initial comparison of renovation options, rough costs and energy benefits for the owners' vote on further investigation.",
      },
      {
        id: "D2",
        title: "Vote on a scenario",
        description: "The owners vote on which scenario or scenarios to investigate further, or whether to stop.",
        marker: "decision",
      },
      {
        id: "2.2",
        title: "Specialist assessments",
        description: "Complete any required assessments. Use the findings to update the preferred scenario and its cost estimate.",
        marker: "conditional",
      },
      {
        id: "2.3",
        title: "Plan the finances",
        description: "Estimate the total cost and the cost for each household. Check how the costs affect savings and monthly owner payments.",
      },
      {
        id: "D3",
        title: "Decide the investment amount",
        description: "Set a rough budget. Get formal approval if this commits the VvE to spending money.",
        marker: "mixed",
      },
      {
        id: "2.4",
        title: "Specify the plan",
        description: "List the work to be done and set the technical requirements. Prepare the proposal for the owners meeting.",
      },
    ],
  },
  {
    title: "Transaction",
    steps: [
      {
        id: "3.1",
        title: "Identify finance",
        description: "Find grants and loans. Check who can apply and which documents they need.",
      },
      {
        id: "3.2",
        title: "Arrange funding",
        description: "Apply for funding. Use the quotes from 4.1 when applying for an SVVE grant for renovation work. Follow the applications and confirm the funding.",
      },
      {
        id: "3.3",
        title: "Arrange permissions",
        description: "Check if the VvE needs permits or changes to the deed of division. Apply for permits and arrange any legal steps you need.",
      },
      {
        id: "3.4",
        title: "Confirm additional approvals",
        description: "Get any required loan approval (3.2). If the project requires a change to the deed of division, follow the legal steps (3.3).",
        marker: "conditional",
      },
    ],
  },
  {
    title: "Implementation and use",
    steps: [
      {
        id: "4.1",
        title: "Prepare the work",
        description: "Ask for quotes and compare them. Pick a preferred contractor and check what the quote covers. Use quotes in 3.2 if needed.",
      },
      {
        id: "D4",
        title: "Approve the renovation and project expenditure",
        description: "Approve the shared renovation work and its budget.",
        marker: "approval",
      },
      {
        id: "4.2",
        title: "Carry out renovation",
        description: "Give the contractor the job after the required approvals. Organise the work and check its quality. Check that everything works and record the handover.",
      },
      {
        id: "4.3",
        title: "Use and evaluate",
        description: "Check how the renovated building performs and ask residents for feedback. Update the multi-year maintenance plan (MJOP).",
      },
    ],
  },
];

const funding = {
  title: "Quotes and funding",
  text: "For an SVVE grant for renovation work, get the quotes in 4.1 before applying in 3.2. Apply before starting the work or buying equipment.",
};
const permissions = {
  title: "Project-specific permissions",
  text: "Check loan approval and changes to the deed of division separately. Check permits and tenant consent in 3.3 where applicable.",
};
export const workflowNotes: Record<string, { title: string; text: string }> = {
  "2.3": { title: "Financial support", text: "Work out the project budget and likely costs for each owner with your VvE manager or a financial adviser. Check reserves, owner contributions and possible funding before proposing a financial plan." },
  "3.2": funding, "4.1": funding, "3.3": permissions, "3.4": permissions,
};

export type ProjectState = {
  completed: StepId[];
  detail: "compact" | "detailed";
  delivery: "auto" | "manual";
};

export const initialProject: ProjectState = {
  completed: [],
  detail: "compact",
  delivery: "auto",
};

export function nextStep(completed: StepId[]) {
  return feasibilitySteps.find((step) => !completed.includes(step.id));
}

export function nextWorkflowStep(assessmentComplete: boolean, completed: StepId[]) {
  const studyComplete = assessmentComplete && feasibilitySteps.every(step => completed.includes(step.id));
  return phases.flatMap(phase => phase.steps).find(step =>
    step.id === "1.3" ? !assessmentComplete : step.id === "2.1" ? !studyComplete : !step.completed
  );
}

