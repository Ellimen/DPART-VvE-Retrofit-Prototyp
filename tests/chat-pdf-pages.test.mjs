import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storeDocument, openKnowledge, workspaceKnowledge } from "../lib/chat-knowledge.ts";
import { requestedPdfPages, pdfDocumentSources, boundedPdfSourceText } from "../lib/chat-pdf-context.ts";
import { attachmentForRequest, chatContext, boundedModelHistory } from "../lib/chat-model.ts";
import { createChatHandlers } from "../lib/chat-service.ts";

const directory = mkdtempSync(join(tmpdir(), "vve-pdf-pages-"));
process.env.VVE_DATABASE_PATH = join(directory, "pages.sqlite");
after(() => rmSync(directory, { recursive: true, force: true }));
const pages = Array.from({ length: 30 }, (_, index) => ({ page: index + 1, text: index === 26 ? "Unique page twenty-seven: inspect timber joints." : index === 29 ? "" : "General maintenance information. ".repeat(90) }));
const text = pages.filter(row => row.text).map(row => "PDF page " + row.page + "\n" + row.text).join("\n");
let id;

test("page requests support English, German and Dutch without unbounded ranges", () => {
  for (const question of ["What is on page 27?", "was zeigt das onpage 27", "Was steht auf Seite 27?", "Wat staat op pagina 27?", "p. 27"]) assert.deepEqual(requestedPdfPages(question), [27]);
  assert.deepEqual(requestedPdfPages("Seiten 25 bis 27"), [25, 26, 27]);
  assert.equal(requestedPdfPages("pages 1-9999").length, 6);
  assert.deepEqual(requestedPdfPages("There are 27 windows."), []);
});

test("a page question bypasses ranked snippets and retrieves the exact stored page", () => {
  id = storeDocument("Report.pdf", text, { pageCount: 30, pages });
  const found = workspaceKnowledge("page 27 general maintenance " + "PDF page 5 ".repeat(30), "compact", [id], "What is on page 27?");
  const info = JSON.parse(found.find(row => row.id === id + "-pdf-info").text);
  assert.equal(info.physicalPageCount, 30);
  assert.equal(info.pageCountVerified, true);
  assert.deepEqual(info.requestedPages, [{ page: 27, status: "text_available", pageExists: true }]);
  const actualPage = JSON.parse(found.find(row => row.id === id + "-pdf-page-27").text);
  assert.match(actualPage.text, /Unique page twenty-seven/);
  assert.equal(actualPage.physicalPage, 27);
  assert.ok(found.findIndex(row => row.id === id + "-pdf-page-27") < found.findIndex(row => row.id === "feasibility"));
});

test("blank pages, absent pages and unknown legacy coverage remain distinct", () => {
  const blank = workspaceKnowledge("page 30", "compact", [id]);
  const info = JSON.parse(blank.find(row => row.id === id + "-pdf-info").text);
  assert.deepEqual(info.requestedPages, [{ page: 30, status: "no_readable_text", pageExists: true }]);
  const outside = workspaceKnowledge("page 31", "compact", [id]);
  assert.deepEqual(JSON.parse(outside.find(row => row.id === id + "-pdf-info").text).requestedPages, [{ page: 31, status: "outside_document" }]);
  assert.ok(!outside.some(row => row.id === id + "-pdf-page-31"));
  const legacy = storeDocument("Old.pdf", "PDF page 1\nCover\nPDF page 27\nOld page twenty-seven.");
  const old = workspaceKnowledge("page 27", "compact", [legacy]);
  assert.match(JSON.parse(old.find(row => row.id === legacy + "-pdf-page-27").text).text, /Old page twenty-seven/);
  const oldInfo = JSON.parse(old.find(row => row.id === legacy + "-pdf-info").text);
  assert.equal(oldInfo.pageCountVerified, false);
  assert.equal(oldInfo.physicalPageCount, null);
  const unknown = workspaceKnowledge("page 28", "compact", [legacy]);
  assert.equal(JSON.parse(unknown.find(row => row.id === legacy + "-pdf-info").text).requestedPages[0].status, "text_unavailable");
});

test("the newest reattached PDF has priority and older assistant claims cannot select a page", () => {
  const short = storeDocument("Short.pdf", "PDF page 1\nCover", { pageCount: 1, pages: [{ page: 1, text: "Cover" }] });
  const found = workspaceKnowledge("old assistant page 27", "compact", [id, short], "How many pages does this document have?");
  const infos = found.filter(row => row.id.endsWith("-pdf-info")).map(row => JSON.parse(row.text));
  assert.equal(infos[0].filename, "Short.pdf"); assert.equal(infos[0].attachmentPriority, 0);
  assert.equal(infos[0].physicalPageCount, 1); assert.deepEqual(infos[0].requestedPages, []);
  const unrelated = storeDocument("Another-chat.docx", "OtherChatOnly: unrelated document text.");
  assert.ok(!workspaceKnowledge("OtherChatOnly", "compact", [short]).some(row => row.id === unrelated), "attached-document questions do not substitute a different chat's document");
});

