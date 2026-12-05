import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { proposeBuildingChanges, GET, POST } from "../lib/chat-changes.ts";
import { openAssessmentDatabase } from "./helpers/assessment-fixture.mjs";
import { openKnowledge, storeDocument, workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { jsonLines, readChatState, chatContext } from "../lib/chat-model.ts";
import { energyLabelState, withEnergyLabel } from "../lib/energy-label.ts";
import { statedEnergyLabel } from "../lib/chat-energy-label.ts";

const directory = mkdtempSync(join(tmpdir(), "vve-chat-edit-test-"));
let counter = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++counter + ".sqlite"); const db = openAssessmentDatabase(); db.close(); });
after(() => rmSync(directory, { recursive: true, force: true }));
const model = { model: "qwen3:14b", baseUrl: "http://127.0.0.1:11434", thinking: false };
const signal = () => new AbortController().signal;
const message = "Please set construction year to 1992 and homes to 30.";
const messages = [{ role: "user", content: message }];
const change = (field, value) => ({ action: "set", section: "building", id: "den-hof", field, value, source: "user-0", quote: message });
const planOptions = (changes, requested = true) => ({ fetcher: async () => Response.json({ done: true, done_reason: "stop", message: { content: JSON.stringify({ requested, changes }) } }) });
const record = () => { const db = openAssessmentDatabase(); try { return db.read(); } finally { db.close(); } };
const save = (id, selected, extra = {}) => POST(new Request("http://localhost/api/chat/changes", { method: "POST", body: JSON.stringify({ id, selected, ...extra }) }));

test("previews never write building values; saving selected changes persists and refreshes retrieval", async () => {
  const before = record();
  const preview = await proposeBuildingChanges(model, messages, [], signal(), planOptions([change("constructionYear", 1992), change("homes", 30)]));
  assert.deepEqual(record(), before);
  assert.equal(preview.changes[0].before, "1985");
  assert.equal(preview.changes[0].after, "1992");
  const response = await save(preview.id, [0]);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).building.revision, before.building.revision + 1);
  assert.equal(record().building.constructionYear, 1992);
  assert.equal(record().building.homes, 24);
  assert.ok(record().notes.some(note => note.source.includes(message)));
  assert.match(workspaceKnowledge("construction year", "compact")[0].text, /"constructionYear":1992/);
  assert.equal((await (await GET(new Request("http://localhost/api/chat/changes?id=" + preview.id))).json()).status, "saved");
  assert.equal((await save(preview.id, [0])).status, 409);
});

test("updates to components and new extra properties preserve unrelated records", async () => {
  const quote = "Please record the roof area as 520 m2 and our energy label as B.";
  const ops = [
    { action: "set", section: "components", id: "roof", field: "areaM2", value: 520, source: "user-0", quote },
    { action: "add", section: "properties", values: { name: "Energy label", valueText: "B", valueNumber: null, unit: "", componentId: "" }, source: "user-0", quote },
  ];
  const before = record();
  const preview = await proposeBuildingChanges(model, [{ role: "user", content: quote }], [], signal(), planOptions(ops));
  assert.equal((await save(preview.id, [0, 1])).status, 200);
  const after = record();
  assert.equal(after.components.find(row => row.id === "roof").areaM2, 520);
  assert.equal(after.properties.find(row => row.name === "Energy label").valueText, "B");
  assert.deepEqual(after.maintenance, before.maintenance);
  assert.deepEqual(after.energy, before.energy);
});

test("PDF, Word, Excel and screenshot extracts can supply evidence from chat", async () => {
  for (const name of ["Assessment.pdf", "Assessment.docx", "Overview.xlsx", "Screenshot.png"]) {
    const text = "Building year: 1992. Number of homes: 30.";
    const documentId = storeDocument(name, text);
    const preview = await proposeBuildingChanges(model, [{ role: "user", content: "Please import building details from this file.", attachments: [{ name, text, documentId, truncated: false }] }], [], signal(), planOptions([
      { ...change("constructionYear", 1992), source: documentId, quote: "Building year: 1992" },
    ]));
    assert.equal(preview.changes[0].source, name);
    assert.equal(record().building.constructionYear, 1985);
  }
});

