import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newAssessment } from "../lib/assessment-model.ts";
import { maintenanceByYear } from "../lib/building-summary.ts";
import { emptyFeasibility, newScenario, feasibilityTaskStatus } from "../lib/feasibility-model.ts";
import { chatStorageKey, stepChatStorageKey, readChatState } from "../lib/chat-model.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { uiModules } from "./helpers/render-ui.mjs";

test("the summary keeps each component's work and unknowns together and hides sources in Quick view", async () => {
  const record = newAssessment();
  record.components = [record.components[0], { ...record.components[1], id: "garden", name: "Garden", group: "grounds", notes: "Check the garden fence.", source: "GARDEN-SOURCE" }];
  record.maintenance = [
    { ...record.maintenance[0], id: "old", action: "Past roof work", year: 2020, source: "ROOF-SOURCE" },
    { ...record.maintenance[0], id: "now", action: "This year's roof work", year: 2026 },
    { ...record.maintenance[0], id: "later", componentId: "garden", action: "Garden fence", year: 2028 },
    { ...record.maintenance[0], id: "unknown", componentId: "garden", action: "Garden survey", year: null },
    { ...record.maintenance[0], id: "general", componentId: "", action: "General work", year: 2027 },
  ];
  const grouped = maintenanceByYear(record.maintenance, 2026);
  assert.deepEqual(grouped.past.map(row => row.id), ["old"]);
  assert.deepEqual(grouped.upcoming.map(row => row.id), ["now", "general", "later"]);
  assert.deepEqual(grouped.undated.map(row => row.id), ["unknown"]);
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,dirty:false,reload(){}});` });
  try {
    const { BuildingSummary } = await modules.load("app/building-summary.tsx");
    const quick = renderToStaticMarkup(h(BuildingSummary, { detail: "compact", year: 2026, initialSection: "components", initialGroup: "all" }));
    const detailed = renderToStaticMarkup(h(BuildingSummary, { detail: "detailed", year: 2026, initialSection: "components", initialGroup: "all" }));
    const articles = quick.split(/<(?:details|article) class="summary-component"[^>]*>/).slice(1);
    assert.equal(articles.length, 3);
    assert.doesNotMatch(articles[0], /Past roof work|Past planned work/); assert.match(articles[0], /This year/); assert.doesNotMatch(articles[0], /Garden fence/);
    assert.match(articles[1], /Garden fence/); assert.match(articles[1], /Condition score is unknown/); assert.doesNotMatch(articles[1], /Garden survey/);
    assert.match(articles[2], /General work/);
    assert.doesNotMatch(quick, /ROOF-SOURCE|GARDEN-SOURCE|Missing information and open checks|Review the saved record from|completed work/i);
    assert.match(detailed, /ROOF-SOURCE/); assert.match(detailed, /GARDEN-SOURCE/);
    assert.match(detailed, /Past roof work|Past planned work/); assert.match(detailed, /Garden survey/);
    assert.match(quick, /aria-pressed="true">From 2026 onwards/);
    assert.match(detailed, /aria-pressed="true">All recorded maintenance/);
    for (const html of [quick, detailed]) assert.doesNotMatch(html, /A past (?:planned )?year does not confirm/);
    assert.doesNotMatch(detailed, /<details[^>]*\sopen(?:[=>\s])/);
  } finally { modules.close(); }
});

test("upcoming-only summary excludes past-only, undated-only and empty components", async () => {
  const record = newAssessment(), base = record.components[0], work = record.maintenance[0];
  record.components = [
    { ...base, id: "current", name: "Current component" },
    { ...base, id: "past", name: "Past-only component" },
    { ...base, id: "undated", name: "Undated-only component" },
    { ...base, id: "empty", name: "Empty component" },
  ];
  record.maintenance = [
    { ...work, id: "current-work", componentId: "current", year: 2026, action: "Current-year work" },
    { ...work, id: "past-work", componentId: "past", year: 2025, action: "Earlier work" },
    { ...work, id: "undated-work", componentId: "undated", year: null, action: "Undated work" },
  ];
  const modules = uiModules({ [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(record)},loading:false,dirty:false,reload(){}});` });
  try {
    const { BuildingSummary } = await modules.load("app/building-summary.tsx");
    const quick = renderToStaticMarkup(h(BuildingSummary, { detail: "compact", year: 2026, initialSection: "components", initialGroup: "all" }));
    const detailed = renderToStaticMarkup(h(BuildingSummary, { detail: "detailed", year: 2026, initialSection: "components", initialGroup: "all" }));
    assert.match(quick, /Current component/); assert.match(quick, /Current-year work/);
    assert.doesNotMatch(quick, /Past-only component|Undated-only component|Empty component|Earlier work|Undated work/);
    assert.match(detailed, /Past-only component/); assert.match(detailed, /Undated-only component/); assert.match(detailed, /Empty component/);
    const emptyCategory = renderToStaticMarkup(h(BuildingSummary, { year: 2026, initialSection: "components", initialGroup: "grounds" }));
    assert.match(emptyCategory, /No work is planned in this category from 2026 onwards/);
    const { UpcomingWorkFilter } = await modules.load("app/upcoming-work-filter.tsx");
    let toggled = 0;
    const filter = UpcomingWorkFilter({ active: true, year: 2026, onToggle: () => { toggled++; } });
    const buttons = filter.props.children[1].props.children[0].props.children;
    assert.equal(buttons[0].props["aria-pressed"], false); assert.equal(buttons[1].props["aria-pressed"], true);
    buttons[0].props.onClick(); assert.equal(toggled, 1);
    buttons[1].props.onClick(); assert.equal(toggled, 1);
  } finally { modules.close(); }
});

