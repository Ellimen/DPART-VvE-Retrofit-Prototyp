import { useEffect, useRef, useState, type FormEvent } from "react";
import { focusAfterRender } from "./project-ui";
import { chatAnswer, chatPrompts, initialChat, stepFor, type ChatState, type Message } from "./story";

const chatStorageKey = "vve-den-hof-feasibility-v1-chat";

function readChat(): ChatState {
  try {
    const saved: ChatState | null = JSON.parse(localStorage.getItem(chatStorageKey) ?? "null");
    if (saved?.threads?.some((thread) => thread.id === saved.active)) return saved;
  } catch {
    // Start with the sample conversation if browser storage is unavailable.
  }
  return initialChat;
}

function ChatMessage({ message }: { message: Message }) {
  const step = message.kind === "answer" && message.step ? stepFor(message.step) : undefined;
  return (
    <div className={"message " + message.kind}>
      <p>{message.text}</p>
      {step && <a className="source" href={"#" + step.view}>{step.id} · {step.title}</a>}
    </div>
  );
}

export function VveChat({ hidden }: { hidden: boolean }) {
  const [chat, setChat] = useState(initialChat);
  const [loaded, setLoaded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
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
  }, [chat, hidden]);

  function clearQuestion() {
    if (!inputRef.current) return;
    inputRef.current.value = "";
    inputRef.current.focus();
  }

  function sendQuestion(text: string) {
    const question = text.trim().slice(0, 500);
    if (!question) return;
    const messages: Message[] = [{ kind: "question", text: question }, { kind: "answer", ...chatAnswer(question) }];
    setChat((current) => ({
      ...current,
      threads: current.threads.map((thread) => thread.id === current.active ? {
        ...thread,
        title: thread.messages.length ? thread.title : question,
        messages: [...thread.messages, ...messages],
      } : thread),
    }));
    clearQuestion();
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sendQuestion(inputRef.current?.value ?? "");
  }

  function createThread() {
    const timestamp = Date.now();
    setChat((current) => {
      const id = timestamp + "-" + current.threads.length;
      return { active: id, threads: [{ id, title: "New chat", messages: [] }, ...current.threads] };
    });
    clearQuestion();
  }

  return (
    <section id="chat" className="view" aria-labelledby="chat-title" hidden={hidden}>
      <p className="eyebrow">Retrofit project · VvE Den Hof</p>
      <div className="row chat-page-heading">
        <h1 id="chat-title" tabIndex={-1}>VvE chat</h1><span className="status sim">Simulated AI</span>
      </div>
      <p className="subtitle">Ask about the study, the insulation scenarios or the D2 decision brief.</p>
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
              <ChatMessage key={currentThread.id + "-" + index} message={message} />
            )) : <div className="message answer"><p>Ask a question or try an example.</p></div>}
          </div>
          <div className="chat-composer">
            <div className="suggestions" aria-label="Example questions">
              {chatPrompts.map((prompt) => (
                <button key={prompt} className="secondary" type="button" onClick={() => sendQuestion(prompt)}>{prompt}</button>
              ))}
            </div>
            <form id="chat-form" onSubmit={submitQuestion}>
              <label htmlFor="chat-input">Your question</label>
              <div className="chat-input">
                <input id="chat-input" ref={inputRef} required maxLength={500} autoComplete="off" placeholder="Ask about the study or project workflow …" />
                <button className="primary" type="submit">Send</button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </section>
  );
}
