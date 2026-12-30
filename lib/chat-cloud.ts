import { ImportError } from "./mjop-common.ts";

export const cloudChatUrl = "https://ollama.com";
export function cloudChatModel() {
  return process.env.OLLAMA_CLOUD_CHAT_MODEL?.trim() || "gemma4:31b";
}
export function cloudChatConfigured() {
  return Boolean(process.env.OLLAMA_API_KEY?.trim());
}
export function cloudChatSettings() {
  if (!cloudChatConfigured()) throw new ImportError("Cloud chat needs OLLAMA_API_KEY on the server.", 503);
  const model = cloudChatModel();
  if (!/^[\w.\-/:]+$/.test(model)) throw new ImportError("Choose a valid Ollama Cloud model in OLLAMA_CLOUD_CHAT_MODEL.", 503);
  return { model, baseUrl: cloudChatUrl, thinking: true, thinkingControl: false, vision: false };
}
/** Direct hosted API: no local Ollama proxy and no fallback to local inference. */
export function cloudChatFetcher(fetcher: typeof fetch = fetch): typeof fetch {
  return async (url, init) => {
    if (String(url) !== cloudChatUrl + "/api/chat") throw Error("Unexpected cloud model destination.");
    const key = process.env.OLLAMA_API_KEY?.trim();
    if (!key) throw new ImportError("Cloud chat needs OLLAMA_API_KEY on the server.", 503);
    const headers = new Headers(init?.headers);
    headers.set("Authorization", "Bearer " + key);
    const body = JSON.parse(String(init?.body));
    // Hosted models do not support enforced structured outputs. Request JSON
    // in the prompt instead; existing schema/evidence validators still apply.
    if (body.format) {
      body.messages[0].content += "\nReturn only a valid JSON object, no Markdown or explanation."
        + (typeof body.format === "object" ? "\nRequired JSON schema: " + JSON.stringify(body.format) : "");
      delete body.format;
    }
    delete body.keep_alive;
    delete body.options?.num_ctx;
    const response = await fetcher(url, { ...init, headers, body: JSON.stringify(body), redirect: "error" });
    if (body.stream || !response.ok) return response;
    const result = await response.json();
    if (typeof result?.message?.content === "string") {
      const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(result.message.content);
      if (fenced) result.message.content = fenced[1];
    }
    return Response.json(result);
  };
}