test("short documents are supplied in full and specific questions search the entire stored long document", () => {
  const contents = "Opening chapter. ".repeat(900) + "CompleteTail: the courtyard drainage needs repair.";
  const short = storeDocument("Courtyard.pdf", contents, { pageCount: 1, pages: [{ page: 1, text: contents }] });
  const found = workspaceKnowledge("Summarise this document", "compact", [short]);
  const complete = found.find(row => row.id === short + "-full-text");
  assert.ok(complete.text.endsWith(contents));
  assert.equal(JSON.parse(found.find(row => row.id === short + "-pdf-info").text).fullExtractedTextIncluded, true);
  const big = storeDocument("Large.pdf", "General text. ".repeat(9000) + "OnlyLatePassage: balconies require extra inspection.");
  const matches = workspaceKnowledge("OnlyLatePassage", "compact", [big]);
  assert.ok(matches.some(row => row.id === big && row.text.includes("balconies require extra inspection")));
});

test("documents remain linked after their upload message leaves the recent conversation", async () => {
  const uploaded = "doc-" + "d".repeat(64);
  const history = [{ id: "upload", role: "user", content: "Read my report", attachments: [{ name: "Report.pdf", text: "Beginning", documentId: uploaded, truncated: false }] }, ...Array.from({ length: 40 }, (_, i) => ({ id: "turn-" + i, role: i % 2 ? "user" : "assistant", content: "Follow-up " + i }))];
  const context = chatContext(history);
  assert.ok(!context.messages.some(message => message.attachments?.length));
  assert.deepEqual(context.documentIds, [uploaded]);
  let received;
  const handlers = createChatHandlers({ retrieve: (_q, _d, ids) => { received = ids; return []; }, remember: async () => {}, fetcher: async url => url.endsWith("/api/show") ? Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } }) : new Response(JSON.stringify({ message: { content: "The report remains available." }, done: true, done_reason: "stop" }) + "\n") });
  const response = await handlers.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: context.messages, documentIds: context.documentIds }) }));
  assert.equal(response.status, 200); await response.text();
  assert.ok(received.includes(uploaded));
  const original = [{ role: "user", content: "Old question".repeat(200) }, { role: "assistant", content: "Old answer".repeat(200) }, { role: "user", content: "What does my report say?" }];
  const before = structuredClone(original), bounded = boundedModelHistory(original, 1000);
  assert.equal(bounded.at(-1).content, "What does my report say?");
  assert.ok(bounded.reduce((sum, item) => sum + item.content.length, 0) <= 1000);
  assert.deepEqual(original, before);
});

test("page excerpts stay valid bounded JSON and removal deletes persisted page metadata", () => {
  const doc = { id: "long-page", title: "Long.pdf", text: "", kind: "document" };
  const result = pdfDocumentSources(doc, 1, [1], () => "\u0001\n\"".repeat(5000));
  assert.ok(result[1].text.length <= 3000);
  assert.equal(JSON.parse(result[1].text).excerptTruncated, true);
  const small = boundedPdfSourceText(result[1].text, 500);
  assert.ok(small.length <= 500); assert.ok(JSON.parse(small).text.length > 0);
  assert.equal(JSON.parse(small).excerptTruncated, true);
  assert.equal(boundedPdfSourceText(result[0].text, 10), null);
  const db = openKnowledge();
  try {
    db.remove(id); assert.equal(db.get(id), undefined); assert.equal(db.pdfPageCount(id), null); assert.equal(db.pdfPage(id, 27), undefined);
  } finally { db.close(); }
});

test("chat forwards only the latest page request and accepts PDF page-count display metadata", async () => {
  let latest, prompt;
  const post = createChatHandlers({ retrieve: (_query, _detail, _ids, request) => { latest = request; return []; }, remember: async () => {}, fetcher: async (url, init) => {
    if (url.endsWith("/api/show")) return Response.json({ details: { format: "gguf" }, capabilities: ["completion"], model_info: { "qwen.context_length": 40960 } });
    prompt = JSON.parse(init.body).messages[0].content;
    return new Response(JSON.stringify({ message: { content: "The page count is unverified for this older attachment." }, done: true, done_reason: "stop" }) + "\n");
  } }).POST;
  const file = attachmentForRequest({ name: "Report.pdf", text: "Excerpt", truncated: false, pageCount: 30 });
  assert.equal(file.pageCount, 30);
  const response = await post(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "What is on page 27?" }, { role: "assistant", content: "There are only five pages." }, { role: "user", content: "How many pages does this PDF actually have?", attachments: [file] }] }) }));
  assert.equal(response.status, 200); await response.text();
  assert.equal(latest, "How many pages does this PDF actually have?");
  assert.match(prompt, /never infer the total page count/);
  assert.match(prompt, /no_readable_text exists/);
});
