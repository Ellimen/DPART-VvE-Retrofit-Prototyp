import type { ChatInput } from "./chat-model.ts";
import { openKnowledge, type KnowledgeSource } from "./chat-knowledge.ts";
import { ValidationError } from "./assessment-model.ts";

export type ChangeSource = { id: string; title: string; text: string; image: boolean; complete: boolean };
export const quoteText = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim();

export function allChangeDocuments(text: string) {
  return !/\b(?:not|nicht|geen)\s+(?:all|alle|both|beide)\b/i.test(text)
    && /\b(?:all|both|alle|beide)\s+(?:(?:the|uploaded|attached|previous|hochgeladenen|angeh.ngten)\s+)*(?:documents?|files?|attachments?|pdfs?|dateien|dokumente)\b/i.test(text);
}

/** Models select passage IDs; the server keeps the exact source wording. */
export function changePassages(sources: ChangeSource[]) {
  const passages: { id: string; source: string; quote: string }[] = [];
  const annotated = sources.map(source => {
    const blocks: string[] = [];
    for (let start = 0; start < source.text.length;) {
      let end = Math.min(start + 800, source.text.length);
      if (end < source.text.length) {
        const boundary = Math.max(source.text.lastIndexOf("\n", end), source.text.lastIndexOf(" ", end));
        if (boundary > start + 400) end = boundary;
      }
      const quote = source.text.slice(start, end).trim();
      if (quote.length) {
        const id = "p" + passages.length;
        passages.push({ id, source: source.id, quote });
        blocks.push("[" + id + "]\n" + quote);
      }
      if (end === source.text.length) break;
      start = end - 120;
    }
    return { ...source, text: blocks.join("\n") };
  });
  return { sources: annotated, passages };
}

/** Use the stored extraction for every supported format, including older uploads. */
export function changeSources(messages: ChatInput[], retrieved: KnowledgeSource[] = [], documentIds: string[] = []): ChangeSource[] {
  const recent = messages.slice(-5);
  const sources: ChangeSource[] = recent.flatMap((message, index) => message.role === "user" ? [{ id: "user-" + index, title: "Your message", text: message.content.slice(-4000), image: false, complete: message.content.length <= 4000 }] : []);
  const attached = messages.flatMap(message => message.role === "user" ? message.attachments ?? [] : []);
  const latest = messages.findLast(message => message.role === "user");
  const currentFiles = latest?.attachments ?? [];
  const previousFiles = messages.findLast(message => message.role === "user" && message.attachments?.length)?.attachments ?? [];
  const combine = allChangeDocuments(latest?.content ?? "");
  const found = retrieved.filter(row => row.kind === "document").flatMap(row => { const id = row.id.match(/^doc-[a-f0-9]{64}/)?.[0]; return id ? [id] : []; });
  const candidates = [...new Set([...found, ...documentIds, ...attached.flatMap(row => row.documentId ? [row.documentId] : [])])].reverse();
  const query = "scenario option investment budget cost additional gross savings generation renovation kosten szenario investering besparing " + (recent.at(-1)?.content ?? "").slice(-1000);
  const db = openKnowledge();
  try {
    const text = latest?.content.toLocaleLowerCase() ?? "";
    const namedFiles = attached.filter(file => text.includes(file.name.toLocaleLowerCase()));
    const namedIds = candidates.filter(id => { const doc = db.get(id); return doc?.kind === "document" && text.includes(doc.title.toLocaleLowerCase()); });
    const selected = combine ? attached : currentFiles.length ? currentFiles : namedFiles.length ? namedFiles : namedIds.length ? [] : previousFiles;
    const ids = (combine ? candidates : currentFiles.length || selected.length ? [...new Set(selected.flatMap(file => file.documentId ? [file.documentId] : []))] : namedIds.length ? namedIds : documentIds.length ? documentIds.slice(-1) : found.slice(0, 1)).slice(0, 6);
    let remaining = 44000 - sources.reduce((sum, row) => sum + row.text.length, 0);
    for (const id of ids) {
      const doc = db.get(id);
      if (doc?.kind !== "document" || remaining < 1000) continue;
      const full = doc.text, budget = Math.min(32000, remaining);
      const passages = [...retrieved.filter(row => row.id === id || row.id.startsWith(id + "-")).map(row => row.text), ...db.search(query, 18, [id]).map(row => row.text)];
      const complete = full.length <= budget;
      const text = complete ? full : [full.slice(0, 2000), ...new Set(passages), full.slice(-1500)].join("\n[Selected source passage]\n").slice(0, budget);
      sources.push({ id, title: doc.title, text, complete, image: /\.(?:png|jpe?g|webp)$/i.test(doc.title) });
      remaining -= text.length;
    }
    for (const [index, attachment] of selected.filter(row => !row.documentId).slice(-3).entries()) {
      if (remaining < 1000) break;
      const text = attachment.text.slice(0, Math.min(12000, remaining)); remaining -= text.length;
      sources.push({ id: "attachment-" + index, title: attachment.name, text, image: /\.(?:png|jpe?g|webp)$/i.test(attachment.name), complete: !attachment.truncated && text.length === attachment.text.length });
    }
  } finally { db.close(); }
  return sources;
}

export function sourceNumbers(text: string): number[] {
  const values = new Set<number>();
  for (const [raw] of text.matchAll(/(?<![\p{L}\d])(?:-?\d{1,3}(?:[., \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?|-?\d+(?:[.,]\d+)?)(?![\p{L}\d])/gu)) {
    const token = raw.replace(/[ \u00a0\u202f]/g, "");
    if (/^-?\d+(?:\.\d+)?$/.test(token)) values.add(Number(token));
    if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(token)) values.add(Number(token.replaceAll(",", "")));
    if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(token)) values.add(Number(token.replaceAll(".", "").replace(",", ".")));
    if (/^-?\d+,\d+$/.test(token)) values.add(Number(token.replace(",", ".")));
  }
  return [...values];
}

export type ChangeEvidence = { field: string; source: string; quote: string };
export function checkedEvidence(evidence: ChangeEvidence[], sources: ChangeSource[]) {
  return evidence.map(proof => {
    const source = sources.find(row => row.id === proof.source);
    if (!source || !quoteText(source.text).includes(quoteText(proof.quote))) throw new ValidationError("A source quote could not be verified. Ask for a new preview using the attachment.");
    return { ...proof, title: source.title, image: source.image };
  });
}

export function requireSourceNumber(field: string, value: unknown, evidence: ReturnType<typeof checkedEvidence>, sources: ChangeSource[]) {
  if (value === null) return;
  const typed = sources.filter(row => row.id.startsWith("user-")).some(row => sourceNumbers(row.text).includes(value as number));
  const supported = evidence.some(proof => proof.field === field && sourceNumbers(proof.quote).includes(value as number) && !/\b(?:unreadable|illegible|unleserlich|onleesbaar)\b|\[\?\]/i.test(proof.quote) && !(proof.image && /\b(?:uncertain|unsicher|onzeker)\b/i.test(proof.quote)));
  if (typeof value !== "number" || !Number.isFinite(value) || !typed && !supported) throw new ValidationError("Supply the estimate in a message or a verifiable attachment quote before entering it through chat. Missing support for " + field + ".");
}
