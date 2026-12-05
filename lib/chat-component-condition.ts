import type { Assessment } from "./assessment-model.ts";
import type { ChatInput } from "./chat-model.ts";

/** Resolve a plainly requested score without asking the model to invent access rules. */
export function statedComponentCondition(messages: ChatInput[], record: Assessment) {
  const recent = messages.slice(-5), last = recent.at(-1);
  if (last?.role !== "user") return null;
  const text = last.content;
  if (/\b(?:do not|don't|don’t|never|niet|nicht|example|hypothetical)\b|\bhow (?:do|can|would) i\b|\bwie (?:kann|soll|würde) ich\b/i.test(text)) return null;
  if (!/\b(?:set|change|update|assign|give|record|enter|geben|gib|setz\w*|änder\w*|aender\w*|eintrag\w*|eintragen|wijzig\w*|geef)\b/i.test(text)) return null;
  const match = text.match(/\b(?:condition(?:\s+score)?|zustand(?:swert|sscore)?|score|core|conditie)\b\s*(?:(?:of|to|von|auf|a|an|een|van|op|mit|=|:)\s*){0,3}([1-6])\b/i);
  if (!match) return null;
  const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
  const mentions = (name: string) => new RegExp("(?:^|[^\\p{L}\\p{N}])" + normalize(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:$|[^\\p{L}\\p{N}])", "u").test(normalize(text));
  const matches = record.components.filter(row => row.name && mentions(row.name));
  const longest = Math.max(0, ...matches.map(row => normalize(row.name).length));
  const candidates = matches.filter(row => normalize(row.name).length === longest);
  const located = candidates.filter(row => row.location && normalize(text).includes(normalize(row.location)));
  const targets = located.length ? located : candidates;
  if (!targets.length) return null;
  return targets.length === 1 ? { component: targets[0], value: Number(match[1]), source: "user-" + (recent.length - 1), quote: text.trim().slice(0, 500) } : { ambiguous: true as const };
}
