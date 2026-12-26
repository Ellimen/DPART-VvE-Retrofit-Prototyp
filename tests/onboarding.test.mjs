import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { needsWelcome, onboardingStorageKey, resetWelcome, workspaceOnboardingEnabled } from "../lib/onboarding.ts";
import { clearDemoBrowserData, projectStorageKey } from "../lib/demo-browser.ts";
import { uiModules } from "./helpers/render-ui.mjs";
import { workspaceTourSteps } from "../lib/workspace-tour.ts";
import { projectKey } from "../lib/project.ts";
import { taskIntroductionStorageKey, taskIntroductionSessionKey } from "../lib/task-introduction.ts";
import { chatStorageKey } from "../lib/chat-model.ts";

test("the welcome stays paused by default and retains once-per-browser behavior when re-enabled", () => {
  const values = new Map([[projectStorageKey, JSON.stringify({ detail: "detailed", delivery: "manual", completed: ["2.1.1"] })], ["other-app", "keep"]]);
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], removeItem: key => values.delete(key) };
  const read = key => values.get(key) ?? null;
  assert.equal(workspaceOnboardingEnabled, false);
  assert.equal(needsWelcome(read), false, "new visits must not show the paused introduction");
  assert.equal(needsWelcome(() => { throw Error("Storage blocked"); }), false);
  assert.equal(needsWelcome(read, true), true);
  values.set(onboardingStorageKey, "complete");
  assert.equal(needsWelcome(read, true), false);
  values.set(onboardingStorageKey, "invalid");
  assert.equal(needsWelcome(read, true), true);
  assert.equal(needsWelcome(() => { throw Error("Storage blocked"); }, true), true);
  values.set(onboardingStorageKey, "complete");
  clearDemoBrowserData(storage);
  assert.equal(needsWelcome(read, true), true);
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

test("the short welcome offers direct entry or an optional tour, and disabling suggestions keeps chat available", async () => {
  const modules = uiModules();
  try {
    const { WorkspaceWelcome, WorkspaceTour } = await modules.load("app/workspace-onboarding.tsx");
    const welcome = renderToStaticMarkup(h(WorkspaceWelcome, { value: { detail: "detailed", delivery: "manual" }, onChange() {}, onFinish() {} }));
    assert.match(welcome, /Understood — get started/);
    assert.match(welcome, /Take an optional tour/);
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

test("settings hide the paused introduction, tour and participant reset while their content is retained", async () => {
  const modules = uiModules();
  try {
    const { Workspace } = await modules.load("app/workspace.tsx");
    const html = renderToStaticMarkup(h(Workspace));
    assert.doesNotMatch(html, /Introduction and tour|Restart tour|View introduction|Reset introduction for next participant|Prepare for the next participant/);
    assert.doesNotMatch(html, /class="workspace-welcome"|class="workspace-tour"/);
    assert.match(html, /Would you like AI suggestions/);
    const { WorkspaceWelcome } = await modules.load("app/workspace-onboarding.tsx");
    const welcome = renderToStaticMarkup(h(WorkspaceWelcome, { value: { detail: "compact", delivery: "auto" }, onChange() {}, onFinish() {} }));
    assert.match(welcome, /revisit this introduction/);
  } finally { modules.close(); }
});

test("resetting the welcome prepares another participant without clearing prepared project data, preferences or task guides", () => {
  const values = new Map([
    [onboardingStorageKey, "complete"],
    [projectStorageKey, JSON.stringify({ delivery: "manual", completed: ["1.3"] })],
    [projectKey("validation", taskIntroductionStorageKey), '["1.3"]'],
    [projectKey("validation", taskIntroductionSessionKey), '["1.3"]'],
    [projectKey("validation", chatStorageKey), "saved chat"],
    ["another-app", "keep"],
  ]);
  const expected = [...values].filter(([key]) => key !== onboardingStorageKey);
  const removed = [];
  const storage = { removeItem: key => { removed.push(key); values.delete(key); } };
  const read = key => values.get(key) ?? null;
  assert.equal(needsWelcome(read, true), false);
  resetWelcome(storage);
  assert.deepEqual(removed, [onboardingStorageKey]);
  assert.equal(needsWelcome(read), false, "a pending reset must not bypass the pause");
  assert.equal(needsWelcome(read, true), true, "a reset is retained for later reactivation");
  assert.deepEqual([...values], expected, "completed 1.3, chats, preferences and task-specific introductions are retained");
  values.set(onboardingStorageKey, "complete");
  assert.equal(needsWelcome(read, true), false, "finishing the introduction remembers the participant's visit");
  resetWelcome(storage);
  assert.equal(needsWelcome(read, true), true, "the researcher can prepare the same browser for another participant");
  assert.throws(() => resetWelcome({ removeItem() { throw Error("Storage blocked"); } }), /Storage blocked/, "failed resets must not be reported as ready");
});

test("the quick introduction explains the timeline, current to-do and the difference between saving and completing", async () => {
  const modules = uiModules();
  try {
    const { WorkspaceWelcome } = await modules.load("app/workspace-onboarding.tsx");
    const html = renderToStaticMarkup(h(WorkspaceWelcome, { value: { delivery: "auto" }, onChange() {}, onFinish() {} }));
    const guide = html.match(/<ol class="welcome-guide"[^>]*>([\s\S]*?)<\/ol>/)[1];
    assert.equal((guide.match(/<li>/g) ?? []).length, 3);
    for (const phrase of ["Use the project timeline", "previous, current and next task", "Follow the Current to-do", "Review, save and complete", "Save only if you change something", "Saving alone does not complete it"]) assert.ok(html.includes(phrase), phrase);
    assert.match(html, /building record \(1\.3\) is already prepared and completed, continue with the next open task/);
    assert.match(html, /You do not need to fill it in again/);
    assert.match(html, /<details class="welcome-options"><summary>AI assistance options \(optional\)<\/summary>/);
    assert.doesNotMatch(html, /<details class="welcome-options" open/);
    assert.equal((guide.match(/<svg /g) ?? []).length, 3);
  } finally { modules.close(); }
});