test("feasibility guidance explains data entry, saving, prerequisites and explicit completion", () => {
  const data = emptyFeasibility(), step = "2.1.2";
  const state = { completed: [], dirty: false, assessmentComplete: true };
  assert.match(feasibilityTaskStatus(data, step, undefined, state), /document.*Upload.*or create a scenario/);
  assert.match(feasibilityTaskStatus(data, step, undefined, { ...state, buildingDirty: true }), /Save or discard.*1.3/);
  data.scenarios = ["Roof"].map((title, i) => ({ ...newScenario("option-" + i), title, measures: "Insulate the shared surfaces." }));
  assert.match(feasibilityTaskStatus(data, step, undefined, { ...state, dirty: true }), /Save feasibility data.*Complete 2.1.2/);
  assert.match(feasibilityTaskStatus(data, step, undefined, state), /Complete 2.1.1 first/);
  assert.match(feasibilityTaskStatus(data, step, undefined, { ...state, completed: ["2.1.1"] }), /Choose Complete 2.1.2/);
  assert.match(feasibilityTaskStatus(data, step, undefined, { ...state, completed: ["2.1.1", step] }), /No to-dos open/);
});

test("all substeps omit the repeated task menu and bottom checklist; only Detailed view explains each stage", async () => {
  const data = emptyFeasibility();
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(newAssessment())},dirty:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `export const useFeasibility=()=>({draft:${JSON.stringify(data)},completed:[],dirty:false,saving:false,loading:false,save(){},complete(){}});`,
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    for (const detail of ["compact", "detailed"]) {
      const state = { completed: [], detail, delivery: "auto" };
      const overview = renderToStaticMarkup(h(Feasibility, { view: "feasibility", state }));
      assert.equal((overview.match(/How to do it/g) ?? []).length, detail === "detailed" ? 5 : 0);
      for (let i = 1; i <= 5; i++) {
        const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-" + i, state }));
        assert.doesNotMatch(html, /aria-label="Feasibility steps"|Before completing|feasibility-side/);
        if (i === 1) {
          assert.ok(html.indexOf("Saved building summary") < html.indexOf("Confirm your review"));
          assert.ok(html.indexOf("I reviewed the saved building") < html.indexOf("Update building information in 1.3"));
          assert.match(html, /Need to correct building information/);
          assert.doesNotMatch(html, /Review the saved record from/);
        }
      }
    }
  } finally { modules.close(); }
});

