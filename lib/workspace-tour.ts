import type { View } from "../app/prototype.ts";

export type WorkspaceTourStep = {
  id: string;
  view: View;
  target: string;
  fallbackTarget?: string;
  title: string;
  text: string;
  path: string[];
  nextLabel?: string;
  showMenuOverview?: boolean;
};

export const workspaceTourSteps: WorkspaceTourStep[] = [
  {
    id: "main-menu", view: "dashboard", target: '.top nav[aria-label="Main navigation"]',
    title: "Start with the three main menu items",
    text: "The menu at the top connects the three main areas. You can use it from any page. The selected item shows which area you are in. We will follow these routes together.",
    path: ["Top menu"], nextLabel: "Show Dashboard", showMenuOverview: true,
  },
  {
    id: "dashboard", view: "dashboard", target: "#dashboard .project-hero",
    title: "Dashboard: your starting point",
    text: "Choose Dashboard in the top menu to return here. This page brings together your building information and progress. Next open step is a shortcut to the task where you can continue.",
    path: ["Top menu", "Dashboard"], nextLabel: "Find Project workflow",
  },
  {
    id: "workflow-menu", view: "dashboard", target: '.top nav a[href="#workflow"]',
    title: "Open the project workflow from here",
    text: "Project workflow is the second item in the top menu. Choose it to see the renovation process and open its individual steps. The Open project workflow button on the dashboard leads to the same page.",
    path: ["Top menu", "Project workflow"], nextLabel: "Open Project workflow",
  },
  {
    id: "workflow", view: "workflow", target: "#workflow .phase-grid",
    title: "The workflow is your map",
    text: "You arrived through Project workflow in the top menu. The map shows the renovation phases and owners' votes. Green check marks show completed steps. This prototype lets you work in 1.3 Assess the building and 2.1 Study feasibility.",
    path: ["Top menu", "Project workflow"], nextLabel: "Find step 1.3",
  },
  {
    id: "assessment-link", view: "workflow", target: '#workflow a[href="#assessment"]',
    title: "Open the building record through step 1.3",
    text: "Inside Project workflow, find Phase 1 and select 1.3 Assess the building. This is how you reach your building record. We will open that step next.",
    path: ["Project workflow", "Phase 1", "1.3 Assess the building"], nextLabel: "Open 1.3 Assess the building",
  },
  {
    id: "assessment", view: "assessment", target: "#assessment .assessment-tabs", fallbackTarget: "#assessment .view-heading",
    title: "Use the sections within the building record",
    text: "You are now inside step 1.3. The section menu lets you switch between Building, Components, Maintenance, Energy and other records. If you have a maintenance plan (MJOP), you can upload it and review the extracted information. The Back to project workflow button above the form returns you to the map.",
    path: ["Project workflow", "1.3 Assess the building", "Section menu"], nextLabel: "Back to project workflow",
  },
  {
    id: "feasibility-link", view: "workflow", target: '#workflow a[href="#feasibility"]',
    title: "Open the feasibility study through step 2.1",
    text: "Back on the workflow map, find Phase 2 and select 2.1 Study feasibility. The building record and the feasibility study both belong to Project workflow; they are pages within that main area.",
    path: ["Project workflow", "Phase 2", "2.1 Study feasibility"], nextLabel: "Open 2.1 Study feasibility",
  },
  {
    id: "feasibility", view: "feasibility", target: "#feasibility .feasibility-stage-cards", fallbackTarget: "#feasibility .view-heading",
    title: "Open each task from its card",
    text: "Step 2.1 contains five task cards. Select a card's title to open that task. The cards guide you from reviewing the building to comparing scenarios and preparing the scenario decision. Inside a task, Back to 2.1 returns to this overview.",
    path: ["Project workflow", "2.1 Study feasibility", "Task card"], nextLabel: "Find VvE chat",
  },
  {
    id: "chat-menu", view: "feasibility", target: '.top nav a[href="#chat"]',
    title: "Reach the chat through the third menu item",
    text: "VvE chat is the third item in the top menu. Choose it whenever you want to open the full conversation with Mr VvE. We will use this menu item next to leave the workflow area and open the chat.",
    path: ["Top menu", "VvE chat"], nextLabel: "Open VvE chat",
  },
  {
    id: "chat", view: "chat", target: "#chat .chat-conversation",
    title: "VvE chat: your full conversation",
    text: "You arrived here through VvE chat in the top menu. Ask Mr VvE questions and attach documents here. Step guidance is the smaller assistant inside each project step. To return to your tasks, choose Project workflow in the top menu.",
    path: ["Top menu", "VvE chat"], nextLabel: "Find Settings",
  },
  {
    id: "settings", view: "chat", target: ".top .settings",
    title: "Settings are beside the main menu",
    text: "The Settings button is next to the three main menu items. Open it to change Quick or Detailed view, turn AI suggestions on or off, or change the appearance. Restart tour lets you take this tour again. Finishing now returns you to the page where you started.",
    path: ["Top bar", "Settings"],
  },
];
