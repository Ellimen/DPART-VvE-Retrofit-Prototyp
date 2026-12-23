import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { needsWelcome, onboardingStorageKey } from "../lib/onboarding.ts";
import { clearDemoBrowserData, projectStorageKey } from "../lib/demo-browser.ts";
import { uiModules } from "./helpers/render-ui.mjs";
import { workspaceTourSteps } from "../lib/workspace-tour.ts";

test("the introduction is shown once per browser, including browsers with existing preferences, and returns after demo reset", () => {
  const values = new Map([[projectStorageKey, JSON.stringify({ detail: "detailed", delivery: "manual", completed: ["2.1.1"] })], ["other-app", "keep"]]);
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], removeItem: key => values.delete(key) };
  const read = key => values.get(key) ?? null;
  assert.equal(needsWelcome(read), true);
  values.set(onboardingStorageKey, "complete");
  assert.equal(needsWelcome(read), false);
  values.set(onboardingStorageKey, "invalid");
  assert.equal(needsWelcome(read), true);
  assert.equal(needsWelcome(() => { throw Error("Storage blocked"); }), true);
  values.set(onboardingStorageKey, "complete");
  clearDemoBrowserData(storage);
  assert.equal(needsWelcome(read), true);
  assert.equal(values.get("other-app"), "keep");
});

test("welcome and settings share working choices without replacing completion progress", async () => {
  const modules = uiModules();
  try {
    const { InformationPreferences } = await modules.load("app/information-preferences.tsx");
    let preferences = { detail: "compact", delivery: "auto", completed: ["2.1.1"] };
    function findInputs(node) {
      if (!node || typeof node !== "object") return [];
      if (Array.isArray(node)) return node.flatMap(findInputs);
      return [...(node.type === "input" ? [node] : []), ...findInputs(node.props?.children)];
    }
    for (const prefix of ["welcome", "settings"]) {
      const inputs = findInputs(InformationPreferences({ value: preferences, prefix, onChange: patch => { preferences = { ...preferences, ...patch }; } }));
      assert.equal(inputs.some(input => input.props.name === prefix + "-detail"), false);
      inputs.filter(input => input.props.name === prefix + "-delivery")[1].props.onChange();
      assert.deepEqual(preferences, { detail: "compact", delivery: "manual", completed: ["2.1.1"] });
      const html = renderToStaticMarkup(h(InformationPreferences, { value: preferences, prefix, onChange() {} }));
      assert.equal((html.match(/checked=""/g) ?? []).length, 1);
      assert.doesNotMatch(html, /Quick view|Detailed view/);
    }
  } finally { modules.close(); }
});

test("welcome offers a tour or direct entry, and disabling suggestions keeps chat available", async () => {
  const modules = uiModules();
  try {
    const { WorkspaceWelcome, WorkspaceTour } = await modules.load("app/workspace-onboarding.tsx");
    const welcome = renderToStaticMarkup(h(WorkspaceWelcome, { value: { detail: "detailed", delivery: "manual" }, onChange() {}, onFinish() {} }));
    assert.match(welcome, /Get started without a tour/);
    assert.match(welcome, /Take a short tour/);
    assert.match(welcome, /at any time in <strong>Settings/);
    assert.match(welcome, /aria-labelledby="welcome-title"/);
    const tour = renderToStaticMarkup(h(WorkspaceTour, { view: "dashboard", onNavigate() {}, onFinish() {} }));
    assert.match(tour, /Skip tour/);
    assert.match(tour, /aria-describedby="tour-description"/);
    const { VveChat } = await modules.load("app/chat.tsx");
    const renderChat = showSuggestions => renderToStaticMarkup(h(VveChat, { hidden: false, showSuggestions }));
    assert.match(renderChat(true), /aria-label="Example questions"/);
    const noSuggestions = renderChat(false);
    assert.doesNotMatch(noSuggestions, /aria-label="Example questions"/);
    assert.match(noSuggestions, /id="chat-input"/);
    assert.match(noSuggestions, /Attach files/);
  } finally { modules.close(); }
});

test("the tour explains the top menu and shows the entry link before opening each main destination", async () => {
  assert.equal(workspaceTourSteps[0].target, '.top nav[aria-label="Main navigation"]');
  for (const view of ["workflow", "assessment", "chat"]) {
    const destination = workspaceTourSteps.findIndex(step => step.view === view);
    assert.ok(destination > 0);
    const entry = workspaceTourSteps[destination - 1];
    assert.notEqual(entry.view, view, "show the link on the previous page first");
    assert.ok(entry.target.includes('href="#' + view + '"'));
    assert.match(entry.nextLabel, /^Open /, "name the navigation action before changing pages");
  }
  const feasibilityEntry = workspaceTourSteps.find(step => step.id === "feasibility-link");
  assert.equal(feasibilityEntry.target, "#workflow .workflow-study-toggle");
  assert.match(feasibilityEntry.nextLabel, /^Expand /);
  const feasibilityList = workspaceTourSteps.find(step => step.id === "feasibility");
  assert.equal(feasibilityList.view, "workflow");
  assert.equal(feasibilityList.workflowStep, "2.1");
  assert.equal(feasibilityList.target, "#workflow .workflow-substeps");
  const modules = uiModules();
  try {
    const { WorkspaceTourCard } = await modules.load("app/workspace-onboarding.tsx");
    const callbacks = { onBack() {}, onNext() {}, onFinish() {} };
    const first = renderToStaticMarkup(h(WorkspaceTourCard, { ...callbacks, index: 0, step: workspaceTourSteps[0] }));
    for (const item of ["Dashboard", "Project workflow", "VvE chat"]) assert.ok(first.includes("<dt>" + item + "</dt>"));
    for (const [index, step] of workspaceTourSteps.entries()) {
      const html = renderToStaticMarkup(h(WorkspaceTourCard, { ...callbacks, index, step }));
      assert.ok(html.includes(index === workspaceTourSteps.length - 1 ? "Finish tour" : step.nextLabel));
    }
  } finally { modules.close(); }
});

test("settings can restart the tour but cannot reopen the first-visit introduction", async () => {
  const modules = uiModules();
  try {
    const { Workspace } = await modules.load("app/workspace.tsx");
    const html = renderToStaticMarkup(h(Workspace));
    assert.match(html, /Restart tour/);
    assert.doesNotMatch(html, /Open introduction|Revisit the welcome/);
    const { WorkspaceWelcome } = await modules.load("app/workspace-onboarding.tsx");
    const welcome = renderToStaticMarkup(h(WorkspaceWelcome, { value: { detail: "compact", delivery: "auto" }, onChange() {}, onFinish() {} }));
    assert.doesNotMatch(welcome, /restart this introduction/);
  } finally { modules.close(); }
});
