import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { uploadChatDocument } from "../lib/chat-documents.ts";
import { openKnowledge } from "../lib/chat-knowledge.ts";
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
  const db = openKnowledge(); try { assert.match(db.get(attachment.documentId).text, /homes 30/); } finally { db.close(); }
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