test("unrequested edits, ungrounded quotes, protected fields, missing rows and invalid values cannot be saved", async () => {
  const before = record();
  assert.equal(await proposeBuildingChanges(model, messages, [], signal(), planOptions([change("homes", 30)], false)), null);
  for (const op of [
    { ...change("homes", 30), quote: "No such user statement" },
    change("revision", 123), change("isExample", true), change("__proto__", "unsafe"),
    change("homes", -30), { ...change("homes", 30), id: "unknown" },
    { action: "add", section: "properties", values: { name: "Energy label", valueText: "A", valueNumber: 1 }, source: "user-0", quote: message },
    { action: "add", section: "notes", values: { text: "Note", componentId: "missing" }, source: "user-0", quote: message },
  ]) await assert.rejects(() => proposeBuildingChanges(model, messages, [], signal(), planOptions([op])));
  assert.deepEqual(record(), before);
});

test("stale previews and client-injected fields are rejected without overwriting newer edits", async () => {
  const preview = await proposeBuildingChanges(model, messages, [], signal(), planOptions([change("homes", 30)]));
  assert.equal((await save(preview.id, [99])).status, 400);
  assert.equal((await save(preview.id, [])).status, 400);
  assert.equal((await save(preview.id, [0], { value: 999 })).status, 400);
  assert.equal((await POST(new Request("http://localhost/api/chat/changes", { method: "POST", body: "x".repeat(16001) }))).status, 413);
  const db = openAssessmentDatabase();
  try { const current = db.read(); current.building.city = "Dordrecht"; db.save(current); } finally { db.close(); }
  assert.equal((await save(preview.id, [0])).status, 409);
  assert.equal(record().building.city, "Dordrecht");
  assert.equal(record().building.homes, 24);
  assert.equal((await POST(new Request("http://localhost/api/chat/changes", { method: "POST", headers: { "sec-fetch-site": "cross-site" }, body: JSON.stringify({ id: preview.id, selected: [0] }) }))).status, 403);
});

test("change previews stay out of chat retrieval and expire before saving", async () => {
  const preview = await proposeBuildingChanges(model, messages, [], signal(), planOptions([change("homes", 30)]));
  const db = openKnowledge();
  try {
    assert.ok(!db.search("homes").some(row => row.kind === "change"));
    const stored = JSON.parse(db.get(preview.id).text);
    stored.expires = Date.now() - 1;
    db.put(preview.id, "Expired", JSON.stringify(stored), "change");
  } finally { db.close(); }
  assert.equal((await save(preview.id, [0])).status, 400);
  assert.equal(record().building.homes, 24);
});

test("large saved records and recent attachments stay within the change planner input budget", async () => {
  const db = openAssessmentDatabase();
  try {
    const current = db.read();
    for (const field of ["summary", "energyAdvice", "assessmentSource", "maintenanceSource", "energyAdviceSource"]) current.building[field] = "Building information ".repeat(200).slice(0, 4000);
    current.notes = Array.from({ length: 100 }, (_, i) => ({ id: "note-" + i, componentId: "", text: "Building information ".repeat(200).slice(0, 4000), source: "Report" }));
    db.save(current);
  } finally { db.close(); }
  const text = "Building information ".repeat(10000);
  const documentId = storeDocument("Long report.pdf", text);
  const history = Array.from({ length: 5 }, () => ({ role: "user", content: "Explain this building information. ".repeat(350), attachments: [{ name: "Long report.pdf", text: text.slice(0, 2000), documentId, truncated: false }] }));
  const preview = await proposeBuildingChanges(model, history, [], signal(), { fetcher: async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.ok(body.messages.at(-1).content.length <= 50000);
    const task = JSON.parse(body.messages.at(-1).content);
    assert.ok(task.sources.some(source => source.id === documentId));
    return planOptions([], false).fetcher();
  } });
  assert.equal(preview, null);
});

test("chat returns a review card ID, retains it across reloads, and excludes it from model history", async () => {
  let generated = false;
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    const body = JSON.parse(init.body);
    if (!body.stream) return planOptions([change("homes", 30)]).fetcher();
    generated = true;
    return new Response(JSON.stringify({ message: { content: "Review the proposed number of homes below." }, done: true, done_reason: "stop" }) + "\n");
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages, prepareChanges: true }) }));
  const events = []; for await (const event of jsonLines(response.body)) events.push(event);
  const done = events.at(-1);
  assert.equal(done.type, "done");
  assert.match(done.changeId, /^change-/);
  assert.equal(generated, false, "a review acknowledgement must not contradict the prepared card");
  const text = events.filter(event => event.type === "delta").map(event => event.text).join("");
  assert.match(text, /Save selected changes/); assert.doesNotMatch(text, /cannot|Go to|Step 1/);
  assert.equal(record().building.homes, 24);
  const state = readChatState(JSON.stringify({ active: "a", threads: [{ id: "a", title: "Edit", messages: [{ id: "u", ...messages[0] }, { id: "answer", role: "assistant", content: "Review below.", status: "complete", changeId: done.changeId }] }] }));
  assert.equal(state.threads[0].messages.at(-1).changeId, done.changeId);
  assert.ok(!JSON.stringify(chatContext(state.threads[0].messages)).includes("changeId"));
});

