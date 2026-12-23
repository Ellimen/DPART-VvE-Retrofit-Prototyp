import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { proposeFeasibilityChanges, saveFeasibilityChanges, useFeasibilityPlanner } from "../lib/feasibility-changes.ts";
import { changePassages } from "../lib/chat-change-evidence.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines } from "../lib/chat-model.ts";

const directory = mkdtempSync(join(tmpdir(), "vve-planner-regression-"));
const previous = process.env.VVE_DATABASE_PATH;
let index = 0;
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite");
  const db = openAssessmentDatabase();
  try { db.save(newAssessment()); } finally { db.close(); }
});
after(() => {
  if (previous === undefined) delete process.env.VVE_DATABASE_PATH;
  else process.env.VVE_DATABASE_PATH = previous;
  rmSync(directory, { recursive: true, force: true });
});
const model = { model: "qwen3:14b", baseUrl: "http://127.0.0.1:11434", thinking: true };
const signal = () => new AbortController().signal;
const messages = content => [{ role: "user", content }];
const add = () => ({ action: "addScenario", title: "Roof insulation", measures: "Check insulation alongside planned roof repairs.", componentIds: ["roof"] });
const reply = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });
function study() { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } }

test("a reference to 1.3 stays in the current feasibility task, while explicit building edits still route correctly", () => {
  assert.equal(useFeasibilityPlanner(messages("Kannst du anhand der Daten aus 1.3 etwas erstellen?"), "feasibility-2"), true);
  assert.equal(useFeasibilityPlanner(messages("Use the uploaded plan from 1.3."), "feasibility-4"), true);
  assert.equal(useFeasibilityPlanner(messages("Change the energy label in 1.3 to A."), "feasibility-2"), false);
});

test("unsourced scenario drafts exclude initial estimates and repair an unsupported first plan without writes", async () => {
  const before = study();
  let calls = 0;
  const preview = await proposeFeasibilityChanges(model, messages("Create a scenario from 1.3."), "feasibility-2", signal(), {
    fetcher: async (_, init) => {
      const request = JSON.parse(init.body), task = JSON.parse(request.messages[1].content);
      assert.doesNotMatch(JSON.stringify(request.format), /"initial"/);
      assert.match(task.planningInstruction, /without initial estimates/);
      if (++calls === 1) return reply([{ ...add(), initial: { costLow: 120000 } }]);
      assert.match(task.correction, /costLow/);
      assert.deepEqual(study(), before);
      return reply([add()]);
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(study(), before);
  const saved = saveFeasibilityChanges(preview.id, [0]);
  assert.equal(saved.data.scenarios[0].costLow, null);
  assert.equal(saved.data.scenarios[0].savingsLow, null);
  assert.equal(saved.data.scenarios[0].technicalStatus, "Not checked");
});

test("document passage citations preserve exact source wording and point estimates need only one citation per pair", async () => {
  const original = "Fictional 2027 prices including VAT. Roof insulation: Total investment EUR 45000; annual savings 15000 kWh.";
  const user = [{ role: "user", content: "Import this scenario and its costs.", attachments: [{ name: "finance-plan.xlsx", text: original }] }];
  const before = study();
  const preview = await proposeFeasibilityChanges(model, user, "feasibility-2", signal(), {
    fetcher: async (_, init) => {
      const request = JSON.parse(init.body), task = JSON.parse(request.messages[1].content);
      const source = task.sources.find(source => source.title === "finance-plan.xlsx");
      const passage = source.text.match(/\[(p\d+)\]/)[1];
      assert.match(JSON.stringify(request.format), /"passage"/);
      assert.doesNotMatch(JSON.stringify(request.format), /"quote"/);
      return reply([{ ...add(), initial: { costLow: 45000, costHigh: 45000, savingsLow: 15000, savingsHigh: 15000 }, evidence: [{ field: "costLow", passage }, { field: "savingsLow", passage }] }]);
    },
  });
  assert.deepEqual(study(), before);
  assert.equal(preview.changes[0].quote, original);
  assert.equal(preview.changes[0].source, "finance-plan.xlsx");
  const saved = saveFeasibilityChanges(preview.id, [0]).data.scenarios[0];
  assert.equal(saved.costLow, 45000);
  assert.equal(saved.costHigh, 45000);
  assert.equal(saved.savingsHigh, 15000);
  assert.equal(saved.costBasis, "Total investment");
  assert.ok(saved.source.includes(original));
});

test("invalid passage IDs, unsupported ranges and money in energy fields still cannot produce a preview", async () => {
  const user = [{ role: "user", content: "Use this plan.", attachments: [{ name: "plan.docx", text: "Roof insulation: total investment EUR 45000." }] }];
  for (const mode of ["missing", "range", "unit"]) {
    const before = study(); let calls = 0;
    await assert.rejects(() => proposeFeasibilityChanges(model, user, "feasibility-2", signal(), {
      fetcher: async (_, init) => {
        calls++;
        const task = JSON.parse(JSON.parse(init.body).messages[1].content);
        const passage = task.sources.find(source => source.title === "plan.docx").text.match(/\[(p\d+)\]/)[1];
        const initial = mode === "unit" ? { savingsLow: 45000 } : mode === "range" ? { costLow: 45000, costHigh: 90000 } : { costLow: 45000 };
        const fields = mode === "unit" ? ["savingsLow"] : mode === "range" ? ["costLow", "costHigh"] : ["costLow"];
        return reply([{ ...add(), initial, evidence: fields.map(field => ({ field, passage: mode === "missing" ? "p9999" : passage })) }]);
      },
    }), /valid preview/);
    assert.equal(calls, 2);
    assert.deepEqual(study(), before);
  }
});

test("passage markers preserve all source text in bounded, verifiable blocks", () => {
  const text = Array.from({ length: 60 }, (_, index) => "Unique row " + index + " with budget EUR 45000 and annual energy 15000 kWh.\n").join("");
  const source = { id: "document", title: "table.pdf", text, image: false, complete: true };
  const result = changePassages([source]);
  assert.ok(result.passages.length > 1);
  assert.ok(result.passages.every(passage => passage.quote.length <= 800 && text.includes(passage.quote)));
  for (let offset = 0; offset < text.length; offset++) {
    assert.ok(result.passages.some(passage => {
      const start = text.indexOf(passage.quote, Math.max(0, offset - 800));
      return start >= 0 && start <= offset && start + passage.quote.length > offset;
    }) || /\s/.test(text[offset]));
  }
});

test("the chat exposes the validation reason after a failed correction instead of silently losing the action", async () => {
  let plans = 0;
  const handlers = createChatHandlers({ retrieve: () => [], fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion", "thinking"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body);
    if (!body.stream) { plans++; return reply([{ ...add(), initial: { costLow: 120000 } }]); }
    return new Response(JSON.stringify({ message: { content: "No values have been changed." }, done: true, done_reason: "stop" }) + "\n");
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: messages("Create a scenario from 1.3."), context: { mode: "step", view: "feasibility-2", detail: "compact" }, prepareChanges: true }) }));
  assert.equal(response.status, 200);
  const events = [];
  for await (const event of jsonLines(response.body)) events.push(event);
  const done = events.find(event => event.type === "done");
  assert.equal(plans, 2);
  assert.match(events.filter(event => event.type === "delta").map(event => event.text).join(""), /Missing support for costLow/);
  assert.equal(done.changeId, undefined);
  assert.equal(study().data.scenarios.length, 0);
});
