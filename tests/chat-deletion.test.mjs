import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DOMParser } from "@xmldom/xmldom";
import { deleteChatThread, emptyChat, readChatState } from "../lib/chat-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const history = () => ({ active: "second", threads: [
  { id: "first", title: "Roof", messages: [{ id: "u1", role: "user", content: "Keep the roof question", status: "complete" }] },
  { id: "second", title: "Budget", messages: [{ id: "u2", role: "user", content: "Remove the budget question", status: "complete", attachments: [{ name: "Budget.pdf", text: "Remove this attachment reference", truncated: false, documentId: "doc-" + "a".repeat(64) }] }] },
  { id: "third", title: "Insulation", messages: [] },
] });

test("deleting the active chat removes its messages and attachment references from restored history", () => {
  const state = history(), before = structuredClone(state);
  const updated = deleteChatThread(state, "second");
  assert.equal(updated.active, "first");
  assert.deepEqual(updated.threads.map(thread => thread.id), ["first", "third"]);
  assert.deepEqual(updated.threads[0].messages, before.threads[0].messages);
  const saved = JSON.stringify(updated);
  assert.doesNotMatch(saved, /Remove the budget|Budget\.pdf|Remove this attachment|doc-/);
  assert.deepEqual(readChatState(saved), updated);
  assert.deepEqual(state, before, "deleting a chat does not mutate the previous state");
});

test("deleting another chat keeps the selected conversation and an unknown ID changes nothing", () => {
  const state = history();
  const updated = deleteChatThread(state, "first");
  assert.equal(updated.active, "second");
  assert.deepEqual(updated.threads, state.threads.slice(1));
  assert.deepEqual(readChatState(JSON.stringify(updated)), updated);
  assert.equal(deleteChatThread(updated, "already-deleted"), updated);
});

test("deleting the final chat leaves a fresh conversation that remains valid after reload", () => {
  const state = { active: "only", threads: [{ id: "only", title: "Old question", messages: [{ id: "m", role: "user", content: "Old content" }] }] };
  const updated = deleteChatThread(state, "only");
  assert.deepEqual(updated, emptyChat);
  assert.notEqual(updated.threads[0], emptyChat.threads[0], "the new conversation has independent state");
  assert.deepEqual(readChatState(JSON.stringify(updated)), emptyChat);
  assert.equal(state.threads[0].messages.length, 1);
});

const modules = uiModules();
after(() => modules.close());
test("chat deletion has a separate accessible control and a confirmation with Cancel", async () => {
  const { VveChat } = await modules.load("app/chat.tsx");
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(h(VveChat, { hidden: false })), "text/html");
  const buttons = Array.from(doc.getElementsByTagName("button"));
  const remove = buttons.find(button => button.getAttribute("aria-label") === "Delete chat: New chat");
  assert.ok(remove);
  assert.equal(remove.getAttribute("aria-haspopup"), "dialog");
  assert.equal(remove.parentNode.tagName, "div", "delete is not nested inside the chat selection button");
  assert.equal(remove.hasAttribute("disabled"), true, "history cannot be changed before it is restored");
  const dialog = Array.from(doc.getElementsByTagName("dialog")).find(node => node.getAttribute("aria-labelledby") === "chat-delete-title");
  assert.ok(dialog);
  assert.equal(dialog.getAttribute("aria-describedby"), "chat-delete-description");
  assert.match(dialog.textContent, /Delete chat\?.*cannot be undone/);
  const cancel = Array.from(dialog.getElementsByTagName("button")).find(button => button.textContent === "Cancel");
  assert.equal(cancel.getAttribute("type"), "button");
  assert.ok(cancel.hasAttribute("autofocus"));
});
