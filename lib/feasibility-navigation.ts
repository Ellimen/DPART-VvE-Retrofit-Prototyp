import type { TaskTarget } from "./task-target.ts";

type Navigation = {
  selectScenario: (id: string) => void;
  selectDecision: (section: NonNullable<TaskTarget["decision"]>) => void;
};

/** Use the live Add button so the shortcut shares its current handler and disabled state. */
export function openFeasibilityTaskTarget(target: TaskTarget | null | undefined, navigation: Navigation, page: Pick<Document, "getElementById" | "querySelector"> = document, schedule: typeof requestAnimationFrame = requestAnimationFrame) {
  if (!target || target.assessment) return;
  if (target.id === "scenario-add") {
    const button = page.getElementById(target.id);
    if (button && !button.matches(":disabled")) button.click();
    return;
  }
  if (target.scenarioId) navigation.selectScenario(target.scenarioId);
  if (target.decision) navigation.selectDecision(target.decision);
  schedule(() => {
    const root = target.id ? page.getElementById(target.id) : page.querySelector<HTMLElement>(target.decision ? ".decision-workspace" : "#scenario-panel");
    const field = Array.from(root?.querySelectorAll<HTMLElement>("[data-field]") ?? []).find(row => row.dataset.field === target.field);
    const control = field?.querySelector<HTMLElement>("input,select,textarea") ?? root;
    for (let parent = (field ?? root) as HTMLElement | null; parent; parent = parent.parentElement) {
      if (parent.tagName === "DETAILS") (parent as HTMLDetailsElement).open = true;
    }
    control?.focus({ preventScroll: true });
    (field ?? root)?.scrollIntoView({ block: "center" });
  });
}
