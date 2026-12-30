import { technicalNoticePrefix } from "./technical-provenance.ts";
import { estimateNoticePrefix } from "./estimate-notice.ts";
import { originalProject, projectKey, projectApiUrl } from "./project.ts";
import { chatStorageKey } from "./chat-model.ts";
import { themeStorageKey } from "./theme.ts";
import { taskIntroductionStorageKey, taskIntroductionSessionKey } from "./task-introduction.ts";
import { onboardingStorageKey } from "./onboarding.ts";

export const projectStorageKey = "vve-den-hof-feasibility-v1";
export const demoResetStorageKey = "vve-demo-reset-v1";
export const demoResetStartEvent = "vve:demo-reset-start";
let resetReload = false;
export const isDemoResetReload = () => resetReload;
export function reloadAfterDemoReset(location: Pick<Location, "hash" | "reload">) {
  resetReload = true;
  location.hash = "#dashboard";
  location.reload();
}

export function clearDemoBrowserData(storage: Storage, id = originalProject, session?: Pick<Storage, "removeItem">) {
  const chat = projectKey(id, chatStorageKey);
  const estimateNotice = projectKey(id, estimateNoticePrefix), technicalNotice = projectKey(id, technicalNoticePrefix);
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) if ((id === originalProject && (key === projectStorageKey || key === themeStorageKey || key === onboardingStorageKey)) || key === projectKey(id, taskIntroductionStorageKey) || key === chat || key?.startsWith(chat + "-step-") || key?.startsWith(estimateNotice) || key?.startsWith(technicalNotice)) storage.removeItem(key);
  session?.removeItem(projectKey(id, taskIntroductionSessionKey));
}

export async function resetDemoFromBrowser(fetcher: typeof fetch, storage: Storage, id = originalProject) {
  const response = await fetcher(id === originalProject ? "/api/demo-reset" : projectApiUrl(id, "/api/demo-reset"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation: "RESET" }) });
  const result = await response.json();
  if (!response.ok || result.reset !== true) throw new Error(result.error || "Could not reset the demo. Try again.");
  try {
    clearDemoBrowserData(storage, id, typeof sessionStorage === "undefined" ? undefined : sessionStorage);
    storage.setItem(projectKey(id, demoResetStorageKey), crypto.randomUUID());
  } catch {
    throw new Error("Saved demo data was deleted, but this browser's chats and settings could not be cleared. Allow browser storage and try Reset demo again.");
  }
}

// Remove only the deleted project’s browser records; keep shared appearance preferences.
export function clearProjectBrowserData(storage: Storage, id: string, session?: Pick<Storage, "removeItem">) {
  const chat = projectKey(id, chatStorageKey), prefix = "vve-project-" + id + ":";
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) if (key && (key.startsWith(prefix) || key === chat || key.startsWith(chat + "-step-") || key.startsWith(projectKey(id, estimateNoticePrefix)) || key.startsWith(projectKey(id, technicalNoticePrefix)) || key === projectKey(id, taskIntroductionStorageKey))) storage.removeItem(key);
  session?.removeItem(projectKey(id, taskIntroductionSessionKey));
}

export function navigateAfterProjectDeletion(location: Pick<Location, "assign">) {
  resetReload = true;
  location.assign("/#dashboard");
}