test("step chat storage and accessible controls are separate from the general chat and other steps", async () => {
  const keys = [chatStorageKey, stepChatStorageKey("assessment"), stepChatStorageKey("feasibility-1"), stepChatStorageKey("feasibility-2")];
  assert.equal(new Set(keys).size, 4);
  const store = new Map([[chatStorageKey, JSON.stringify({ active: "general", threads: [{ id: "general", title: "General", messages: [{ id: "m", role: "user", content: "Old general topic" }] }] })]]);
  assert.equal(readChatState(store.get(stepChatStorageKey("feasibility-2"))).threads[0].messages.length, 0);
  assert.equal(readChatState(store.get(chatStorageKey)).threads[0].messages[0].content, "Old general topic");
  const modules = uiModules();
  try {
    const { VveChat } = await modules.load("app/chat.tsx");
    const general = renderToStaticMarkup(h(VveChat, { hidden: true }));
    const step = renderToStaticMarkup(h(VveChat, { mode: "step", inline: true, hidden: false, expanded: false, view: "feasibility-2" }));
    const generalIds = [...general.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    const stepIds = [...step.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.ok(stepIds.every(id => !generalIds.includes(id)));
    assert.match(step, /id="step-chat-log"[^>]*hidden/);
    assert.doesNotMatch(step, /Open full chat/);
  } finally { modules.close(); }
});

test("a vague step-chat follow-up is anchored to the current task and does not use or create general memories", async () => {
  let prompt, query, remembered = 0;
  const handlers = createChatHandlers({
    retrieve: text => { query = text; return [{ id: "building", title: "Saved record", text: "Building facts", kind: "building" }, { id: "old", title: "Old general memory", text: "UNRELATED GENERAL TOPIC", kind: "memory" }]; },
    remember: async () => { remembered++; },
    fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
      prompt = JSON.parse(init.body);
      return new Response(JSON.stringify({ message: { content: "Describe a second scenario and save it." }, done: true, done_reason: "stop" }) + "\n");
    },
  });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({
    messages: [{ role: "user", content: "What does that mean?" }],
    context: { mode: "step", view: "feasibility-2", detail: "compact", currentTodo: "Define at least one scenario." },
  }) }));
  assert.equal(response.status, 200); await response.text();
  assert.match(query, /2.1.2.*Define at least one scenario/);
  assert.match(prompt.messages[0].content, /CURRENT STEP TASK:.*Define at least one scenario/);
  assert.match(prompt.messages[0].content, /current task takes precedence/);
  assert.doesNotMatch(prompt.messages[0].content, /UNRELATED GENERAL TOPIC/);
  assert.match(prompt.messages.at(-1).content, /^What does that mean\?/);
  assert.equal(remembered, 0);
});

test("overview step chats keep their own screen context rather than defaulting to assessment", async () => {
  for (const [view, title] of [["workflow", "Project workflow"], ["feasibility", "2.1 Study feasibility"]]) {
    let prompt;
    const handlers = createChatHandlers({ retrieve: () => [], fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
      prompt = JSON.parse(init.body).messages[0].content;
      return new Response(JSON.stringify({ message: { content: "Review the next unfinished step." }, done: true, done_reason: "stop" }) + "\n");
    } });
    const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "What should I consider?" }], context: { mode: "step", view, detail: "compact", currentTodo: "Review the next unfinished step." } }) }));
    assert.equal(response.status, 200); await response.text();
    const task = JSON.parse(prompt.match(/CURRENT STEP TASK: ([^\n]+)/)[1]);
    assert.equal(task.step, title);
    assert.equal(task.task, "Review the next unfinished step.");
    assert.notEqual(stepChatStorageKey(view), chatStorageKey);
  }
});
