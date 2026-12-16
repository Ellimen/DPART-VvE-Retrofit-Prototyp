export const onboardingStorageKey = "vve-workspace-welcome-v1";

export function needsWelcome(read: (key: string) => string | null) {
  try { return read(onboardingStorageKey) !== "complete"; }
  catch { return true; }
}
