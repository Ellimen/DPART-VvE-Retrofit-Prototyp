export type BuildingReviewTarget = { componentId: string; maintenanceId: string };

export function buildingReviewHref(componentId: string, maintenanceId = "") {
  const query = new URLSearchParams(componentId ? { component: componentId } : { scope: "whole" });
  if (maintenanceId) query.set("maintenance", maintenanceId);
  return "#feasibility-1?" + query.toString();
}

export function readBuildingReviewTarget(hash: string): BuildingReviewTarget | null {
  const [view, query] = hash.replace(/^#/, "").split("?");
  if (view !== "feasibility-1" || !query) return null;
  const values = new URLSearchParams(query), componentId = values.get("component") ?? "";
  if (!componentId && values.get("scope") !== "whole") return null;
  return { componentId, maintenanceId: values.get("maintenance") ?? "" };
}

export const reviewComponentId = (id: string) => id ? "review-component-" + encodeURIComponent(id) : "review-whole-building";
export const reviewMaintenanceId = (id: string) => "review-maintenance-" + encodeURIComponent(id);

/** Reveal the component and the exact work entry, including folded history. */
export function revealBuildingReviewTarget(target: BuildingReviewTarget, page: Pick<Document, "getElementById"> = document): boolean {
  const component = page.getElementById(reviewComponentId(target.componentId));
  if (!component) return false;
  const entry = target.maintenanceId ? page.getElementById(reviewMaintenanceId(target.maintenanceId)) : null;
  const destination = entry ?? component;
  let ancestor: HTMLElement | null = destination;
  while (ancestor) {
    if (ancestor.tagName === "DETAILS") (ancestor as HTMLDetailsElement).open = true;
    ancestor = ancestor.parentElement;
  }
  destination.focus({ preventScroll: true });
  destination.scrollIntoView({ block: "center", behavior: "smooth" });
  return true;
}
