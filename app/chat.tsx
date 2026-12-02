import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  chatAnswer, initialChat, sampleQuoteExchange, ui,
  type ChatState, type Message, type ProjectState,
} from "./prototype";
import { Dialog, focusAfterRender, SourceButton, type OpenDocument } from "./project-ui";

const chatStorageKey = "renovatie-eindhoven-en-v1-chats";

function readChat(): ChatState {
  try {
    const saved: ChatState | null = JSON.parse(localStorage.getItem(chatStorageKey) ?? "null");
    if (saved?.threads?.some((thread) => thread.id === saved.active)) return saved;
  } catch {
    // Start with the sample conversations if browser storage is unavailable.
  }
  return initialChat;
}

function ChatMessage({
  message, quoteAdded, onOpen, onImport,
}: {
  message: Message;
  quoteAdded: boolean;
  onOpen: OpenDocument;
  onImport: () => void;
}) {
  if (message.kind === "question") {
    return (
      <div className="message question">
        <p>{message.text}</p>
        {message.attachment && <span className="chat-file">{message.attachment}</span>}
      </div>
    );
  }

  const offerImported = message.offer && quoteAdded;
  const destination = offerImported ? "feasibility" : message.destination;
  const destinationLabel = offerImported ? ui.view : destination === "workflow" ? ui.workflowLink : ui.stepLink;

  return (
    <div className="message answer">
      <p>{message.text}</p>
      {message.refs?.map(([id, page]) => <SourceButton key={id + ":" + page} id={id} page={page} onOpen={onOpen} />)}
      {message.links?.map(([label, url]) => (
        <a key={url} className="source" href={url} target="_blank" rel="noopener noreferrer">{label}</a>
      ))}
      {offerImported && <p className="import-status">{ui.imported}</p>}
      {destination && <a className="source" href={"#" + destination}>{destinationLabel}</a>}
      {message.offer && !quoteAdded && <button className="secondary" type="button" onClick={onImport}>{ui.import}</button>}
    </div>
  );
}

export function VveChat({
  hidden, state, onOpen, onImport,
}: {
  hidden: boolean;
  state: ProjectState;
  onOpen: OpenDocument;
  onImport: () => void;
}) {
  const [chat, setChat] = useState(initialChat);
  const [loaded, setLoaded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const attachmentDialog = useRef<HTMLDialogElement>(null);
  const currentThread = chat.threads.find((thread) => thread.id === chat.active) ?? chat.threads[0];

  useEffect(() => {
    setChat(readChat());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(chat));
    } catch {
      // Chat remains available in the current page.
    }
  }, [chat, loaded]);

  useEffect(() => {
    if (!hidden && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [chat, hidden, state.quoteAdded]);

  function recordExchange(messages: Message[]) {
    setChat((current) => ({
      ...current,
      threads: current.threads.map((thread) => thread.id === current.active ? {
        ...thread,
        title: thread.messages.length ? thread.title : messages[0].text,
        messages: [...thread.messages, ...messages],
      } : thread),
    }));
  }

  function sendQuestion(text: string) {
    const question = text.trim().slice(0, 500);
    if (!question) return;
    recordExchange([{ kind: "question", text: question }, { kind: "answer", ...chatAnswer(question, state) }]);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.focus();
    }
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sendQuestion(inputRef.current?.value ?? "");
  }

  function createThread() {
    const timestamp = Date.now();
    setChat((current) => {
      const id = timestamp + "-" + current.threads.length;
      return { active: id, threads: [{ id, title: ui.newTitle, messages: [] }, ...current.threads] };
    });
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.focus();
    }
  }

  return (
    <>
      <section id="chat" className="view" aria-labelledby="chat-title" hidden={hidden}>
        <p className="eyebrow">Solar project · VvE Den Hof</p>
        <div className="row chat-page-heading">
          <h1 id="chat-title" tabIndex={-1}>VvE chat</h1><span className="status sim">Simulated AI</span>
        </div>
        <p className="subtitle">Ask about the solar project, the workflow or the documents.</p>
        <div className="chat-layout">
          <aside className="card chat-history" aria-labelledby="chat-history-title">
            <div className="row">
              <h2 id="chat-history-title">Chat history</h2>
              <button className="secondary" type="button" onClick={createThread}>New chat</button>
            </div>
            <div id="chat-threads">
              {chat.threads.map((thread) => (
                <button key={thread.id} className="thread-button" type="button" title={thread.title}
                  aria-current={thread.id === currentThread.id || undefined} onClick={() => {
                    setChat((current) => ({ ...current, active: thread.id }));
                    focusAfterRender("thread-title");
                  }}
                >{thread.title}</button>
              ))}
            </div>
            <p className="muted">Chats are saved in this browser.</p>
          </aside>
          <section className="card chat-conversation" aria-labelledby="thread-title">
            <h2 id="thread-title" tabIndex={-1}>{currentThread.title}</h2>
            <div id="chat-log" ref={logRef} role="log" aria-label="Chat history" aria-live="polite">
              {currentThread.messages.length ? currentThread.messages.map((message, index) => (
                <ChatMessage key={currentThread.id + "-" + index}
                  message={message} quoteAdded={state.quoteAdded} onOpen={onOpen} onImport={() => {
                    onImport();
                    requestAnimationFrame(() => logRef.current?.querySelector<HTMLAnchorElement>('a[href="#feasibility"]')?.focus());
                  }}
                />
              )) : <div className="message answer"><p>{ui.intro}</p></div>}
            </div>
            <div className="chat-composer">
              <div className="suggestions" aria-label="Example questions">
                {ui.prompts.map((prompt) => (
                  <button key={prompt} className="secondary" type="button" onClick={() => sendQuestion(prompt)}>{prompt}</button>
                ))}
              </div>
              <form id="chat-form" onSubmit={submitQuestion}>
                <label htmlFor="chat-input">Your question</label>
                <div className="chat-input">
                  <input id="chat-input" ref={inputRef} required maxLength={500} autoComplete="off" placeholder="Ask about the project or workflow …" />
                  <button className="primary" type="submit">Send</button>
                </div>
              </form>
              <button className="quiet chat-attach" type="button" onClick={() => attachmentDialog.current?.showModal()}>
                <span aria-hidden="true">＋</span> Attach file (demo)
              </button>
            </div>
          </section>
        </div>
      </section>
      <Dialog id="chat-attachment" title="Attach a sample file" dialogRef={attachmentDialog}>
        <p>Choose a sample file to try the workflow.</p>
        <button className="secondary" type="button" onClick={() => {
          recordExchange(sampleQuoteExchange(ui.quoteQuestion));
          attachmentDialog.current?.close();
          inputRef.current?.focus();
        }}>{ui.quoteFile}</button>
      </Dialog>
    </>
  );
}
