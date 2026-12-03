import { useState } from "react";
type Entry = { id: string; title: string; kind: string; characters: number };

export function ChatMemory() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  async function load() {
    try {
      const response = await fetch("/api/chat/knowledge", { cache: "no-store" });
      if (!response.ok) throw Error();
      setEntries(await response.json()); setError("");
    } catch { setError("Could not load saved knowledge."); }
  }
  async function remove(id: string) {
    try {
      const response = await fetch("/api/chat/knowledge?id=" + encodeURIComponent(id), { method: "DELETE" });
      if (!response.ok) throw Error();
      await load();
    } catch { setError("Could not remove this entry."); }
  }
  return <details className="chat-memory" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>Workspace knowledge</summary>
    <p className="muted">Saved notes and document text are available to Vivi across chats.</p>
    {error && <p role="alert">{error}</p>}
    <ul>{entries.map(entry => <li key={entry.id}><span>{entry.title} · {entry.characters.toLocaleString("en-US")} characters</span>
      <button type="button" className="quiet" onClick={() => void remove(entry.id)}>Remove from knowledge</button></li>)}</ul>
  </details>;
}
