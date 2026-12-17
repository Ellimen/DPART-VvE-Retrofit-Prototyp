import type { ChatInput } from "./chat-model.ts";
import type { ChangeSource } from "./chat-change-evidence.ts";
import { allChangeDocuments } from "./chat-change-evidence.ts";
import { openKnowledge } from "./chat-knowledge.ts";
import { ValidationError } from "./assessment-model.ts";
import type { FeasibilityData } from "./feasibility-model.ts";

export type ScenarioOption = { id: string; key: string; source: string; document: string; heading: string };
const optionPattern = () => /\b(S\d{1,2}|(?:scenario|szenario|option|optie|variant|alternative)\s*[-:]?\s*(?:\d{1,2}|[A-F]))(?!\d|\.\d)\b/gi;
const keyOf = (text: string) => {
  const part = text.match(/(?:\d{1,2}|[A-F])$/i)?.[0];
  return part ? (/^\d+$/.test(part) ? "S" + Number(part) : part.toUpperCase()) : text.toUpperCase();
};
export function optionKeys(text: string) { return [...new Set([...text.matchAll(optionPattern())].map(match => keyOf(match[0])))]; }

/** Discover explicit option identities across the complete stored document, not just its RAG excerpts. */
export function scenarioImportOptions(sources: ChangeSource[], messages: ChatInput[]): ScenarioOption[] {
  const documents = sources.filter(source => !source.id.startsWith("user-"));
  const latest = messages.at(-1), attachments = latest?.role === "user" ? latest.attachments ?? [] : [];
  const attached = documents.filter(source => attachments.some(file => file.documentId === source.id || file.name === source.title));
  const named = documents.filter(source => latest?.content.toLocaleLowerCase().includes(source.title.toLocaleLowerCase()));
  const selected = allChangeDocuments(latest?.content ?? "") ? documents : attached.length ? attached : named.length ? named : documents.slice(0, 1);
  const db = openKnowledge();
  const options: ScenarioOption[] = [];
  try {
    for (const source of selected) {
      const stored = /^doc-[a-f0-9]{64}$/.test(source.id) ? db.get(source.id) : null;
      const text = stored?.kind === "document" ? stored.text : source.text;
      const found = new Map<string, { heading: string; score: number }>();
      for (const match of text.matchAll(optionPattern())) {
        const key = keyOf(match[0]);
        const start = text.lastIndexOf("\n", match.index) + 1, end = text.indexOf("\n", match.index);
        const heading = text.slice(start, end < 0 ? text.length : end).trim().slice(0, 200);
        const score = heading.toLocaleLowerCase().startsWith(match[0].toLocaleLowerCase()) ? 2 : /\/\s*S\d/i.test(heading) ? 1 : 0;
        if (!found.has(key) || score > found.get(key)!.score) found.set(key, { heading, score });
      }
      // A single passing reference is not evidence of a multi-option plan.
      if (found.size < 2) continue;
      for (const [key, value] of found) options.push({ id: source.id + "::" + key, key, source: source.id, document: source.title, heading: value.heading });
    }
  } finally { db.close(); }
  const requested = optionKeys(latest?.content ?? "");
  return requested.length && !/\ball\b|\balle\b|sämtlich|all[e]? opties/i.test(latest?.content ?? "") ? options.filter(option => requested.includes(option.key)) : options;
}

type Addition = { action: "addScenario"; title: string; sourceOption?: string };
export function checkScenarioImport<T extends { action: string; title?: string; sourceOption?: string }>(changes: T[], options: ScenarioOption[], study: FeasibilityData) {
  const additions = changes.filter(change => change.action === "addScenario") as unknown as Addition[];
  for (const row of additions) {
    if (row.sourceOption === "unlabelled") row.sourceOption = undefined;
    if (!row.sourceOption) {
      const keys = optionKeys(row.title), matching = options.filter(option => keys.includes(option.key));
      if (matching.length === 1) row.sourceOption = matching[0].id;
    }
  }
  const existing = options.filter(option => study.scenarios.some(row => row.source.includes("Document option: " + option.key + " in " + option.document + ".") || optionKeys(row.title).includes(option.key) && (!row.source || row.source.includes(option.document)) || additions.some(add => add.sourceOption === option.id && add.title.trim().toLocaleLowerCase() === row.title.trim().toLocaleLowerCase())));
  const accounted = new Set(existing.map(option => option.id));
  for (const row of additions) {
    if (!row.sourceOption && !optionKeys(row.title).some(key => options.some(option => option.key === key))) continue;
    const option = options.find(option => option.id === row.sourceOption);
    if (!option) throw new ValidationError("Give each imported scenario its supplied sourceOption ID. Include the maintenance baseline when listed.");
    if (accounted.has(option.id) && !existing.some(row => row.id === option.id)) throw new ValidationError("Include each source option exactly once.");
    accounted.add(option.id);
  }
  const missing = options.filter(option => !accounted.has(option.id));
  if (missing.length) throw new ValidationError("Source options are missing: " + missing.map(option => option.key + " (" + option.document + ")").join(", ") + ". Include every requested option, including maintenance baselines; leave unsupported estimates unknown.");
  const kept = changes.filter(change => change.action !== "addScenario" || !existing.some(option => option.id === change.sourceOption));
  if (study.scenarios.length + kept.filter(change => change.action === "addScenario").length > 20) throw new ValidationError("The complete import exceeds the limit of 20 scenarios. Ask to import a smaller named selection; no scenarios were silently omitted.");
  return { changes: kept, coverage: { total: options.length, added: kept.filter(change => change.action === "addScenario").length, existing: existing.length, options: options.map(option => option.key), unlabelled: additions.some(row => !row.sourceOption) } };
}
