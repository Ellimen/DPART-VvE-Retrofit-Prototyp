export type WebSource = { title: string; url: string; text: string };

export async function searchWeb(query: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<WebSource[]> {
  const key = process.env.OLLAMA_API_KEY;
  if (!key) throw new Error("Add OLLAMA_API_KEY on the server to enable web search.");
  const response = await fetcher("https://ollama.com/api/web_search", {
    method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ query, max_results: 5 }),
  });
  if (!response.ok) throw new Error("Ollama web search is unavailable. Check your API key and search quota.");
  const data = await response.json();
  if (!Array.isArray(data?.results)) throw new Error("Web search returned unreadable results.");
  return data.results.flatMap((item: Record<string, unknown>): WebSource[] => {
    if (typeof item.title !== "string" || typeof item.url !== "string" || typeof item.content !== "string") return [];
    try { if (!["https:", "http:"].includes(new URL(item.url).protocol)) return []; } catch { return []; }
    return [{ title: item.title.slice(0, 250), url: item.url, text: item.content.slice(0, 2000) }];
  }).slice(0, 5);
}
