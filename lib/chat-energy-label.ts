import type { ChatInput } from "./chat-model.ts";
import { energyLabels } from "./energy-label.ts";

const topic = /\b(?:energy\s*(?:label|level|class)|(?:e|er)nergie\s*(?:label|level|klasse)|epc\s*label)\b/i;
const statement = /\b(?:(?:i|we)\s+(?:have|got)|(?:my|our)\s+(?:energy\s*)?label\s+is|ich\s+habe|wir\s+haben|(?:mein|unser)\w*\s+(?:energie\s*)?label\s+ist|(?:ik|wij|we)\s+heb(?:ben)?|(?:ons|onze|mijn)\s+energielabel\s+is)\b/i;
const edit = /\b(?:set|change|update|record|save|enter|store|eintragen|speichern|ändern|aendern|übernehmen|uebernehmen|wijzig|wijzigen|opslaan|invullen)\b/i;
const confirmation = /^(?:yes(?: please)?|please do|go ahead|ja(?: bitte| graag)?|gerne|bitte|doe maar|graag|kannst du das (?:nicht )?(?:selbst|selber)\??)[.!\s]*$/i;
const uncertain = /\b(?:if|would|could have|might|maybe|suppose|example|perhaps|wenn|wäre|waere|vielleicht|beispiel|angenommen|als|misschien|voorbeeld|appartement|apartment|wohnung|flat|unit|target|goal|ziel|streef|neighbor|neighbour|nachbar|buren)\b/i;

/** Only explicit personal/building label statements become previews, never saves. */
export function statedEnergyLabel(recent: ChatInput[]): { value: string; source: string; quote: string } | null {
  const last = recent.at(-1);
  if (last?.role !== "user") return null;
  const text = last.content.trim();
  if (text.length > 500) return null;
  const confirming = confirmation.test(text);
  const index = confirming ? recent.findLastIndex((message, i) => i < recent.length - 1 && message.role === "user" && !confirmation.test(message.content.trim())) : recent.length - 1;
  const message = recent[index];
  if (!message || message.role !== "user" || message.content.length > 500 || message.attachments?.length) return null;
  const quote = message.content.trim();
  if (/\?/.test(quote) && !edit.test(quote) || /^(?:do i|do we|can i|can we|habe ich|haben wir|heb ik)\b/i.test(quote)) return null;
  if (uncertain.test(quote) || /\b(?:not|nicht|kein\w*|geen)\b/i.test(quote)) return null;
  // Uppercase bare letters avoid mistaking the English article "a" for label A.
  const matches = [...quote.matchAll(/(?<![\p{L}\p{N}+])(?:[Aa]\+{1,4}|[A-G])(?![\p{L}\p{N}+])/gu)];
  const values = [...new Set(matches.map(match => match[0].toUpperCase()))];
  if (values.length !== 1 || !energyLabels.some(label => label === values[0])) return null;
  const context = [...recent.slice(Math.max(0, index - 2), index), ...(confirming ? recent.slice(index + 1) : [])].map(item => item.content).join(" ");
  const hasTopic = topic.test(quote) || topic.test(context);
  if (!hasTopic) return null;
  const bare = quote.replace(matches[0][0], "").replace(/[\s.!:;()😊🙂👍]+/gu, "") === "";
  if (!(statement.test(quote) || bare || topic.test(quote) && edit.test(quote))) return null;
  // A combined edit must go through the general planner so no other field is lost.
  if (/\b(?:and|und|en)\b/i.test(quote) || /\d/.test(quote)) return null;
  return { value: values[0], source: "user-" + index, quote };
}
