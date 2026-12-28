export class WebSearchError extends Error {}

export type WebSource = { title: string; url: string; text: string };

export async function searchWeb(query: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<WebSource[]> {
  const key = process.env.OLLAMA_API_KEY?.trim();
  if (!key) throw new WebSearchError("Add OLLAMA_API_KEY on the server to enable web search.");
  const response = await fetcher("https://ollama.com/api/web_search", {
    method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ query: query + " Netherlands -site:.de", max_results: 5 }),
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 10000);
    const status = " (HTTP " + response.status + ").";
    if (/verif.{0,50}email|email.{0,50}verif/i.test(body)) {
      throw new WebSearchError("Ollama requires a verified email address. Verify your email in your Ollama account and try again" + status);
    }
    if (response.status === 401) throw new WebSearchError("Ollama rejected the API key. Check that the complete active key is saved as OLLAMA_API_KEY, then restart the Next.js server" + status);
    if (response.status === 403) throw new WebSearchError("Ollama refused web-search access for this account or key. Check your account status and web-search access in Ollama" + status);
    if (response.status === 429) throw new WebSearchError("Ollama's web-search request or usage limit was reached. Wait and check your Ollama usage" + status);
    if (response.status === 402) throw new WebSearchError("Ollama requires additional account quota or billing access for this search. Check your Ollama account" + status);
    if (response.status >= 500) throw new WebSearchError("Ollama's web-search service returned a server error. Try again later" + status);
    throw new WebSearchError("Ollama could not process this web search. Check the public search query" + status);
  }
  const data = await response.json();
  if (!Array.isArray(data?.results)) throw new WebSearchError("Web search returned unreadable results.");
  return data.results.flatMap((item: Record<string, unknown>): WebSource[] => {
    if (typeof item.title !== "string" || typeof item.url !== "string" || typeof item.content !== "string") return [];
    try {
      const url = new URL(item.url);
      if (!["https:", "http:"].includes(url.protocol) || /\.de$/i.test(url.hostname)) return [];
    } catch { return []; }
    return [{ title: item.title.slice(0, 250), url: item.url, text: item.content.slice(0, 2000) }];
  }).slice(0, 5);
}

/** Enrich the leading search result with actual page text, not just its snippet.
 * A failed fetch leaves the original excerpt usable without claiming a full read.
 */
export async function fetchWebSource(source: WebSource, query: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<WebSource> {
  const key = process.env.OLLAMA_API_KEY?.trim();
  if (!key) return source;
  const url = new URL(source.url);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || !url.hostname.includes(".") || /^\d+(?:\.\d+){3}$/.test(url.hostname)) return source;
  try {
    const response = await fetcher("https://ollama.com/api/web_fetch", {
      method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ url: source.url }),
    });
    if (!response.ok) return source;
    const page = await response.json();
    if (typeof page?.content !== "string" || !page.content.trim()) return source;
    const text = page.content.slice(0, 100000);
    const terms = [...new Set(query.toLowerCase().match(/[\p{L}]{4,}/gu) ?? [])];
    const sections = [];
    for (let start = 0; start < text.length; start += 1800) {
      const excerpt = text.slice(start, start + 1900);
      const normalized = excerpt.toLowerCase();
      sections.push({ start, excerpt, rank: terms.reduce((n, term) => n + Number(normalized.includes(term)), 0) });
    }
    const selected = sections.sort((a, b) => b.rank - a.rank).slice(0, 3).sort((a, b) => a.start - b.start);
    return { ...source, text: source.text + "\n\nSelected passages from retrieved page:\n" + selected.map(part => part.excerpt).join("\n[…]\n") };
  } catch {
    signal.throwIfAborted();
    return source;
  }
}
