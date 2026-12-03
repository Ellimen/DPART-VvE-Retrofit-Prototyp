"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  chatContext, chatFileExtensions, chatStorageKey, emptyChat, isChatAttachment, jsonLines,
  maxChatAttachments, maxChatFileBytes, maxChatUserChars, readChatState,
  type ChatAttachment, type ChatEvent, type ChatMessage,
} from "../lib/chat-model";
import { ChatMarkdown, UserMessage } from "./chat-markdown";
import { ChatMemory } from "./chat-memory";
import { focusAfterRender } from "./project-ui";

type Configuration = { configured: boolean; model: string; message?: string; webConfigured?: boolean };
const prompts = ["Was weißt du über unser Gebäude?", "Erkläre mir meinen aktuellen Arbeitsschritt.", "Welche Informationen fehlen noch?"];

export function VveChat({ hidden, view = "chat", detail = "compact", floating = false, focus = "", unsaved = false, onClose }: {
    hidden: boolean; view?: string; detail?: "compact" | "detailed"; floating?: boolean;
    focus?: string; unsaved?: boolean; onClose?: () => void;
  }) {
  const [chat, setChat] = useState(emptyChat);
  const [loaded, setLoaded] = useState(false);
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [draftFiles, setDraftFiles] = useState<Record<string, ChatAttachment[]>>({});
  const [error, setError] = useState("");
  const [webEnabled, setWebEnabled] = useState(false);
  const [webQuery, setWebQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileRead = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const pending = useRef<{ id: string; controller: AbortController } | null>(null);
  const currentThread = chat.threads.find(t => t.id === chat.active) ?? chat.threads[0];
  const attachments = draftFiles[currentThread.id] ?? [];
  const last = currentThread.messages.at(-1);
  const canRetry = last?.role === "assistant" && ["error", "stopped"].includes(last.status ?? "");

  useEffect(() => {
    try { setChat(readChatState(localStorage.getItem(chatStorageKey))); } catch { setStorageError(true); }
    setLoaded(true);
    return () => { pending.current?.controller.abort(); fileRead.current?.abort(); };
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
  async function attachFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length || pending.current || fileRead.current) return;
    if (files.length + attachments.length > maxChatAttachments) {
      setError("Attach up to " + maxChatAttachments + " files per message.");
      return;
    }

    const controller = new AbortController();
    const threadId = currentThread.id;
    fileRead.current = controller;
    setReading(true);
    setError("");
    setNotice("");
    const parsed: ChatAttachment[] = [];
    const problems: string[] = [];
    try {
      for (const file of files) {
        if (controller.signal.aborted) return;
        try {
          if (!chatFileExtensions.some(ext => file.name.toLowerCase().endsWith(ext))) throw new Error("Choose a PDF, .docx or .xlsx file.");
          if (!file.size || file.size > maxChatFileBytes) throw new Error("Choose a document between 1 byte and 25 MB.");
          const response = await fetch("/api/chat/attachments", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream", "X-Chat-Document-Name": encodeURIComponent(file.name) },
            body: file,
            signal: controller.signal,
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "Could not read the file.");
          if (!isChatAttachment(result)) throw new Error("Could not read the document text.");
          parsed.push(result);
        } catch (problem) {
          if (controller.signal.aborted) return;
          problems.push(file.name + ": " + (problem instanceof Error ? problem.message : "Could not read the file."));
        }
      }
      setDraftFiles(current => ({ ...current, [threadId]: [...(current[threadId] ?? []), ...parsed] }));
      if (problems.length) setError(problems.join(" "));
    } finally {
      if (fileRead.current === controller) { fileRead.current = null; setReading(false); }
    }
  }

  async function sendQuestion(text: string, retry = false) {
    const question = text.trim();
    if ((!question && !attachments.length && !retry) || pending.current || fileRead.current || !loaded || !configuration?.configured) return;
    if (question.length > maxChatUserChars) {
      setError("Use a message of at most " + maxChatUserChars.toLocaleString("en-US") + " characters.");
      return;
    }
    if (webEnabled && !webQuery.trim()) { setError("Enter a public search query before sending."); return; }
    const threadId = currentThread.id, answerId = crypto.randomUUID();
    const user: ChatMessage = {
      id: crypto.randomUUID(), role: "user", content: question, status: "complete",
      ...(!retry && attachments.length ? { attachments } : {}),
    };
    const history = retry ? currentThread.messages : [...currentThread.messages, user];
    const context = chatContext(history);
    if (context.messages.at(-1)?.role !== "user") {
      setError("The message and its attachments exceed the model context. Shorten the message or remove an attachment.");
      return;
    }
    const controller = new AbortController(), requestId = crypto.randomUUID();
    pending.current = { id: requestId, controller };
    setBusy(true); setError(""); setNotice(context.shortened ? "Only the recent part of this conversation is used for this answer." : ""); followLatest.current = true;
    setChat(current => ({ ...current, threads: current.threads.map(t => t.id === threadId ? { ...t, title: t.messages.length ? t.title : (question || attachments[0]?.name || "New chat").slice(0, 80), messages: [...(retry ? t.messages.filter(m => m.id !== last?.id) : [...t.messages, user]), { id: answerId, role: "assistant", content: "", status: "generating" }] } : t) }));
    if (!retry) {
      setDraftText("");
      setDraftFiles(current => ({ ...current, [threadId]: [] }));
    }
    let completed = false;
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: context.messages, context: { view, detail, focus, unsaved }, ...(webEnabled ? { webQuery: webQuery.trim() } : {}) }), signal: controller.signal });
      if (!response.ok) { const result = await response.json(); throw new Error(result.error ?? "The chat request failed."); }
      if (!response.body) throw new Error("The response has no readable text stream.");
      for await (const raw of jsonLines(response.body, controller.signal)) {
        controller.signal.throwIfAborted();
        const event = raw as ChatEvent;
        if (event.type === "delta" && typeof event.text === "string") updateAnswer(threadId, answerId, m => ({ ...m, content: m.content + event.text }));
        else if (event.type === "error") throw new Error(event.error);
        else if (event.type === "done") {
          completed = true; updateAnswer(threadId, answerId, m => ({ ...m, status: "complete", sources: event.sources }));
          setNotice(event.truncated ? "The answer reached its length limit. You can ask the model to continue." : context.shortened ? "Only the recent part of this conversation was used." : event.notice || "Response ready.");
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
  function submitQuestion(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void sendQuestion(draftText); }
  function createThread() {
    if (pending.current || fileRead.current) return;
    const id = crypto.randomUUID();
    setChat(current => ({ active: id, threads: [{ id, title: "New chat", messages: [] }, ...current.threads] }));
    setError(""); setNotice(""); followLatest.current = true;
    setDraftText("");
    inputRef.current?.focus();
  }

  async function remember(message: ChatMessage) {
    try {
      const response = await fetch("/api/chat/knowledge", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: currentThread.title.slice(0, 180), text: message.content }) });
      if (!response.ok) throw Error();
      setNotice("Saved to workspace knowledge.");
    } catch { setError("Could not save this knowledge."); }
  }

  return <section id="chat" className={"view vivi-chat" + (floating ? " vivi-floating" : "")} aria-labelledby="chat-title" hidden={hidden}
    onKeyDown={event => { if (floating && event.key === "Escape") { onClose?.(); event.stopPropagation(); } }}>
    {floating && <div className="vivi-panel-toolbar"><a href="#chat">Open full chat</a><button type="button" className="quiet" onClick={onClose}>Close Vivi</button></div>}
    <p className="eyebrow">VvE workspace</p>
    <div className="row chat-page-heading"><h1 id="chat-title" tabIndex={-1}>Vivi</h1><span className="status">Local AI{configuration?.configured ? " · " + configuration.model : ""}</span></div>
    <p className="subtitle">Your VvE assistant · building data, workspace guidance and saved knowledge.</p>
    <div className="chat-layout">
      <aside className="card chat-history" aria-labelledby="chat-history-title">
        <div className="row"><h2 id="chat-history-title">Chat history</h2><button className="secondary" type="button" onClick={createThread} disabled={busy || reading || !loaded}>New chat</button></div>
        <div id="chat-threads">{chat.threads.map(thread => <button key={thread.id} className="thread-button" type="button" title={thread.title} disabled={busy || reading} aria-current={thread.id === currentThread.id || undefined} onClick={() => { setChat(current => ({ ...current, active: thread.id })); setError(""); setNotice(""); followLatest.current = true; focusAfterRender("thread-title"); }}>{thread.title}</button>)}</div>
        <p className="muted">Chats and the attached text excerpts are saved in this browser.</p>{storageError && <p className="form-error" role="status">Chat history could not be saved in this browser. Keep this page open to retain this session.</p>}
        <ChatMemory />
      </aside>
      <section className="card chat-conversation" aria-labelledby="thread-title">
        <div className="chat-connection"><span role="status">{checking ? "Checking local model…" : configuration?.configured ? "Local model ready" : configuration?.message || "Open the chat to check availability."}</span><button type="button" className="quiet" disabled={checking || busy} onClick={() => void checkConfiguration()}>Check again</button></div>
        <h2 id="thread-title" tabIndex={-1}>{currentThread.title}</h2>
        <div id="chat-log" ref={logRef} role="log" aria-label="Conversation" aria-live="off" onScroll={() => { const log = logRef.current; if (log) followLatest.current = log.scrollHeight - log.clientHeight - log.scrollTop < 60; }}>
          {currentThread.messages.length ? currentThread.messages.map(message => (
            <div key={message.id} className={"message " + (message.role === "user" ? "question" : "answer")}>
              <span className="message-author">{message.role === "user" ? "You" : "Vivi"}</span>
              {message.role === "user" ? <UserMessage text={message.content} />
                : <ChatMarkdown text={message.content || (message.status === "generating" ? "Generating…" : "No answer received.")} />}
              {Boolean(message.attachments?.length) && <ul className="chat-documents" aria-label="Attached documents">
                {message.attachments?.map((file, i) => <li key={file.name + i}>{file.name}{file.characters ? " · " + file.characters.toLocaleString("en-US") + " characters indexed" : ""}{file.truncated && " · partial text"}</li>)}
              </ul>}
              {message.sources?.length ? <details className="chat-sources" open={detail === "detailed"}>
                <summary>Context sources</summary><ul>{message.sources.map((source, i) => <li key={i}>
                  {source.url && /^https?:\/\//i.test(source.url) ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a> : source.title}
                  <small> · {source.kind}</small>
                </li>)}</ul>
              </details> : null}
              {message.status === "stopped" && <small>Response stopped</small>}
              {message.status === "error" && <small>Response incomplete</small>}
              {message.content && message.status !== "generating" && <button className="quiet remember-button" type="button" onClick={() => void remember(message)}>Remember this</button>}
            </div>
          )) : <div className="chat-empty"><h3>How can I help with your VvE?</h3><p className="muted">Ask about this screen or your building.</p></div>}
        </div>
        <div className="chat-composer">
          {!currentThread.messages.length && !attachments.length && <div className="suggestions" aria-label="Example questions">{prompts.map(prompt => <button key={prompt} className="secondary" type="button" disabled={busy || reading || !configuration?.configured || !loaded} onClick={() => void sendQuestion(prompt)}>{prompt}</button>)}</div>}
          {error && <p className="form-error chat-error" role="alert">{error}</p>}
          <p className="muted chat-status" role="status" aria-live="polite">{reading ? "Reading document text…" : busy ? "Generating response…" : notice}</p>
          {!busy && !reading && canRetry && <button className="quiet" type="button" disabled={!configuration?.configured} onClick={() => void sendQuestion("", true)}>Retry answer</button>}
          <div className="chat-web-controls">
            <label><input type="checkbox" checked={webEnabled} onChange={event => setWebEnabled(event.target.checked)} disabled={busy || !configuration?.webConfigured} /> Search the web</label>
            {!configuration?.webConfigured && <small>Add OLLAMA_API_KEY to enable search.</small>}
            {webEnabled && <label>Public search query<input value={webQuery} onChange={event => setWebQuery(event.target.value)} maxLength={500} disabled={busy} placeholder="e.g. RVO SVVE insulation subsidy" /><small>Only this query is sent to Ollama’s search service.</small></label>}
          </div>
          <form id="chat-form" onSubmit={submitQuestion}>
            <label htmlFor="chat-input">Your message</label>
            {attachments.length > 0 && (
              <ul className="chat-documents chat-draft-files" aria-label="Files to send">
                {attachments.map((file, index) => (
                  <li key={file.name + index}>
                    <span>{file.name}</span>
                    {file.truncated && <span className="chat-document-note">Partial text · document limit reached</span>}
                    <button className="quiet" type="button" aria-label={"Remove " + file.name} disabled={reading || busy} onClick={() => {
                      setDraftFiles(current => ({ ...current, [currentThread.id]: (current[currentThread.id] ?? []).filter((_, i) => i !== index) }));
                    }}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="chat-input">
              <textarea id="chat-input" ref={inputRef} value={draftText} onChange={event => setDraftText(event.target.value)}
                required={!attachments.length} maxLength={maxChatUserChars} rows={2} autoComplete="off"
                disabled={busy || !loaded} placeholder="Write a message…" aria-describedby="chat-composer-hint"
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!reading) event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              {busy ? <button className="secondary" type="button" onClick={() => pending.current?.controller.abort()}>Stop response</button>
                : <button className="primary" type="submit" disabled={!loaded || reading || !configuration?.configured}>Send</button>}
            </div>
            <div className="chat-attachment-controls">
              <input ref={fileInputRef} type="file" accept={chatFileExtensions.join(",")} multiple hidden onChange={event => void attachFiles(event)} />
              <button className="secondary" type="button" disabled={!loaded || busy || reading || attachments.length >= maxChatAttachments} onClick={() => fileInputRef.current?.click()}>Attach documents</button>
              <span className="muted">PDF, .docx, .xlsx · up to {maxChatAttachments} files, 25 MB each</span>
            </div>
            <p className="muted composer-hint" id="chat-composer-hint">
              Enter to send · Shift + Enter for a new line · {draftText.length.toLocaleString("en-US")} / {maxChatUserChars.toLocaleString("en-US")} characters
            </p>
          </form>
        </div>
      </section>
    </div>
  </section>;
}
