export const themeStorageKey = "vve-theme-v1";
export type ThemePreference = "system" | "light" | "dark";

export function readThemePreference(read: () => string | null): ThemePreference {
  try { const saved = read(); return saved === "light" || saved === "dark" ? saved : "system"; }
  catch { return "system"; }
}

export function resolvedTheme(preference: ThemePreference, systemDark: boolean): "light" | "dark" {
  return preference === "system" ? systemDark ? "dark" : "light" : preference;
}

/** Run before the first paint so a stored dark theme never flashes white. */
export const themeBootstrapScript = `(()=>{let p="system";try{const s=localStorage.getItem(${JSON.stringify(themeStorageKey)});if(s==="light"||s==="dark")p=s;}catch{}let d=false;try{d=window.matchMedia("(prefers-color-scheme: dark)").matches;}catch{}document.documentElement.dataset.theme=p==="dark"||p==="system"&&d?"dark":"light";})();`;