test("a contextual A+ statement prepares a review and saves the real energy field only after selection", async () => {
  const history = [{ role: "user", content: "Was ist mein ernergie level?" }, { role: "assistant", content: "No energy label is recorded yet." }, { role: "user", content: "Ich habe ein A+ :)" }];
  const before = record();
  const handlers = createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async url => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    throw Error("No generation needed for an unambiguous label and review acknowledgement");
  } });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: history, prepareChanges: true, context: { view: "assessment", detail: "compact" } }) }));
  const events = []; for await (const event of jsonLines(response.body)) events.push(event);
  assert.equal(events.at(-1).type, "done");
  const preview = await (await GET(new Request("http://localhost/api/chat/changes?id=" + events.at(-1).changeId))).json();
  const answer = events.filter(event => event.type === "delta").map(event => event.text).join("");
  assert.match(answer, /Save selected changes/); assert.ok(answer.split(/\s+/).length < 30);
  assert.equal(preview.changes.length, 1); assert.match(preview.changes[0].after, /A\+/);
  assert.deepEqual(record(), before);
  assert.equal((await save(preview.id, [0])).status, 200);
  assert.equal(energyLabelState(record()).value, "A+");
  assert.equal(record().building.floorAreaM2, before.building.floorAreaM2);
  assert.match(workspaceKnowledge("energy label", "compact")[0].text, /"recordedEnergyLabel":"A\+"/);
});

test("confirmation after outdated assistant instructions reuses the user's label and preserves its property ID", async () => {
  const db = openAssessmentDatabase();
  try { db.save(withEnergyLabel(db.read(), "C", "existing-label")); } finally { db.close(); }
  const history = [{ role: "user", content: "Ich habe ein A+ :)" }, { role: "assistant", content: "I can show you how to enter your energy label." }, { role: "user", content: "gerne" }, { role: "assistant", content: "Enter the energy label yourself." }, { role: "user", content: "kannst du das nicht selbst?" }];
  const preview = await proposeBuildingChanges(model, history, [], signal(), { fetcher: async () => { throw Error("No planner needed"); } });
  assert.equal(preview.changes[0].before, "C"); assert.equal(preview.changes[0].after, "A+");
  assert.equal(energyLabelState(record()).value, "C");
  assert.equal((await save(preview.id, [0])).status, 200);
  const state = energyLabelState(record()); assert.equal(state.value, "A+"); assert.equal(state.rows.length, 1); assert.equal(state.rows[0].id, "existing-label");
});

test("questions, examples, goals, negations and individual-apartment labels are not automatic building edits", () => {
  const context = [{ role: "assistant", content: "What energy label is recorded for your building?" }];
  for (const content of ["What does A+ mean?", "Do I have A+?", "I might have A+", "I do not have A+", "If I have A+", "Our target energy label is A+", "I have A+ for my apartment", "I have A+ and B", "My neighbour has A+", "I have A+++++", "I have a good building"]) assert.equal(statedEnergyLabel([...context, { role: "user", content }]), null, content);
  assert.equal(statedEnergyLabel([{ role: "user", content: "Ich habe ein A+ :)" }]), null, "a bare statement without a label topic needs clarification");
});

test("a building with multiple recorded labels requires a target instead of adding or overwriting another label", async () => {
  const db = openAssessmentDatabase();
  try {
    const data = withEnergyLabel(db.read(), "C", "label-1");
    data.properties.push({ ...data.properties.find(row => row.id === "label-1"), id: "label-2", valueText: "B" });
    db.save(data);
  } finally { db.close(); }
  const before = record();
  assert.equal(await proposeBuildingChanges(model, [{ role: "user", content: "Please set our energy label to A+." }], [], signal(), { fetcher: async () => { throw Error("No unscoped edit should be planned"); } }), null);
  assert.deepEqual(record(), before);
});
