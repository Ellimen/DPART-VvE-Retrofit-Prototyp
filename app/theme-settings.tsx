"use client";

import { useEffect, useRef, useState } from "react";
import { readThemePreference, resolvedTheme, themeStorageKey, type ThemePreference } from "../lib/theme";

export function ThemeSettings() {
  const [preference, setPreference] = useState<ThemePreference>("system");
  const current = useRef<ThemePreference>("system");
  const media = useRef<MediaQueryList | null>(null);

  function apply(value: ThemePreference) {
    current.current = value;
    setPreference(value);
    document.documentElement.dataset.theme = resolvedTheme(value, media.current?.matches ?? false);
  }

  useEffect(() => {
    media.current = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    apply(readThemePreference(() => localStorage.getItem(themeStorageKey)));
    const systemChanged = () => { document.documentElement.dataset.theme = resolvedTheme(current.current, media.current?.matches ?? false); };
    const storageChanged = (event: StorageEvent) => {
      if (event.key === themeStorageKey || event.key === null) apply(readThemePreference(() => localStorage.getItem(themeStorageKey)));
    };
    media.current?.addEventListener("change", systemChanged);
    window.addEventListener("storage", storageChanged);
    return () => {
      media.current?.removeEventListener("change", systemChanged);
      window.removeEventListener("storage", storageChanged);
    };
  }, []);

  function choose(value: ThemePreference) {
    apply(value);
    try { localStorage.setItem(themeStorageKey, value); } catch { /* The choice still works for this visit. */ }
  }

  return <fieldset><legend>Appearance</legend>
    <label><input type="radio" name="theme" value="system" checked={preference === "system"} onChange={() => choose("system")} /> System</label>
    <label><input type="radio" name="theme" value="light" checked={preference === "light"} onChange={() => choose("light")} /> Light</label>
    <label><input type="radio" name="theme" value="dark" checked={preference === "dark"} onChange={() => choose("dark")} /> Dark</label>
  </fieldset>;
}
