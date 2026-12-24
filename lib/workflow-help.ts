import { feasibilitySteps, nextWorkspaceStep, type StepId } from "../app/prototype.ts";
import type { Assessment } from "./assessment-model.ts";
import { assessmentReadiness } from "./assessment-readiness.ts";
import { assessmentGuide, feasibilityGuide } from "./feasibility-guide.ts";
import type { FeasibilityData } from "./feasibility-model.ts";
import { overviewTaskStatus } from "./task-context.ts";

type Progress = { record: Assessment; assessmentComplete: boolean; completed: StepId[] };

/** Navigation is a saved workspace fact, not a model prediction or a request to change fields. */
export function savedWorkflowHelp(kind: "next" | "progress" | "steps", state: Progress, data: FeasibilityData, unsaved = false): string {
  const completed = state.assessmentComplete ? state.completed : [];
  const next = nextWorkspaceStep(state.assessmentComplete, completed);
  const paragraphs: string[] = [];
  if (unsaved) paragraphs.push("This overview uses your saved progress. Save or discard your unsaved edits in the step you edited before continuing.");

  if (kind === "progress") {
    paragraphs.push("**Your saved progress**\n\n" + [
      "- **1.3 Assess the building** — " + (state.assessmentComplete ? "Completed." : "Not completed."),
      ...feasibilitySteps.map(step => "- **" + step.id + " " + step.title + "** — " + (completed.includes(step.id) ? "Completed." : "Not completed.")),
    ].join("\n"));
    const questions = [
      ...data.scenarios.filter(scenario => scenario.specialistCheck.trim()).map(scenario => "- **" + scenario.title + "** — " + scenario.specialistCheck.trim().slice(0, 600)),
      ...(data.decisionQuestions.trim() ? ["- **Questions for the owners meeting** — " + data.decisionQuestions.trim().slice(0, 1000)] : []),
    ];
    if (questions.length) paragraphs.push("**Recorded open checks and questions**\n\n" + questions.slice(0, 8).join("\n") + (questions.length > 8 ? "\n\nMore questions are recorded in the scenario details." : ""));
  } else if (kind === "steps") {
    paragraphs.push("**The five feasibility tasks**\n\n" + feasibilitySteps.map(step => "- **" + step.id + " " + step.title + "** — " + feasibilityGuide[step.id].purpose).join("\n"));
    paragraphs.push("Complete 1.3 Assess the building first. The five tasks then take you from reviewing the building to a proposal for the owners.");
  }

  if (!next) {
    paragraphs.push("**Next: prepare the owners' scenario vote.**\n\nThe building assessment and all five feasibility tasks are completed. Download the decision brief from 2.1.5 and share it with the owners before the meeting. No owners' vote or approval of renovation work is recorded by completing these tasks.");
    return paragraphs.join("\n\n");
  }

  const title = next.id + " " + next.title;
  const guide = next.id === "1.3" ? assessmentGuide : feasibilityGuide[next.id];
  paragraphs.push("**Your next step: " + title + "**\n\n" + guide.purpose);
  if (next.id === "1.3") {
    const missing = assessmentReadiness(state.record).find(check => !check.done);
    paragraphs.push(missing
      ? "Open 1.3 and start with **" + missing.missing.join(", ") + "**. " + guide.approach
      : "All required building information is saved. Open 1.3, review the information and choose **Complete 1.3** in the bottom bar to finish this task.");
    paragraphs.push(guide.consideration);
  } else {
    paragraphs.push(guide.approach);
    paragraphs.push("**Current to-do:** " + overviewTaskStatus("workflow", { assessmentComplete: state.assessmentComplete, completed }, data, state.record));
  }
  paragraphs.push("[Open " + title + "](#" + next.view + ")");
  return paragraphs.join("\n\n");
}
