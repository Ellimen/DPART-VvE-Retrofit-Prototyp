import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { ownerDecisionText, hasDecisionNavigation } from "../lib/decision-text.ts";
import { emptyFeasibility, newScenario, scenarioSelectionPatch } from "../lib/feasibility-model.ts";
import { decisionBriefText } from "../lib/feasibility-brief.ts";
import { decisionWord } from "../lib/decision-word.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { openAssessmentDatabase } from "../lib/assessment-db.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { proposeFeasibilityChanges, saveFeasibilityChanges } from "../lib/feasibility-changes.ts";
import { stepPrompts } from "../lib/step-prompts.ts";

const directory = mkdtempSync(join(tmpdir(), "vve-decision-text-")); let index = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++index + ".sqlite"); });
after(() => rmSync(directory, { recursive: true, force: true }));

const reason = "Idea 1 (Solar panels) generates approximately 6,100 kWh/year of electricity (p3), with an additional investment of EUR 14,000-20,000 (p3). Idea 2 (Hybrid heat pump) reduces gas use by 6,000-8,000 m³/year (p5) with an additional investment of EUR 57,000-87,000 (p5). Both scenarios require specialist checks (p4, p5).";
const questions = [
  "1. Can the roof support solar panels? (Refer to component 'Roof' in 1.3 and maintenance plan for 2028.)",
  "2. Are the gas boilers compatible with the heat pump? (Refer to component 'Gas heating' in 1.3 and maintenance plan for 2030.)",
  "3. How can the heat pump be integrated with hot water? (Refer to component 'Gas heating' in 1.3.)",
].join("\n");
const cleanQuestions = "1. Can the roof support solar panels?\n2. Are the gas boilers compatible with the heat pump?\n3. How can the heat pump be integrated with hot water?";
function studyData() {
  return { ...emptyFeasibility(), reviewed: true, scenarios: [
    { ...newScenario("solar"), title: "Solar panels", measures: "Install solar panels on the shared roof.", componentIds: ["roof"], source: "PRIVATE evidence (p3) and reference to 1.3" },
    { ...newScenario("heat"), title: "Hybrid heat pump", measures: "Investigate a hybrid heat pump.", source: "PRIVATE evidence (p5)" },
  ], ...scenarioSelectionPatch(["solar", "heat"]), decisionReason: "", decisionQuestions: "" };
}
function seed() {
  const building = openAssessmentDatabase();
  try { const data = newAssessment(); data.building.address = "Teststraat 1"; building.save(data); } finally { building.close(); }
  const study = openFeasibilityDatabase(); try { const current = study.read(); return study.save(current.revision, current.buildingRevision, studyData()); } finally { study.close(); }
}
function savedStudy() { const db = openFeasibilityDatabase(); try { return db.read(); } finally { db.close(); } }
const model = { model: "qwen3:30b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const response = changes => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested: true, changes }) } });

test("reader text drops passage markers and navigation notes while retaining estimates and technical qualifiers", () => {
  const cleaned = ownerDecisionText(reason);
  assert.doesNotMatch(cleaned, /\bp[345]\b/);
  for (const fact of ["6,100 kWh/year", "EUR 14,000-20,000", "6,000-8,000 m³/year", "EUR 57,000-87,000", "(Solar panels)", "specialist checks"]) assert.ok(cleaned.includes(fact));
  assert.equal(ownerDecisionText(questions), cleanQuestions);
  const qualified = "Costs EUR 20,000 (including VAT); U-value 1.3 W/m²K (estimated), COP 3.2, and roof work in 2028 (subject to structural checks).";
  assert.equal(ownerDecisionText(qualified), qualified);
  assert.equal(hasDecisionNavigation(qualified), false);
  assert.equal(ownerDecisionText("Review the roof (maintenance in 2028; see step 1.3)."), "Review the roof (maintenance in 2028).");
  assert.equal(ownerDecisionText("Scope [p0] and estimates (p2-p4) remain uncertain (p3; p5)."), "Scope and estimates remain uncertain.");
  assert.equal(ownerDecisionText(cleaned), cleaned, "cleanup remains stable on repeated preview/export");
});

test("existing saved fields render and export cleanly without modifying records or evidence", () => {
  const data = { ...studyData(), decisionReason: reason, decisionQuestions: questions };
  data.scenarios[0].specialistCheck = "Check structural capacity (p4).";
  data.scenarios[0].estimateNote = "Budget remains preliminary (including VAT).";
  const before = structuredClone(data);
  const text = decisionBriefText(newAssessment(), data);
  const xml = strFromU8(unzipSync(decisionWord(newAssessment(), data))["word/document.xml"]);
  for (const output of [text, xml]) {
    assert.doesNotMatch(output, /\(p[345]|Refer to component|PRIVATE evidence/);
    assert.match(output, /6,100 kWh\/year/); assert.match(output, /57,000-87,000/);
    assert.match(output, /including VAT/); assert.match(output, /Can the roof support solar panels\?/);
  }
  assert.deepEqual(data, before);
});

test("AI decision drafts are cleaned before preview and save while their verifiable evidence stays intact", async () => {
  const before = seed();
  const quote = "Source passage p3: solar output 6,100 kWh/year. Investment EUR 14,000-20,000. Roof checks remain necessary.";
  const changes = [{ action: "setStudy", field: "decisionReason", value: reason }, { action: "setStudy", field: "decisionQuestions", value: questions }].map(op => ({ ...op, evidence: [{ field: "scenario", source: "attachment-0", quote }] }));
  const messages = [{ role: "user", content: "Draft my reason and meeting questions for the selected scenarios.", attachments: [{ name: "Scenario ideas.pdf", text: quote, truncated: false }] }];
  const preview = await proposeFeasibilityChanges(model, messages, "feasibility-5", new AbortController().signal, { fetcher: async (_url, init) => {
    const request = JSON.parse(init.body); assert.match(request.messages[0].content, /stand-alone text for VvE members/);
    return response(changes);
  } });
  assert.equal(preview.changes[0].after, ownerDecisionText(reason));
  assert.equal(preview.changes[1].after, cleanQuestions);
  assert.equal(preview.changes[0].quote, quote, "the evidence quotation must never be sanitised");
  assert.deepEqual(savedStudy(), before, "a preview cannot edit saved fields");
  const saved = saveFeasibilityChanges(preview.id, [0, 1]);
  assert.equal(saved.data.decisionReason, ownerDecisionText(reason)); assert.equal(saved.data.decisionQuestions, cleanQuestions);
  assert.deepEqual(saved.data.scenarios, before.data.scenarios);
  assert.deepEqual(saved.data.selectedScenarioIds, ["solar", "heat"]); assert.deepEqual(saved.completed, []);
});

test("older pending review operations receive the same cleanup when accepted", async () => {
  seed();
  const preview = await proposeFeasibilityChanges(model, [{ role: "user", content: "Draft the reason." }], "feasibility-5", new AbortController().signal, { fetcher: async () => response([{ action: "setStudy", field: "decisionReason", value: "Review these options further." }]) });
  const knowledge = openKnowledge();
  try { const item = knowledge.get(preview.id), old = JSON.parse(item.text); old.operations[0].value = reason; knowledge.put(preview.id, item.title, JSON.stringify(old), "change"); }
  finally { knowledge.close(); }
  assert.equal(saveFeasibilityChanges(preview.id, [0]).data.decisionReason, ownerDecisionText(reason));
});

test("unresolved prose directions are rewritten through a corrected proposal, with no intermediate save", async () => {
  seed(); let calls = 0;
  const preview = await proposeFeasibilityChanges(model, [{ role: "user", content: "Draft meeting questions." }], "feasibility-5", new AbortController().signal, { fetcher: async () => response([{ action: "setStudy", field: "decisionQuestions", value: ++calls === 1 ? "Review step 1.3 before proceeding." : "Can installation be coordinated with the planned roof maintenance in 2028?" }]) });
  assert.equal(calls, 2);
  assert.match(preview.changes[0].after, /2028/);
  assert.equal(savedStudy().data.decisionQuestions, "");
});

test("decision drafting buttons name one target field without exposing shared system instructions", () => {
  const prompts = stepPrompts("feasibility-5", { assessmentComplete: true, completed: [], hasPreferredScenario: true });
  assert.deepEqual(prompts.map(item => item.label), ["Draft the reason", "Draft meeting questions"]);
  assert.match(prompts[0].prompt, /only the Reason for the proposed choice field/);
  assert.match(prompts[1].prompt, /only the Questions for the owners meeting \(optional\) field/);
  for (const item of prompts) { assert.match(item.prompt, /self-contained for the owners/); assert.doesNotMatch(item.prompt, /decisionReason|decisionQuestions|source\/evidence metadata/); }
});
