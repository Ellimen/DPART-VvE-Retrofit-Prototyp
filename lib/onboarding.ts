// Temporarily paused; keep the introduction and tour available for a later reactivation.
export const workspaceOnboardingEnabled = false;
export const onboardingStorageKey = "vve-workspace-welcome-v1";

/** Clear only the welcome marker; prepared projects and task completion are untouched. */
export function resetWelcome(storage: Pick<Storage, "removeItem">) {
  storage.removeItem(onboardingStorageKey);
}

export function needsWelcome(read: (key: string) => string | null, enabled: boolean = workspaceOnboardingEnabled) {
  if (!enabled) return false;
  try { return read(onboardingStorageKey) !== "complete"; }
  catch { return true; }
}
