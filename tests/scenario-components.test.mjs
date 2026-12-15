import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { newScenario, emptyFeasibility } from "../lib/feasibility-model.ts";
import { createComponentMatcher } from "../lib/scenario-components.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-component-matches-")), previous = process.env.VVE_DATABASE_PATH;
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error("Unexpected network access in offline component tests."); };
let revision, index = 0;
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite");
  const db = openAssessmentDatabase();
  try { revision = db.save(newAssessment()).building.revision; } finally { db.close(); }
});
after(() => { globalThis.fetch = originalFetch; if (previous === undefined) delete process.env.VVE_DATABASE_PATH; else process.env.VVE_DATABASE_PATH = previous; rmSync(directory, { recursive: true, force: true }); });
const request = data => new Request("http://localhost/api/feasibility/components", { method: "POST", body: JSON.stringify({ title: "Roof insulation", measures: "Insulate the main roof with the planned roof repairs.", buildingRevision: revision, ...data }) });
const read = () => { const db = openAssessmentDatabase(); try { return db.read(); } finally { db.close(); } };
function handler(output, onCall = () => {}) {
  return createComponentMatcher({ fetcher: async (url, init) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:11434\/api\//);
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body); onCall(body);
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(typeof output === "function" ? output(body) : output) } });
  } });
}
test("a detailed unsaved scenario can match actual saved components without changing any record", async () => {
  const before = read();
  const post = handler({ matches: [{ id: "roof", reason: "The planned roof work can be combined with insulation." }], needsMoreDetail: false }, body => {
    const context = JSON.parse(body.messages[1].content);
    assert.equal(context.scenario.title, "Roof insulation");
    assert.ok(context.components.some(component => component.id === "roof"));
    assert.equal(body.think, false);
  });
  const result = await post(request());
  assert.equal(result.status, 200); assert.equal((await result.json()).matches[0].id, "roof");
  assert.deepEqual(read(), before);
});
test("a vague scenario asks for detail, and absent equipment cannot become an invented component", async () => {
  const vague = await handler({ matches: [], needsMoreDetail: true })(request({ measures: "Improve the building." }));
  assert.equal((await vague.json()).needsMoreDetail, true);
  const none = await handler({ matches: [], needsMoreDetail: false })(request({ title: "Heat pump", measures: "Replace the shared heating plant with a heat pump." }));
  assert.match((await none.json()).message, /No suitable recorded/);
  const invented = await handler({ matches: [{ id: "invented-heating", reason: "Not recorded" }], needsMoreDetail: false })(request());
  assert.equal(invented.status, 502);
});
test("matching rejects stale inventories, cross-site calls and changes during generation", async () => {
  assert.equal((await handler({})(request({ buildingRevision: revision + 1 }))).status, 409);
  const cross = request(); cross.headers.set("sec-fetch-site", "cross-site");
  assert.equal((await handler({})(cross)).status, 403);
  const changed = await handler({ matches: [], needsMoreDetail: false }, () => { const db = openAssessmentDatabase(); try { const a = db.read(); a.building.homes++; db.save(a); } finally { db.close(); } })(request());
  assert.equal(changed.status, 409);
});
test("large component inventories are checked in batches without dropping the later components", async () => {
  const db = openAssessmentDatabase();
  try {
    const a = db.read(), template = a.components[0];
    a.maintenance = []; a.notes = []; a.properties = [];
    a.components = Array.from({ length: 140 }, (_, i) => ({ ...template, id: "part-" + i, name: "Roof section " + i, notes: "Recorded technical detail. ".repeat(20) }));
    revision = db.save(a).building.revision;
  } finally { db.close(); }
  const seen = new Set(); let calls = 0;
  const result = await handler(body => {
    const parts = JSON.parse(body.messages[1].content).components; calls++;
    parts.forEach(part => seen.add(part.id));
    return { matches: parts.some(part => part.id === "part-139") ? [{ id: "part-139", reason: "This recorded roof section is in scope." }] : [], needsMoreDetail: false };
  })(request());
  assert.equal(result.status, 200); assert.equal(seen.size, 140); assert.ok(calls > 1);
  assert.equal((await result.json()).matches[0].id, "part-139");
});
test("the component selector starts folded and provides search, categories and the description warning", async () => {
  const modules = uiModules();
  try {
    const { ScenarioComponents } = await modules.load("app/scenario-components.tsx");
    const html = renderToStaticMarkup(h(ScenarioComponents, { scenario: { ...newScenario("draft"), measures: "Insulate the main roof." }, components: read().components, buildingRevision: revision, showAiSuggestions: true, onChange() {} }));
    assert.match(html, /Ask AI to find matching components/);
    assert.match(html, /Describe the measures and scope clearly/);
    assert.match(html, /type="search"/); assert.match(html, /All categories/);
    assert.ok(html.indexOf('Category<select') < html.indexOf('Search components<input'));
    assert.equal((html.match(/class="component-picker-category"/g) ?? []).length, 2);
    assert.match(html, /<legend><svg[\s\S]*?<\/svg>Roof/);
    assert.match(html, /<legend><svg[\s\S]*?<\/svg>Exterior/);
    assert.match(html, /<details class="component-picker-disclosure">/);
    assert.doesNotMatch(html, /<details class="component-picker-disclosure" open/);
  } finally { modules.close(); }
});

test("the actual scenario page follows the AI preference while keeping selected components visible", async () => {
  const assessment = read(), data = { ...emptyFeasibility(), scenarios: [{ ...newScenario("draft"), title: "Roof insulation", measures: "Insulate the main roof.", componentIds: ["roof"] }] };
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `export const useAssessment=()=>({record:${JSON.stringify(assessment)},dirty:false,assessmentComplete:true});`,
    [resolve("app/feasibility-state.tsx")]: `const data=${JSON.stringify(data)};export const useFeasibility=()=>({record:{data},draft:data,completed:[],dirty:false,saving:false,loading:false,error:"",message:"",setDraft(){},save(){},complete(){},discard(){},reload(){}});`,
  });
  try {
    const { Feasibility } = await modules.load("app/feasibility.tsx");
    for (const detail of ["compact", "detailed"]) for (const delivery of ["auto", "manual"]) {
      const html = renderToStaticMarkup(h(Feasibility, { view: "feasibility-2", state: { detail, delivery, completed: [] } }));
      if (delivery === "auto") assert.match(html, /Ask AI to find matching components/);
      else assert.doesNotMatch(html, /Ask AI|Describe the measures and scope clearly|component-match-actions/);
      assert.match(html, /aria-label="Selected components"/);
      assert.match(html, /class="technical-record-group selected-component-group"/);
      assert.match(html, /Change component selection/);
      assert.ok(html.indexOf('aria-label="Selected components"') < html.indexOf('<details class="component-picker-disclosure">'));
      assert.match(html, /class="is-selected"><input type="checkbox" checked=""/);
    }
  } finally { modules.close(); }
});
