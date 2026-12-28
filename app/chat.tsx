"use client";

import { stepQuestionForScope, type StepQuestion } from "../lib/step-prompts";
import { scenarioDocumentHelp } from "../lib/scenario-documents";
import { useProject } from "./project-context";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  chatContext, chatFileExtensions, chatStorageKey, stepChatStorageKey, emptyChat, isChatAttachment, jsonLines,
  maxChatAttachments, maxChatFileBytes, maxChatUserChars, readChatState, deleteChatThread,
  type ChatAttachment, type ChatEvent, type ChatMessage,
} from "../lib/chat-model";
import { ChatMarkdown, UserMessage } from "./chat-markdown";
import { ChatMemory } from "./chat-memory";
import { ChatChanges } from "./chat-changes";
import { ChatAttachments } from "./chat-attachments";
import { focusAfterRender } from "./project-ui";
import { demoResetStartEvent, isDemoResetReload } from "../lib/demo-browser";
import { Icon } from "./icons";

type Configuration = { configured: boolean; model: string; message?: string; webConfigured?: boolean; cloudModel?: string };
const prompts = ["What do you know about our building?", "Explain my current step.", "Which information is still missing?"];

export function VveChat({ hidden, view = "chat", detail = "compact", floating = false, focus = "", unsaved = false, onClose, questionRequest, onQuestionHandled, currentTodo = "", draftSummary = "", reviewConfirmation, onBusyChange, inline = false, expanded = true, onExpand, mode = "workspace", showSuggestions = true }: {
    mode?: "workspace" | "step";
    showSuggestions?: boolean;
    inline?: boolean; expanded?: boolean; onExpand?: () => void;
    hidden: boolean; view?: string; detail?: "compact" | "detailed"; floating?: boolean;
    focus?: string; unsaved?: boolean; onClose?: () => void;
    questionRequest?: StepQuestion | null; onQuestionHandled?: (id: string) => void; currentTodo?: string; draftSummary?: string; reviewConfirmation?: { checked: boolean; dirty: boolean }; onBusyChange?: (busy: boolean) => void;
  }) {
  const project = useProject();
  const storageKey = project.key(mode === "step" ? stepChatStorageKey(view) : chatStorageKey);
  const idPrefix = mode === "step" ? "step-chat" : "chat";
  const elementId = (suffix: string) => idPrefix + "-" + suffix;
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
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [threadToDelete, setThreadToDelete] = useState<{ id: string; title: string } | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileRead = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const flushChat = useRef<() => void>(() => {});
  const pending = useRef<{ id: string; controller: AbortController } | null>(null);
  const receivedQuestion = useRef("");
  const handledQuestion = useRef("");
  const canChat = Boolean(webEnabled ? configuration?.webConfigured : configuration?.configured);
  const currentThread = chat.threads.find(t => t.id === chat.active) ?? chat.threads[0];
  const attachments = draftFiles[currentThread.id] ?? [];
  const last = currentThread.messages.at(-1);
  const canRetry = last?.role === "assistant" && ["error", "stopped"].includes(last.status ?? "");

  useEffect(() => {
    try { setChat(readChatState(localStorage.getItem(storageKey))); } catch { setStorageError(true); }
    setLoaded(true);
    const stop = () => { pending.current?.controller.abort(); fileRead.current?.abort(); };
    const flush = () => flushChat.current();
    window.addEventListener("pagehide", flush);
    window.addEventListener(demoResetStartEvent, stop);
    return () => {
      stop();
      window.removeEventListener("pagehide", flush);
      window.removeEventListener(demoResetStartEvent, stop);
      flush();
    };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    let pendingWrite = true;
    const persist = () => {
      if (!pendingWrite || isDemoResetReload()) return;
      pendingWrite = false;
      try { localStorage.setItem(storageKey, JSON.stringify(chat)); setStorageError(false); }
      catch { setStorageError(true); }
    };
    const timer = setTimeout(persist, 400);
    flushChat.current = persist;
    return () => clearTimeout(timer);
  }, [chat, loaded, storageKey]);
  useEffect(() => {
    if (!hidden && followLatest.current && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [chat, hidden, busy, expanded]);
  useEffect(() => { if (!hidden && !configuration) void checkConfiguration(); }, [hidden, configuration]);
  useEffect(() => { onBusyChange?.(busy || reading); }, [busy, reading, onBusyChange]);
  useEffect(() => {
    const question = mode === "step" ? stepQuestionForScope(questionRequest, { projectId: project.id, view }) : null;
    if (!question || handledQuestion.current === question.id) return;
    if (receivedQuestion.current !== question.id) { receivedQuestion.current = question.id; setDraftText(question.text); }
    if (!hidden && loaded && canChat && !busy && !reading && !pending.current && !fileRead.current && currentTodo) {
      handledQuestion.current = question.id;
      onQuestionHandled?.(question.id);
      void sendQuestion(question.text);
    }
  }, [questionRequest, hidden, loaded, canChat, busy, reading, currentTodo, mode, project.id, view, onQuestionHandled]);

  useEffect(() => {
    const documentHelp = scenarioDocumentHelp(view);
    if (mode !== "step" || hidden || !documentHelp) return;
    const attach = (event: Event) => {
      if ((event as CustomEvent).detail?.view !== view) return;
      if (!loaded || busy || reading || attachments.length >= maxChatAttachments) { setNotice("Wait for the current attachment or response to finish, or remove an attachment before adding another."); return; }
      onExpand?.();
      if (!draftText.trim()) setDraftText(documentHelp.prompt);
      fileInputRef.current?.click();
    };
    window.addEventListener("vve:attach-step-files", attach);
    return () => window.removeEventListener("vve:attach-step-files", attach);
  }, [mode, hidden, view, loaded, busy, reading, attachments.length, draftText, onExpand]);

  async function checkConfiguration() {
    setChecking(true);
    try {
      const response = await project.request("/api/chat", { cache: "no-store" });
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
    await uploadFiles(files);
  }
  async function uploadFiles(files: File[]) {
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
          if (!chatFileExtensions.some(ext => file.name.toLowerCase().endsWith(ext))) throw new Error("Choose PDF, Word, Excel, PNG, JPEG or WebP.");
          if (!file.size || file.size > maxChatFileBytes) throw new Error("Choose a document between 1 byte and 25 MB.");
          const response = await project.request("/api/chat/attachments", {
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
    onExpand?.();
    const question = text.trim();
    if ((!question && !attachments.length && !retry) || pending.current || fileRead.current || !loaded || !canChat || mode === "step" && !currentTodo) return;
    if (question.length > maxChatUserChars) {
      setError("Use a message of at most " + maxChatUserChars.toLocaleString("en-US") + " characters.");
      return;
    }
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
      const response = await project.request("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: context.messages, documentIds: context.documentIds, context: { mode, view, detail, focus, unsaved, currentTodo, ...(reviewConfirmation ? { reviewConfirmation } : {}), ...(unsaved ? { draftSummary } : {}) }, webSearch: webEnabled, prepareChanges: true }), signal: controller.signal });
      if (!response.ok) { const result = await response.json(); throw new Error(result.error ?? "The chat request failed."); }
      if (!response.body) throw new Error("The response has no readable text stream.");
      for await (const raw of jsonLines(response.body, controller.signal)) {
        controller.signal.throwIfAborted();
        const event = raw as ChatEvent;
        if (event.type === "delta" && typeof event.text === "string") updateAnswer(threadId, answerId, m => ({ ...m, content: m.content + event.text }));
        else if (event.type === "error") throw new Error(event.error);
        else if (event.type === "done") {
          completed = true; updateAnswer(threadId, answerId, m => ({ ...m, status: "complete", sources: event.sources, changeId: event.changeId, model: event.model }));
          setNotice([event.notice, event.truncated ? "The answer reached its length limit. You can ask the model to continue." : "", context.shortened ? "Only the recent part of this conversation was used." : ""].filter(Boolean).join(" "));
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
  function deleteThread() {
    if (!threadToDelete || !loaded || pending.current || fileRead.current) return;
    const updated = deleteChatThread(chat, threadToDelete.id);
    try { localStorage.setItem(storageKey, JSON.stringify(updated)); }
    catch { setDeleteError("Could not save this deletion in your browser. Try again."); return; }
    setChat(updated);
    setStorageError(false);
    setDraftFiles(current => Object.fromEntries(Object.entries(current).filter(([id]) => id !== threadToDelete.id)));
    if (chat.active === threadToDelete.id) setDraftText("");
    setError(""); setNotice("Chat deleted."); followLatest.current = true;
    deleteDialog.current?.close();
    focusAfterRender(elementId("input"));
  }


  const content = <section id={idPrefix} translate="no" className={"view vivi-chat" + (floating ? " vivi-floating" : "") + (inline ? " vivi-inline" : "")} aria-labelledby={elementId("title")} hidden={hidden}
    onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
    onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); void uploadFiles(Array.from(event.dataTransfer.files)); } }}
    onKeyDown={event => { if (floating && event.key === "Escape") { onClose?.(); event.stopPropagation(); } }}>
    {floating && <div className="vivi-panel-toolbar"><a href="#chat">Open full chat</a><button type="button" className="quiet" onClick={onClose}>Close Mr VvE</button></div>}
    <h1 id={elementId("title")} className={floating ? "floating-chat-title" : "sr-only"} tabIndex={-1}>Mr VvE</h1>
    <div className="chat-layout">
      <aside className="card chat-history" aria-labelledby={elementId("history-title")}>
        <div className="row"><h2 id={elementId("history-title")}>Mr VvE</h2><button className="secondary" type="button" onClick={createThread} disabled={busy || reading || !loaded}>New chat</button></div>
        <div id={elementId("threads")}>{chat.threads.map(thread => <div key={thread.id} className="chat-thread-row">
          <button className="thread-button" type="button" title={thread.title} disabled={busy || reading || !loaded} aria-current={thread.id === currentThread.id || undefined} onClick={() => { setChat(current => ({ ...current, active: thread.id })); setError(""); setNotice(""); followLatest.current = true; focusAfterRender(elementId("thread-title")); }}>{thread.title}</button>
          <button className="quiet action-danger chat-thread-delete" type="button" title="Delete chat" aria-label={"Delete chat: " + thread.title} aria-haspopup="dialog" disabled={busy || reading || !loaded} onClick={() => { setThreadToDelete({ id: thread.id, title: thread.title }); setDeleteError(""); requestAnimationFrame(() => deleteDialog.current?.showModal()); }}><Icon name="trash" /></button>
        </div>)}</div>
        {storageError && <p className="form-error" role="status">Chat history could not be saved in this browser. Keep this page open to retain this session.</p>}
        {!inline && <ChatMemory />}
      </aside>
      <section className="card chat-conversation" aria-labelledby={elementId("thread-title")}>
        {!canChat && <div className="chat-connection"><span role="status">{checking ? "Connecting…" : configuration?.message || "Connecting…"}</span><button type="button" className="quiet" disabled={checking || busy} onClick={() => void checkConfiguration()}>Try again</button></div>}
        <h2 id={elementId("thread-title")} className="sr-only" tabIndex={-1}>{currentThread.title}</h2>
        <div id={elementId("log")} className="chat-log" hidden={inline && !expanded} ref={logRef} role="log" aria-label="Conversation" aria-live="off" onScroll={() => { const log = logRef.current; if (log) followLatest.current = log.scrollHeight - log.clientHeight - log.scrollTop < 60; }}>
          {currentThread.messages.length ? currentThread.messages.map(message => (
            <div key={message.id} className={"message " + (message.role === "user" ? "question" : "answer")}>
              <span className="message-author">{message.role === "user" ? "You" : "Mr VvE"}{message.role === "assistant" && message.model ? <small title={message.model}> · {message.model.startsWith("Ollama Cloud") ? "Cloud AI" : message.model === "Workspace guidance" ? "Workspace guidance" : "Local AI"}</small> : null}</span>
              {message.role === "user" ? <UserMessage text={message.content} />
                : <ChatMarkdown text={message.content || (message.status === "generating" ? "Generating…" : "No answer received.")} />}
              {Boolean(message.attachments?.length) && <ChatAttachments files={message.attachments!} />}
              {message.sources?.length ? <details className="chat-sources">
                <summary>Sources</summary><ul>{message.sources.map((source, i) => <li key={i}>
                  {source.url && /^https?:\/\//i.test(source.url) ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a> : source.title}
                </li>)}</ul>
              </details> : null}
              {message.role === "assistant" && message.changeId && <ChatChanges id={message.changeId} busy={busy || reading} detail={detail} onReplacement={changeId => updateAnswer(currentThread.id, message.id, current => ({ ...current, changeId }))} />}
              {message.status === "stopped" && <small>Response stopped</small>}
              {message.status === "error" && <small>Response incomplete</small>}
            </div>
          )) : <div className="chat-empty"><h3>How can I help with your VvE?</h3><p className="muted">Ask about this screen or your building.</p></div>}
        </div>
        <div className="chat-composer">
          {showSuggestions && !inline && !currentThread.messages.length && !attachments.length && <div className="suggestions" aria-label="Example questions">{prompts.map(prompt => <button key={prompt} className="secondary" type="button" disabled={busy || reading || !canChat || !loaded} onClick={() => void sendQuestion(prompt)}>{prompt}</button>)}</div>}
          {error && <p className="form-error chat-error" role="alert">{error}</p>}
          {inline && storageError && <p className="form-error" role="status">This step conversation could not be saved in this browser. Keep the page open to retain it.</p>}
          <p className="muted chat-status" role="status" aria-live="polite" hidden={!reading && !busy && !notice}><span>{reading ? "Reading attachment…" : busy ? (webEnabled ? "Researching with Ollama Cloud…" : "Preparing response locally…") : notice}</span></p>
          {!busy && !reading && canRetry && <button className="quiet" type="button" disabled={!canChat} onClick={() => void sendQuestion("", true)}>Retry answer</button>}

          <form id={elementId("form")} className="chat-form" onSubmit={submitQuestion}>
            <label htmlFor={elementId("input")}>Your message</label>
            {attachments.length > 0 && <ChatAttachments files={attachments} disabled={reading || busy} onRemove={index => setDraftFiles(current => ({ ...current, [currentThread.id]: (current[currentThread.id] ?? []).filter((_, i) => i !== index) }))} />}
            <input ref={fileInputRef} type="file" accept={chatFileExtensions.join(",")} multiple hidden onChange={event => void attachFiles(event)} />
            <div className="chat-input">
              <textarea id={elementId("input")} ref={inputRef} value={draftText} onChange={event => setDraftText(event.target.value)}
                onPaste={event => {
                  const images = Array.from(event.clipboardData.items).filter(item => item.kind === "file" && ["image/png", "image/jpeg", "image/webp"].includes(item.type)).map(item => item.getAsFile()).filter((file): file is File => Boolean(file));
                  if (images.length) { event.preventDefault(); void uploadFiles(images.map((file, i) => new File([file], "Screenshot-" + Date.now() + "-" + i + "." + (file.type === "image/jpeg" ? "jpg" : file.type === "image/webp" ? "webp" : "png"), { type: file.type }))); }
                }}
                required={!attachments.length} maxLength={maxChatUserChars} rows={2} autoComplete="off"
                disabled={busy || !loaded} placeholder="Write a message…" aria-describedby={draftText.length > maxChatUserChars * 0.8 ? elementId("composer-hint") : undefined}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!reading) event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div className="chat-send-controls">
                <div className="chat-action-buttons">
                  <button className="secondary" type="button" disabled={!loaded || busy || reading || attachments.length >= maxChatAttachments} title="PDF, Word, Excel or screenshots. You can also paste screenshots. Up to 3 files of 25 MB." onClick={() => fileInputRef.current?.click()}>Attach files</button>
                  {busy ? <button className="secondary" type="button" onClick={() => pending.current?.controller.abort()}>Stop response</button>
                    : <button className="primary" type="submit" disabled={!loaded || reading || !canChat || mode === "step" && !currentTodo}>Send</button>}
                </div>
                <label className="chat-web-toggle" title={configuration?.webConfigured ? "Search online and generate the answer using Ollama Cloud. Relevant project data and chat context are sent to Ollama." : "Cloud search is not configured."}>
                  <input type="checkbox" checked={webEnabled} onChange={event => setWebEnabled(event.target.checked)} disabled={busy || !configuration?.webConfigured} aria-describedby={elementId("web-status")} /> Search the web (Cloud)
                </label>
                <span id={elementId("web-status")} className="chat-web-status">{!configuration ? "Checking availability…" : !configuration.webConfigured ? "Cloud search is not configured." : webEnabled ? "Cloud AI · relevant project data and chat context sent to Ollama" : "Local AI · project context stays local"}</span>
              </div>
            </div>
            {draftText.length > maxChatUserChars * 0.8 && <p className="muted composer-hint" id={elementId("composer-hint")}>
              {draftText.length.toLocaleString("en-US") + " / " + maxChatUserChars.toLocaleString("en-US")}
            </p>}
          </form>
        </div>
      </section>
    </div>
    <dialog ref={deleteDialog} aria-labelledby={elementId("delete-title")} aria-describedby={elementId("delete-description")} onClose={() => setThreadToDelete(null)}>
      <form onSubmit={event => { event.preventDefault(); deleteThread(); }}>
        <h2 id={elementId("delete-title")}>Delete chat?</h2>
        <p id={elementId("delete-description")}>Delete “{threadToDelete?.title}” and all its messages? This cannot be undone.</p>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        <div className="chat-delete-actions"><button className="secondary" type="button" autoFocus onClick={() => deleteDialog.current?.close()}>Cancel</button><button className="primary action-danger" type="submit" disabled={busy || reading || !loaded}>Delete chat</button></div>
      </form>
    </dialog>
  </section>;
  return content;
}
