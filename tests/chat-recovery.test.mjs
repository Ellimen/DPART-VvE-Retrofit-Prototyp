import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DOMParser } from "@xmldom/xmldom";
import { PDFDocument } from "pdf-lib";
import { readLocalPdfText } from "../lib/mjop-local.ts";
import { uploadChatDocument } from "../lib/chat-documents.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { chatContext, readChatState, jsonLines, maxChatUserChars } from "../lib/chat-model.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import { emptyFeasibility } from "../lib/feasibility-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory = mkdtempSync(join(tmpdir(), "vve-chat-recovery-"));
process.env.VVE_DATABASE_PATH = join(directory, "test.sqlite");
after(() => { assert.equal(dirname(directory), tmpdir()); rmSync(directory, { recursive: true, force: true }); });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=", "base64");
const info = { details: { format: "gguf" }, capabilities: ["completion", "vision"], model_info: { "qwen.context_length": 40960 } };
const request = payload => new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify(payload) });
const upload = (name, bytes) => new Request("http://localhost/api/chat/attachments", { method: "POST", headers: { "x-chat-document-name": name }, body: bytes });
function handlers() {
  return createChatHandlers({ retrieve: () => [], remember: async () => {}, fetcher: async url => url.endsWith("/api/show") ? Response.json(info) : new Response(JSON.stringify({ message: { content: "The attachment was received." }, done: true, done_reason: "stop" }) + "\n") });
}
async function assertAnswer(response) {
  assert.equal(response.status, 200, await (response.status === 200 ? Promise.resolve("") : response.text()));
  const events = []; for await (const event of jsonLines(response.body)) events.push(event);
  assert.equal(events.at(-1).type, "done");
}

test("PDF text extraction preserves the caller's Buffer even when a PDF worker transfers its own bytes", async () => {
  const pdf = await PDFDocument.create(); pdf.addPage().drawText("Roof inspection: 20 homes.");
  const bytes = Buffer.from(await pdf.save()), before = Buffer.from(bytes);
  const pages = await readLocalPdfText(bytes, 1, new AbortController().signal);
  assert.match(pages[0].text, /20 homes/);
  assert.equal(bytes.length, before.length); assert.deepEqual(bytes, before);
});

test("a PDF containing an image can be uploaded, answered and followed by another attachment and prompt in the same chat", async () => {
  const pdf = await PDFDocument.create(); const page = pdf.addPage();
  page.drawText("Maintenance plan for 20 homes."); page.drawImage(await pdf.embedPng(png), { x: 10, y: 10, width: 40, height: 40 });
  const bytes = Buffer.from(await pdf.save()); const response = await uploadChatDocument(upload("Small-report.pdf", bytes));
  assert.equal(response.status, 200); const file = await response.json();
  assert.equal(file.bytes, bytes.length); assert.ok(file.bytes > 0);
  assert.ok(file.characters < 200, "embedded image data is not counted as PDF text");
  assert.equal(file.characters, file.text.length);
  const chat = handlers(); const history = [{ id: "pdf", role: "user", content: "What is in this PDF?", attachments: [file] }];
  await assertAnswer(await chat.POST(request({ messages: chatContext(history).messages })));
  history.push({ id: "a", role: "assistant", content: "It describes maintenance.", status: "complete" });
  const imageResponse = await uploadChatDocument(upload("Roof.png", png), { fetcher: async url => url.endsWith("/api/show") ? Response.json(info) : Response.json({ message: { content: "A small roof detail is visible." }, done: true, done_reason: "stop" }) });
  assert.equal(imageResponse.status, 200); const image = await imageResponse.json();
  history.push({ id: "image", role: "user", content: "And this image?", attachments: [image] });
  await assertAnswer(await chat.POST(request({ messages: chatContext(history).messages })));
  history.push({ id: "follow", role: "user", content: "How many homes were mentioned?" });
  await assertAnswer(await chat.POST(request({ messages: chatContext(history).messages })));
});

