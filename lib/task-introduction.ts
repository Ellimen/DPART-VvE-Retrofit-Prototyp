import type { StepId } from "../app/prototype.ts";
export type IntroductionStep = "1.3" | StepId;
export const taskIntroductionStorageKey = "vve-task-introductions-v1";
export const taskIntroductionSessionKey = "vve-task-introductions-session-v1";

function readSteps(raw: string | null): string[] {
  try { const data = JSON.parse(raw ?? "[]"); return Array.isArray(data) ? data.filter(value => typeof value === "string") : []; } catch { return []; }
}
export function introductionNeeded(step: IntroductionStep, dismissed: string | null, seen: string | null = null) {
  return !readSteps(dismissed).includes(step) && !readSteps(seen).includes(step);
}
export function rememberIntroduction(raw: string | null, step: IntroductionStep, legacySession: string | null = null) {
  return JSON.stringify([...new Set([...readSteps(raw), ...readSteps(legacySession), step])]);
}
