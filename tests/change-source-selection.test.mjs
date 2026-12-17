import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeSources } from "../lib/chat-change-evidence.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { newScenario } from "../lib/feasibility-model.ts";
import { proposeFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { scenarioImportOptions } from "../lib/scenario-import.ts";

const directory = mkdtempSync(join(tmpdir(), "vve-source-selection-"));
let index = 0;
const oldId = "doc-" + "a".repeat(64), newId = "doc-" + "b".repeat(64);
const oldName = "AI_Sample_MJOP.pdf", newName = "Energy_Renovation_Scenarios.pdf";
const plan = "S0 Gas boiler renewal: gross budget EUR 98,050.\nS1 Hybrid heating: gross budget EUR 175,200.\nS2 Roof and hybrid: gross budget EUR 345,122.\nS3 Envelope and electric: gross budget EUR 604,802.";
const prices = Array.from({ length: 900 }, (_, i) => "Budget item " + i + ": EUR " + (1000000 + i) + ".").join("\n") + "\nRoof insulation gross budget EUR 9999999.";
const file = (id, name, text) => ({ documentId: id, name, text: text.slice(0, 2000), truncated: text.length > 2000 });
const history = () => [{ role: "user", content: "Use the MJOP.", attachments: [file(oldId, oldName, prices)] }, { role: "assistant", content: "The previous draft failed." }, { role: "user", content: "Sorry use that one. Define the scenarios.", attachments: [file(newId, newName, plan)] }];
const model = { model: "qwen3:30b", baseUrl: "http://127.0.0.1:11434", thinking: true };
const signal = () => new AbortController().signal;
beforeEach(() => {
  process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite");
  const building = openAssessmentDatabase(); try { building.save(newAssessment()); } finally { building.close(); }
  const db = openKnowledge(); try { db.put(oldId, oldName, prices, "document"); db.put(newId, newName, plan, "document"); } finally { db.close(); }
});
after(() => rmSync(directory, { recursive: true, force: true }));
const documents = rows => rows.filter(row => !row.id.startsWith("user-")).map(row => row.id);

test("a new attachment replaces the previous draft's document selection, even if retrieval and history contain the MJOP", () => {
  const retrieved = [{ id: oldId + "-pdf-page-10", title: oldName, text: prices.slice(0, 1000), kind: "document" }];
  assert.deepEqual(documents(changeSources(history(), retrieved, [oldId, newId])), [newId]);
  const db = openKnowledge(); try { assert.equal(db.get(oldId).text, prices); } finally { db.close(); }
});

test("follow-up changes keep the latest attachment group and can explicitly return to an earlier named file", () => {
  const messages = [...history(), { role: "user", content: "Now use the documented costs." }];
  assert.deepEqual(documents(changeSources(messages, [], [oldId, newId])), [newId]);
  messages.push({ role: "user", content: "Use " + oldName + " instead." });
  assert.deepEqual(documents(changeSources(messages, [], [oldId, newId])), [oldId]);
});

test("explicitly using both files preserves both selections and all their scenario identities", () => {
  const messages = history(); messages.at(-1).content = "Use both documents.";
  assert.deepEqual(new Set(documents(changeSources(messages, [], [oldId, newId]))), new Set([oldId, newId]));
  const sources = [
    { id: oldId, title: "First.pdf", text: "S0 Baseline\nS1 Heating", image: false, complete: true },
    { id: newId, title: "Second.pdf", text: "S2 Roof\nS3 Windows", image: false, complete: true },
  ];
  const db = openKnowledge(); try { db.put(oldId, "First.pdf", sources[0].text, "document"); db.put(newId, "Second.pdf", sources[1].text, "document"); } finally { db.close(); }
  assert.deepEqual(scenarioImportOptions(sources, [{ role: "user", content: "Use both documents.", attachments: [file(newId, "Second.pdf", sources[1].text)] }]).map(row => row.key), ["S0", "S1", "S2", "S3"]);
});

test("legacy inline attachments also respect the latest document and follow-ups", () => {
  const messages = [{ role: "user", content: "Old file", attachments: [{ name: "old.docx", text: "Old source", truncated: false }] }, { role: "user", content: "Use this one", attachments: [{ name: "new.docx", text: "New source", truncated: false }] }, { role: "user", content: "Apply its costs." }];
  assert.deepEqual(changeSources(messages).filter(row => !row.id.startsWith("user-")).map(row => row.text), ["New source"]);
});

test("the reported MJOP-then-scenario history reaches the planner with all four requested options", async () => {
  let calls = 0;
  const preview = await proposeFeasibilityChanges(model, history(), "feasibility-2", signal(), { evidence: { documentIds: [oldId, newId] }, fetcher: async (_, init) => {
    calls++;
    const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
    assert.deepEqual(documents(task.sources), [newId]);
    assert.deepEqual(task.expectedSourceOptions.map(row => row.key), ["S0", "S1", "S2", "S3"]);
    assert.ok(body.messages[1].content.length < 74000);
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes: task.expectedSourceOptions.map(row => ({ action: "addScenario", sourceOption: row.id, title: row.heading, measures: row.heading, componentIds: [] })) }) } });
  } });
  assert.equal(calls, 1);
  assert.equal(preview.changes.length, 4);
});

test("a dense numeric source trims the optional lookup rather than dropping the quoted document or rejecting the draft", async () => {
  const db = openFeasibilityDatabase(); try { const current = db.read(); current.data.scenarios = [{ ...newScenario("roof-option"), title: "Roof insulation", measures: "Insulate the roof." }]; db.save(current.revision, current.buildingRevision, current.data); } finally { db.close(); }
  const preview = await proposeFeasibilityChanges(model, [{ role: "user", content: "Use the roof cost from this PDF.", attachments: [file(oldId, oldName, prices)] }], "feasibility-4", signal(), { fetcher: async (_, init) => {
    const body = JSON.parse(init.body), task = JSON.parse(body.messages[1].content);
    assert.equal(task.figurePassagesComplete, false);
    assert.ok(body.messages[1].content.length < 74000);
    assert.ok(task.sources.find(row => row.id === oldId).text.includes("Roof insulation gross budget EUR 9999999."));
    return Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes: [{ action: "setScenario", id: task.study.scenarios[0].id, field: "costLow", value: 9999999, evidence: [{ field: "costLow", source: oldId, quote: "Roof insulation gross budget EUR 9999999." }] }] }) } });
  } });
  assert.equal(preview.changes.length, 1);
  assert.match(preview.changes[0].after, /9999999/);
});
