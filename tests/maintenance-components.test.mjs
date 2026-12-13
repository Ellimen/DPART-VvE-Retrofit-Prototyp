import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument } from "pdf-lib";
import { emptyAssessment } from "../lib/assessment-model.ts";
import { parseMjopExtraction } from "../lib/mjop-schema.ts";
import { resolveMaintenanceComponents } from "../lib/mjop-components.ts";
import { applyMjopImport, importCandidates, toggleImportCandidate } from "../lib/mjop-import.ts";
import { componentGroup } from "../lib/assessment-groups.ts";
import { createMjopImportHandlers } from "../lib/mjop-service.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const empty = () => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
const work = (name, kind = "Other", location = "") => ({ componentKey: null, componentIdentity: { name, kind, location }, action: "Replace " + name, year: 2030, cost: 1000, costBasis: "Unspecified", cycleYears: null, page: 1, quote: `${name} ${location} replacement 2030 1000`.trim() });
const preview = extraction => ({ extraction, document: { filename: "plan.pdf", sha256: "b".repeat(64), pageCount: 1 }, model: "test", createdAt: "" });
const component = (key, name, location = "") => ({ key, name, kind: "Other", location, areaM2: null, condition: null, insulation: "", notes: "", page: 1, quote: `${name} ${location}`.trim() });

test("maintenance identifies physical components across categories, reuses them and preserves unknown facts", () => {
  const raw = empty();
  raw.maintenance = [work("Central boiler", "Heating"), work("Passenger lift"), work("Exterior doors"), work("Garden paving"), work("Foundation beams"), work("Extract fans", "Ventilation")];
  raw.maintenance.push({ ...work("Central boiler", "Heating"), action: "Inspect Central boiler", year: 2028 });
  const before = structuredClone(raw), resolved = resolveMaintenanceComponents(parseMjopExtraction(raw, 1));
  assert.equal(resolved.components.length, 6);
  assert.equal(resolved.maintenance[0].componentKey, resolved.maintenance.at(-1).componentKey);
  for (const component of resolved.components) {
    assert.equal(component.areaM2, null); assert.equal(component.condition, null);
    assert.equal(component.insulation, ""); assert.equal(component.page, 1);
    assert.ok(component.quote.includes(component.name));
  }
  const current = emptyAssessment(), p = preview(resolved), rows = importCandidates(current, p);
  const imported = applyMjopImport(current, p, rows.filter(row => row.section === "Maintenance").map(row => row.id));
  assert.equal(imported.components.length, 6);
  assert.ok(imported.maintenance.every(row => imported.components.some(component => component.id === row.componentId)));
  assert.deepEqual(imported.components.map(componentGroup), ["installations", "installations", "exterior", "grounds", "structure", "installations"]);
  imported.components[0].kind = "Other";
  assert.equal(applyMjopImport(imported, p, rows.map(row => row.id)).components.length, 6);
  assert.deepEqual(raw, before); assert.equal(current.components.length, 0);
});

test("identity evidence and location ambiguity prevent guessed components or category-only links", () => {
  const raw = empty(); raw.components = [component("lift-a", "Passenger lift", "A"), component("lift-b", "Passenger lift", "B")];
  raw.maintenance = [work("Passenger lift"), { ...work("Imaginary equipment"), quote: "General inspection" }, work("Installations"), { ...work("Roof covering"), componentIdentity: null, action: "General building inspection", quote: "General building inspection" }];
  const result = resolveMaintenanceComponents(parseMjopExtraction(raw, 1));
  assert.equal(result.components.length, 2); assert.ok(result.maintenance.every(row => row.componentKey === null));
  const exact = empty(); exact.components = [component("lift", "Passenger lift", "A")]; exact.maintenance = [work("Passenger lift", "Other", "A")];
  assert.equal(resolveMaintenanceComponents(exact).maintenance[0].componentKey, "lift");
  exact.maintenance[0].componentIdentity = null;
  assert.equal(resolveMaintenanceComponents(exact).maintenance[0].componentKey, "lift", "older responses can reuse an unambiguous exact source name/location");
});

test("selection includes required components and deselecting a component also deselects dependent proposals", () => {
  const e = resolveMaintenanceComponents({ ...empty(), maintenance: [work("Passenger lift")] });
  const p = preview(e), current = emptyAssessment(), candidates = importCandidates(current, p);
  const checked = toggleImportCandidate([], candidates, "maintenance-0", true);
  assert.deepEqual(new Set(checked), new Set(["maintenance-0", "components-0"]));
  assert.deepEqual(toggleImportCandidate(checked, candidates, "components-0", false), []);
  assert.match(candidates.find(row => row.id === "maintenance-0").proposed, /Passenger lift/);
  const saved = applyMjopImport(current, p, checked);
  saved.components[0].kind = "Other";
  const imported = applyMjopImport(saved, p, ["maintenance-0"]);
  assert.equal(imported.components.length, 1); assert.equal(imported.maintenance.length, 1);
});

test("both PDF providers return linked proposals for elements named only in maintenance", async () => {
  const data = { ...empty(), maintenance: [work("Passenger lift"), work("Central boiler", "Heating"), work("Garden paving")] };
  const pdf = await PDFDocument.create(); pdf.addPage().drawText(data.maintenance.map(row => row.quote).join("\n"), { x: 30, y: 700, size: 12 });
  for (const provider of ["ollama", "openai"]) {
    const handlers = createMjopImportHandlers({ provider, apiKey: "test", fetcher: async (url, init) => {
      if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen3.context_length": 40960 } });
      const request = JSON.parse(init.body);
      const instructions = provider === "openai" ? request.instructions : request.messages[0].content;
      assert.match(instructions, /not a heating-only rule/); assert.match(instructions, /componentIdentity/);
      if (provider === "openai") return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(data) }] }] });
      return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify(data) } });
    } });
    const body = new FormData(); body.append("file", new File([await pdf.save()], "plan.pdf", { type: "application/pdf" }));
    const response = await handlers.POST(new Request("http://localhost/api/mjop-import", { method: "POST", body }));
    assert.equal(response.status, 200, await response.clone().text());
    const p = await response.json();
    assert.equal(p.extraction.components.length, 3);
    assert.ok(p.extraction.maintenance.every(row => p.extraction.components.some(component => component.key === row.componentKey)));
  }
});

test("maintenance selectors show relevant category components and keep the current link visible", async () => {
  const base = { name: "", kind: "Other", location: "", areaM2: null, condition: null, insulation: "", source: "", notes: "", status: "To check" };
  const components = [{ ...base, id: "lift", name: "Passenger lift", group: "installations" }, { ...base, id: "boiler", name: "Central boiler", kind: "Heating" }, { ...base, id: "roof", name: "Roof covering", kind: "Roof" }];
  const modules = uiModules();
  try {
    const { ComponentSelect } = await modules.load("app/assessment.tsx");
    const html = renderToStaticMarkup(h(ComponentSelect, { components, value: "", group: "installations", onChange() {} }));
    assert.match(html, /Passenger lift/); assert.match(html, /Central boiler/); assert.doesNotMatch(html, /Roof covering/);
    assert.match(html, /Installations components/); assert.match(html, /Show all components/);
    const current = renderToStaticMarkup(h(ComponentSelect, { components, value: "roof", group: "installations", onChange() {} }));
    assert.match(current, /value="roof" selected=""/);
    const all = renderToStaticMarkup(h(ComponentSelect, { components, value: "", onChange() {} }));
    assert.match(all, /Roof covering/); assert.match(all, /Passenger lift/);
  } finally { modules.close(); }
});
