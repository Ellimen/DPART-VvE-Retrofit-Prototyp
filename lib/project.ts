import type { StepId, View } from "../app/prototype.ts";

export const originalProject = "default";
export type Project = { id: string; name: string };
export type ProjectSummary = Project & {
  buildingName: string;
  city: string;
  homes: number | null;
  componentCount: number;
  energyLabel: string;
  assessmentComplete: boolean;
  completed: StepId[];
};

export function projectLink(id: string, view: View) {
  return "?project=" + encodeURIComponent(id) + "#" + view;
}

export function projectApiUrl(id: string, path: string) {
  return path + (path.includes("?") ? "&" : "?") + "project=" + encodeURIComponent(id);
}

// Keep existing chats on their original keys. Other projects have a separate prefix.
export function projectKey(id: string, key: string) {
  return id === originalProject ? key : "vve-project-" + id + ":" + key;
}
