import type { View } from "../app/prototype.ts";

export type WorkspaceTourStep = {
  id: string;
  view: View;
  workflowStep?: string;
  target: string;
  fallbackTarget?: string;
  title: string;
  text: string;
  nextLabel?: string;
  showMenuOverview?: boolean;
};

export const workspaceTourSteps: WorkspaceTourStep[] = [
  {
    id: "main-menu", view: "dashboard", target: '.top nav[aria-label="Main navigation"]',
    title: "Start with the three main menu items",
    text: "The menu at the top connects the three main areas. You can use it from any page. The selected item shows which area you are in. We will follow these routes together.",
    nextLabel: "Show Dashboard", showMenuOverview: true,
  },
  {
    id: "dashboard", view: "dashboard", target: "#dashboard .project-hero",
    title: "Dashboard: your starting point",
    text: "Choose Dashboard in the top menu to return here. Each project has its own building, progress and chats. Use New project to add one. Choose a project above or open its next step from the card.",
    nextLabel: "Find Project workflow",
  },
  {
    id: "workflow-menu", view: "dashboard", target: '.top nav a[href="#workflow"]',
    title: "Open the project workflow from here",
    text: "Project workflow is the second item in the top menu. Choose it to see the renovation process and open its individual steps. The Open project workflow button on the dashboard leads to the same page.",
    nextLabel: "Open Project workflow",
  },
  {
    id: "workflow", view: "workflow", target: "#workflow .phase-grid",
    title: "The workflow is your map",
    text: "You arrived through Project workflow in the top menu. The map shows the renovation phases and owners' votes. Green check marks show completed steps. This prototype lets you work in 1.3 Assess the building and 2.1 Study feasibility.",
    nextLabel: "Find step 1.3",
  },
  {
    id: "assessment-link", view: "workflow", target: '#workflow a[href="#assessment"]',
    title: "Open the building record through step 1.3",
    text: "Inside Project workflow, find Phase 1 and select 1.3 Assess the building. This is how you reach your building record. We will open that step next.",
    nextLabel: "Open 1.3 Assess the building",
  },
  {
    id: "assessment", view: "assessment", target: "#assessment .assessment-tabs", fallbackTarget: "#assessment .view-heading",
    title: "Use the sections within the building record",
    text: "You are now inside step 1.3. The section menu lets you switch between Building, Components, Maintenance, Energy and other records. If you have a maintenance plan (MJOP), you can upload it and review the extracted information. The bottom bar shows the nearby tasks and keeps the save, discard and completion actions available while you scroll. Select Project workflow or the phase name to return to the workflow map.",
    nextLabel: "Back to project workflow",
  },
  {
    id: "feasibility-link", view: "workflow", target: "#workflow .workflow-study-toggle",
    title: "Expand the feasibility study through step 2.1",
    text: "Back on the workflow map, find Phase 2 and select 2.1 Study feasibility to expand its five tasks directly in the workflow. When 2.1 is the next stage, it opens automatically.",
    nextLabel: "Expand 2.1 Study feasibility",
  },
  {
    id: "feasibility", view: "workflow", workflowStep: "2.1", target: "#workflow .workflow-substeps", fallbackTarget: '#workflow [data-workflow-step="2.1"]',
    title: "Open each feasibility task",
    text: "Step 2.1 contains five tasks in the expanded workflow list. Select a task to begin. The red frame and Next open task label identify your next unfinished task. The same label in the workflow footer opens that task. Inside a task, Current task identifies the task you have opened. Project workflow returns to the workflow map; expand 2.1 there if needed. The Mr VvE panel highlights the Current to-do for that task. Always use it as your starting point: it explains the next action, even when information is already filled in.",
    nextLabel: "Find VvE chat",
  },
  {
    id: "chat-menu", view: "workflow", workflowStep: "2.1", target: '.top nav a[href="#chat"]',
    title: "Reach the chat through the third menu item",
    text: "VvE chat is the third item in the top menu. Choose it whenever you want to open the full conversation with Mr VvE. We will use this menu item next to leave the workflow area and open the chat.",
    nextLabel: "Open VvE chat",
  },
  {
    id: "chat", view: "chat", target: "#chat .chat-conversation",
    title: "VvE chat: your full conversation",
    text: "You arrived here through VvE chat in the top menu. Ask Mr VvE questions and attach documents here. Step guidance is the separate assistant inside each project step. To return to your tasks, choose Project workflow in the top menu.",
    nextLabel: "Find Settings",
  },
  {
    id: "settings", view: "chat", target: ".top .settings",
    title: "Settings are beside the main menu",
    text: "The Settings button is next to the three main menu items. Open it to change the appearance or turn AI suggestions on or off. Expand details inside a task whenever you need more information. View introduction opens the quick guide again. Reset introduction for next participant shows it on the next visit without changing saved building information or completed tasks. Restart tour lets you take this tour again. Finishing now returns you to the page where you started.",
  },
];
