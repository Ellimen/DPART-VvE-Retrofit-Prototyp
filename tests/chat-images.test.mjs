import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { uploadChatDocument } from "../lib/chat-documents.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
import { chatImageResponse } from "../lib/chat-assets.ts";
import { attachmentImageUrl, readChatState, messageForModel } from "../lib/chat-model.ts";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { uiModules } from "./helpers/render-ui.mjs";
const directory = mkdtempSync(join(tmpdir(), "vve-image-test-"));
let count = 0;
beforeEach(() => { process.env.VVE_DATABASE_PATH = join(directory, ++count + ".sqlite"); });
after(() => rmSync(directory, { recursive: true, force: true }));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=", "base64");
const request = (name = "Screenshot.png", bytes = png, headers = {}) => new Request("http://localhost/api/chat/attachments", { method: "POST", headers: { "X-Chat-Document-Name": encodeURIComponent(name), ...headers }, body: bytes });
const info = { details: { format: "gguf" }, capabilities: ["completion", "vision"], model_info: { "qwen.context_length": 32768 } };

test("screenshots reach only a checked local vision model and their reading is indexed for chat", async () => {
  const calls = [];
  const response = await uploadChatDocument(request(), { fetcher: async (url, init) => {
    assert.match(url, /^http:\/\/127.0.0.1:11434\/api\//);
    calls.push(JSON.parse(init.body));
    return url.endsWith("/api/show") ? Response.json(info) : Response.json({ done: true, done_reason: "stop", message: { content: "Visible text: Construction year 1992; homes 30." } });
  } });
  assert.equal(response.status, 200);
  const attachment = await response.json();
  assert.match(attachment.text, /verify values against the original/);
  assert.match(attachment.text, /Construction year 1992/);
  assert.equal(calls[1].messages.at(-1).images[0], png.toString("base64"));
  assert.equal(calls[1].keep_alive, 0);
  assert.equal(attachment.truncated, false);
  assert.match(attachment.assetId, /^image-[a-f0-9]{64}$/);
  assert.equal(attachment.bytes, png.length);
  const image = chatImageResponse(attachment.assetId);
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.equal(image.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.equal(chatImageResponse("../../data.sqlite").status, 404);
  assert.equal(chatImageResponse("image-" + "0".repeat(64)).status, 404);
  const restored = readChatState(JSON.stringify({ active: "a", threads: [{ id: "a", title: "Screenshot", messages: [{ id: "u", role: "user", content: "Check this.", attachments: [attachment] }] }] }));
  assert.equal(attachmentImageUrl(restored.threads[0].messages[0].attachments[0]), "/api/chat/attachments/" + attachment.assetId);
  const db = openKnowledge(); try { assert.match(db.get(attachment.documentId).text, /homes 30/); } finally { db.close(); }
});

test("image previews and document cards render safely in drafts and sent messages", async () => {
  const modules = uiModules();
  try {
    const { ChatAttachments } = await modules.load("app/chat-attachments.tsx");
    const files = [{ name: "Screenshot-1234-0.png", text: "Read text", truncated: false, assetId: "image-" + "a".repeat(64), bytes: 2048 }, { name: "Inspection.pdf", text: "Report", truncated: false, bytes: 4000 }];
    const html = renderToStaticMarkup(h(ChatAttachments, { files, onRemove() {} }));
    assert.match(html, /<img[^>]+src="\/api\/chat\/attachments\/image-/);
    assert.match(html, /Enlarge Screenshot/); assert.match(html, /Inspection.pdf/); assert.match(html, /2 KB/);
    assert.equal(attachmentImageUrl({ ...files[0], assetId: 'javascript:alert(1)' }), undefined);
    assert.match(html, /Remove Inspection.pdf/);
    assert.doesNotMatch(html, /<form/, "attachment previews can be embedded inside the composer form");
  } finally { modules.close(); }
});

test("missing, text-only and remote vision models produce actionable errors without uploading image bytes", async () => {
  for (const metadata of [null, { ...info, capabilities: ["completion"] }, { ...info, remote_host: "private-host" }]) {
    let chats = 0;
    const response = await uploadChatDocument(request(), { fetcher: async (url) => {
      if (!url.endsWith("/api/show")) chats++;
      return metadata ? Response.json(metadata) : new Response("Not installed", { status: 404 });
    } });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /vision|Screenshot/);
    assert.equal(chats, 0);
  }
});

test("invalid images and cross-site uploads are rejected before reaching the model; partial readings are flagged", async () => {
  let calls = 0;
  const options = { fetcher: async (url) => { calls++; return url.endsWith("/api/show") ? Response.json(info) : Response.json({ done: true, done_reason: "length", message: { content: "Partial image text" } }); } };
  assert.equal((await uploadChatDocument(request("fake.png", Buffer.from("not an image")), options)).status, 422);
  assert.equal((await uploadChatDocument(request("x.svg", Buffer.from("<svg/>")), options)).status, 400);
  assert.equal((await uploadChatDocument(request("x.png", png, { "sec-fetch-site": "cross-site" }), options)).status, 403);
  assert.equal(calls, 0);
  const partial = await uploadChatDocument(request(), options);
  assert.equal((await partial.json()).truncated, true);
});
