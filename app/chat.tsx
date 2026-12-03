"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { chatContext, chatStorageKey, emptyChat, jsonLines, maxChatUserChars, readChatState, type ChatEvent, type ChatMessage } from "../lib/chat-model";
import { focusAfterRender } from "./project-ui";

type Configuration = { configured: boolean; model: string; message?: string };
const prompts = ["Hallo! Was kannst du für mich tun?", "Explain what an MJOP is in simple English.", "Help me write a short message to my neighbours."];

export function VveChat({ hidden }: { hidden: boolean }) {
  const [chat, setChat] = useState(emptyChat);
  const [loaded, setLoaded] = useState(false);
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const pending = useRef<{ id: string; controller: AbortController } | null>(null);
  const currentThread = chat.threads.find(t => t.id === chat.active) ?? chat.threads[0];
  const last = currentThread.messages.at(-1);
  const canRetry = last?.role === "assistant" && ["error", "stopped"].includes(last.status ?? "");

  useEffect(() => {
    try { setChat(readChatState(localStorage.getItem(chatStorageKey))); } catch { setStorageError(true); }
    setLoaded(true);
    return () => pending.current?.controller.abort();
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      try { localStorage.setItem(chatStorageKey, JSON.stringify(chat)); setStorageError(false); }
      catch { setStorageError(true); }
    }, 400);
    return () => clearTimeout(timer);
  }, [chat, loaded]);
  useEffect(() => {
    if (!hidden && followLatest.current && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [chat, hidden, busy]);
  useEffect(() => { if (!hidden && !configuration) void checkConfiguration(); }, [hidden, configuration]);

  async function checkConfiguration() {
    setChecking(true);
    try {
      const response = await fetch("/api/chat", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable");
      setConfiguration(await response.json());
    } catch { setConfiguration({ configured: false, model: "", message: "Could not reach the local chat. Please try again." }); }
    finally { setChecking(false); }
  }
  function updateAnswer(threadId: string, answerId: string, patch: (message: ChatMessage) => ChatMessage) {
    setChat(current => ({ ...current, threads: current.threads.map(t => t.id === threadId ? { ...t, messages: t.messages.map(m => m.id === answerId ? patch(m) : m) } : t) }));
  }
  async function sendQuestion(text: string, retry = false) {
    const question = text.trim();
    if ((!question && !retry) || pending.current || !loaded || !configuration?.configured) return;
    if (question.length > maxChatUserChars) { setError("Use a question of at most 4000 characters."); return; }
    const threadId = currentThread.id, answerId = crypto.randomUUID();
    const user: ChatMessage = { id: crypto.randomUUID(), role: "user", content: question, status: "complete" };
    const history = retry ? currentThread.messages : [...currentThread.messages, user];
    const context = chatContext(history);
    if (!context.messages.length || context.messages.at(-1)?.role !== "user") return;
    const controller = new AbortController(), requestId = crypto.randomUUID();
    pending.current = { id: requestId, controller };
    setBusy(true); setError(""); setNotice(context.shortened ? "Only the recent part of this conversation is used for this answer." : ""); followLatest.current = true;
    setChat(current => ({ ...current, threads: current.threads.map(t => t.id === threadId ? { ...t, title: t.messages.length ? t.title : question.slice(0, 80), messages: [...(retry ? t.messages.filter(m => m.id !== last?.id) : [...t.messages, user]), { id: answerId, role: "assistant", content: "", status: "generating" }] } : t) }));
    if (inputRef.current && !retry) inputRef.current.value = "";
    let completed = false;
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: context.messages }), signal: controller.signal });
      if (!response.ok) { const result = await response.json(); throw new Error(result.error ?? "The chat request failed."); }
      if (!response.body) throw new Error("The response has no readable text stream.");
      for await (const raw of jsonLines(response.body, controller.signal)) {
        controller.signal.throwIfAborted();
        const event = raw as ChatEvent;
        if (event.type === "delta" && typeof event.text === "string") updateAnswer(threadId, answerId, m => ({ ...m, content: m.content + event.text }));
        else if (event.type === "error") throw new Error(event.error);
        else if (event.type === "done") {
          completed = true; updateAnswer(threadId, answerId, m => ({ ...m, status: "complete" }));
          setNotice(event.truncated ? "The answer reached its length limit. You can ask the model to continue." : context.shortened ? "Only the recent part of this conversation was used." : "Response ready.");
          break;
        } else throw new Error("The chat returned an unreadable response.");
      }
      if (!completed) throw new Error("The response ended before it was complete. Retry the answer.");
    } catch (problem) {
      updateAnswer(threadId, answerId, m => ({ ...m, status: controller.signal.aborted ? "stopped" : "error" }));
      if (controller.signal.aborted) setNotice("Response stopped.");
      else setError(problem instanceof Error ? problem.message : "The response could not be completed.");
    } finally {
      if (pending.current?.id === requestId) { pending.current = null; setBusy(false); }
    }
  }
  function submitQuestion(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void sendQuestion(inputRef.current?.value ?? ""); }
  function createThread() {
    if (pending.current) return;
    const id = crypto.randomUUID();
    setChat(current => ({ active: id, threads: [{ id, title: "New chat", messages: [] }, ...current.threads] }));
    setError(""); setNotice(""); followLatest.current = true;
    if (inputRef.current) { inputRef.current.value = ""; inputRef.current.focus(); }
  }

  return <section id="chat" className="view" aria-labelledby="chat-title" hidden={hidden}>
    <p className="eyebrow">VvE workspace</p>
    <div className="row chat-page-heading"><h1 id="chat-title" tabIndex={-1}>VvE chat</h1><span className="status">Local AI{configuration?.configured ? " · " + configuration.model : ""}</span></div>
    <p className="subtitle">Have a conversation with your local model. PDFs, building records and web search are not connected to this chat yet.</p>
    <div className="chat-layout">
      <aside className="card chat-history" aria-labelledby="chat-history-title">
        <div className="row"><h2 id="chat-history-title">Chat history</h2><button className="secondary" type="button" onClick={createThread} disabled={busy || !loaded}>New chat</button></div>
        <div id="chat-threads">{chat.threads.map(thread => <button key={thread.id} className="thread-button" type="button" title={thread.title} disabled={busy} aria-current={thread.id === currentThread.id || undefined} onClick={() => { setChat(current => ({ ...current, active: thread.id })); setError(""); setNotice(""); followLatest.current = true; focusAfterRender("thread-title"); }}>{thread.title}</button>)}</div>
        <p className="muted">Chats are saved in this browser.</p>{storageError && <p className="form-error" role="status">Chat history could not be saved in this browser. Keep this page open to retain this session.</p>}
      </aside>
      <section className="card chat-conversation" aria-labelledby="thread-title">
        <div className="chat-connection"><span role="status">{checking ? "Checking local model…" : configuration?.configured ? "Local model ready" : configuration?.message || "Open the chat to check availability."}</span><button type="button" className="quiet" disabled={checking || busy} onClick={() => void checkConfiguration()}>Check again</button></div>
        <h2 id="thread-title" tabIndex={-1}>{currentThread.title}</h2>
        <div id="chat-log" ref={logRef} role="log" aria-label="Conversation" aria-live="off" onScroll={() => { const log = logRef.current; if (log) followLatest.current = log.scrollHeight - log.clientHeight - log.scrollTop < 60; }}>
          {currentThread.messages.length ? currentThread.messages.map(message => <div key={message.id} className={"message " + (message.role === "user" ? "question" : "answer")}><span className="message-author">{message.role === "user" ? "You" : "Assistant"}</span><p>{message.content || (message.status === "generating" ? "Generating…" : "No answer received.")}</p>{message.status === "stopped" && <small>Response stopped</small>}{message.status === "error" && <small>Response incomplete</small>}</div>) : <div className="chat-empty"><h3>What would you like to discuss?</h3><p className="muted">Ask a question, draft a message or explore an idea.</p></div>}
        </div>
        <div className="chat-composer">
          {!currentThread.messages.length && <div className="suggestions" aria-label="Example questions">{prompts.map(prompt => <button key={prompt} className="secondary" type="button" disabled={busy || !configuration?.configured || !loaded} onClick={() => void sendQuestion(prompt)}>{prompt}</button>)}</div>}
          {error && <p className="form-error chat-error" role="alert">{error}</p>}
          <p className="muted chat-status" role="status" aria-live="polite">{busy ? "Generating response…" : notice}</p>
          {!busy && canRetry && <button className="quiet" type="button" disabled={!configuration?.configured} onClick={() => void sendQuestion("", true)}>Retry answer</button>}
          <form id="chat-form" onSubmit={submitQuestion}><label htmlFor="chat-input">Your message</label><div className="chat-input"><textarea id="chat-input" ref={inputRef} required maxLength={maxChatUserChars} rows={2} autoComplete="off" disabled={busy || !loaded} placeholder="Write a message…" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />{busy ? <button className="secondary" type="button" onClick={() => pending.current?.controller.abort()}>Stop response</button> : <button className="primary" type="submit" disabled={!loaded || !configuration?.configured}>Send</button>}</div><p className="muted composer-hint">Enter to send · Shift + Enter for a new line</p></form>
        </div>
      </section>
    </div>
  </section>;
}
