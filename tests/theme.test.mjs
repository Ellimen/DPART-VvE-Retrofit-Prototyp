import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readThemePreference, resolvedTheme, themeBootstrapScript, themeStorageKey } from "../lib/theme.ts";
import { clearDemoBrowserData } from "../lib/demo-browser.ts";
import { uiModules } from "./helpers/render-ui.mjs";

test("the first paint honours explicit and system preferences, including blocked browser storage", () => {
  for (const saved of [null, "system", "light", "dark", "invalid"]) for (const systemDark of [false, true]) {
    const root = { dataset: {} };
    runInNewContext(themeBootstrapScript, {
      localStorage: { getItem(key) { assert.equal(key, themeStorageKey); return saved; } },
      window: { matchMedia(query) { assert.equal(query, "(prefers-color-scheme: dark)"); return { matches: systemDark }; } },
      document: { documentElement: root },
    });
    assert.equal(root.dataset.theme, resolvedTheme(readThemePreference(() => saved), systemDark));
  }
  const root = { dataset: {} };
  runInNewContext(themeBootstrapScript, { get localStorage() { throw Error("Storage blocked"); }, window: { matchMedia: () => ({ matches: true }) }, document: { documentElement: root } });
  assert.equal(root.dataset.theme, "dark");
  assert.equal(readThemePreference(() => { throw Error("Storage blocked"); }), "system");
});

test("appearance choices are accessible and the theme is applied in the document head", async () => {
  const modules = uiModules();
  try {
    const { ThemeSettings } = await modules.load("app/theme-settings.tsx");
    const html = renderToStaticMarkup(h(ThemeSettings));
    assert.match(html, /<legend>Appearance<\/legend>/);
    for (const value of ["system", "light", "dark"]) assert.match(html, new RegExp('type="radio" name="theme"[^>]*value="' + value + '"'));
    assert.match(html, /> System<\/label>/); assert.match(html, /> Light<\/label>/); assert.match(html, /> Dark<\/label>/);
    const layout = readFileSync("app/layout.tsx", "utf8");
    assert.ok(layout.indexOf("themeBootstrapScript }}") < layout.indexOf("<body>"));
    assert.match(layout, /suppressHydrationWarning/);
    assert.match(readFileSync("app/workspace.tsx", "utf8"), /<ThemeSettings\s*\/>/);
  } finally { modules.close(); }
});

test("demo reset clears the appearance choice while preserving unrelated browser settings", () => {
  const values = new Map([[themeStorageKey, "dark"], ["unrelated", "keep"]]);
  const storage = { get length() { return values.size; }, key: index => [...values.keys()][index], removeItem: key => values.delete(key) };
  clearDemoBrowserData(storage);
  assert.equal(values.has(themeStorageKey), false); assert.equal(values.get("unrelated"), "keep");
});

function contrast(foreground, background) {
  const luminance = value => {
    const rgb = value.replace("#", "").match(/../g).map(channel => parseInt(channel, 16) / 255).map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
test("light text and disabled controls retain readable contrast", () => {
  const global = readFileSync("app/globals.css", "utf8"), theme = readFileSync("app/theme.css", "utf8");
  const muted = global.match(/--muted:(#[0-9a-f]{6});/)[1];
  const disabledText = theme.match(/color:var\(--disabled-text,(#[0-9a-f]{6})\)/)[1];
  const disabledBackground = theme.match(/background:var\(--disabled-bg,(#[0-9a-f]{6})\)/)[1];
  assert.ok(contrast(muted, "#ffffff") >= 4.5, "secondary text on white");
  assert.ok(contrast(disabledText, disabledBackground) >= 4.5, "disabled button labels");
});

test("dark surfaces, controls and status colours retain readable contrast", () => {
  const css = readFileSync("app/theme.css", "utf8");
  const palette = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/g)].map(([, name, value]) => [name, value]));
  palette["on-accent"] = "#ffffff";
  for (const [foreground, background] of [["body-text", "canvas"], ["ink", "paper"], ["muted", "surface-soft"], ["muted", "current-bg"], ["badge-text", "badge-bg"], ["accent", "paper"], ["on-accent", "primary-bg"], ["on-accent", "danger-fill"], ["positive-text", "surface-green"], ["warning-text", "warning-bg"], ["danger-text", "danger-bg"]]) {
    assert.ok(contrast(palette[foreground], palette[background]) >= 4.5, foreground + " on " + background);
  }
  for (const [, declarations] of css.matchAll(/(?:\[data-phase="[1-4]"\]|\.rating-tone-(?:green|amber|red|unknown))\s*\{([^}]+)\}/g)) {
    const values = Object.fromEntries([...declarations.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value]));
    const foreground = values.phase ?? values["rating-foreground"], background = values["phase-soft"] ?? values["rating-background"];
    assert.ok(contrast(foreground, background) >= 4.5, "phase/rating contrast");
  }
  assert.match(css, /color-scheme:dark/);
});
