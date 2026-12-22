import { useProject } from "./project-context";
import { useState } from "react";
type Entry = { id: string; title: string; kind: string; characters: number };

export function ChatMemory() {
  const project = useProject();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  async function load() {
    try {
      const response = await project.request("/api/chat/knowledge", { cache: "no-store" });
      if (!response.ok) throw Error();
      setEntries(await response.json()); setError("");
    } catch { setError("Could not load saved knowledge."); }
  }
  async function remove(id: string) {
    try {
      const response = await project.request("/api/chat/knowledge?id=" + encodeURIComponent(id), { method: "DELETE" });
      if (!response.ok) throw Error();
      await load();
    } catch { setError("Could not remove this entry."); }
  }
  return <details className="chat-memory" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>Saved details</summary>
    {error && <p role="alert">{error}</p>}
    <ul>{entries.map(entry => <li key={entry.id}><span>{entry.title}</span>
      <button type="button" className="quiet" onClick={() => void remove(entry.id)}>Forget</button></li>)}</ul>
  </details>;
}