test("existing history with a zero-size PDF and failed replies remains usable without clearing the conversation", async () => {
  const legacy = { name: "Existing.pdf", text: "PDF page 1\nBuilding facts", truncated: false, bytes: 0, characters: 25, documentId: "doc-" + "a".repeat(64), mimeType: "application/pdf", oldPageCount: 1 };
  const restored = readChatState(JSON.stringify({ active: "old", threads: [{ id: "old", title: "Keep me", messages: [
    { id: "u", role: "user", content: "Read it", attachments: [legacy] }, { id: "failed", role: "assistant", content: "", status: "error" }, { id: "next", role: "user", content: "Can we continue?" },
  ] }] }));
  const before = structuredClone(restored); const payload = chatContext(restored.threads[0].messages);
  assert.equal(payload.messages[0].attachments[0].bytes, undefined);
  assert.equal(payload.messages[0].attachments[0].oldPageCount, undefined);
  assert.equal(payload.messages[0].attachments[0].mimeType, undefined);
  assert.deepEqual(restored, before, "repair applies only to the request, preserving stored messages");
  await assertAnswer(await handlers().POST(request({ messages: payload.messages })));
  // An older cached client may still send the original 0 metadata directly.
  const zero = { ...payload.messages[0], attachments: [{ ...payload.messages[0].attachments[0], bytes: 0 }] };
  await assertAnswer(await handlers().POST(request({ messages: [zero, { role: "user", content: "Retry the document" }] })));
});

test("validation errors distinguish invalid attachments, step context and a genuinely overlong prompt", async () => {
  const chat = handlers();
  const badFile = await chat.POST(request({ messages: [{ role: "user", content: "Read", attachments: [{ name: "Bad.pdf", text: "Report", truncated: false, bytes: -1 }] }] }));
  assert.equal(badFile.status, 400); const fileError = (await badFile.json()).error;
  assert.match(fileError, /attachment/i); assert.doesNotMatch(fileError, /100,000/);
  const badContext = await chat.POST(request({ messages: [{ role: "user", content: "Hello" }], context: { view: "chat", detail: "compact", focus: "x".repeat(501) } }));
  assert.equal(badContext.status, 400); assert.match((await badContext.json()).error, /step information/);
  const long = await chat.POST(request({ messages: [{ role: "user", content: "x".repeat(maxChatUserChars + 1) }] }));
  assert.equal(long.status, 400); assert.match((await long.json()).error, /100,000/);
  await assertAnswer(await chat.POST(request({ messages: [{ role: "user", content: "A normal follow-up still works." }] })));
});

test("the actual workspace owns the step conversation inside its guidance panel across all six task views", async () => {
  const workspace = resolve("app/workspace.tsx"), source = readFileSync(workspace, "utf8");
  for (const view of ["assessment", ...Array.from({ length: 5 }, (_, i) => "feasibility-" + (i + 1))]) {
    const data = newAssessment();
    const modules = uiModules({
      [workspace]: source.replace('useState<View>("dashboard")', `useState<View>("${view}")`),
      [resolve("app/assessment-state.tsx")]: `const record=${JSON.stringify(data)};export const AssessmentProvider=({children})=>children;export const useAssessment=()=>({record,draft:record,dirty:false,loading:false,saving:false,assessmentComplete:true,mjopAvailability:"later",mjopLoading:false,reload(){},setDraft(){},save(){},discard(){},completeAssessment(){}});`,
      [resolve("app/feasibility-state.tsx")]: `export const FeasibilityProvider=({children})=>children;export const useFeasibility=()=>({draft:${JSON.stringify(emptyFeasibility())},completed:[],dirty:false,saving:false,loading:false,save(){},complete(){}});`,
    });
    try {
      const { Workspace } = await modules.load(workspace);
      const html = renderToStaticMarkup(h(Workspace));
      const doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
      const sections = Array.from(doc.getElementsByTagName("section"));
      const step = sections.filter(node => node.getAttribute("id") === "step-chat");
      assert.equal(step.length, 1, view);
      assert.equal(sections.filter(node => node.getAttribute("id") === "chat").length, 1, view);
      let parent = step[0].parentNode;
      while (parent && !parent.getAttribute?.("class")?.split(" ").includes("task-assistant")) parent = parent.parentNode;
      assert.ok(parent, "the conversation must stay inside guidance without a portal/ref update cycle: " + view);
    } finally { modules.close(); }
  }
});
