import { isReadOnlyStepQuestion } from "./step-prompts.ts";
import { decisionDraftFields, scenarioDecisionDraftFields } from "./decision-draft.ts";

// A greeting or capability question is not confirmation of a previous edit.
// Match complete messages, so "Hi, please draft the reason" still works normally.
export function conversationOpening(text: string): "greeting" | "thanks" | "capabilities" | null {
  const clean = text.normalize("NFKC").toLowerCase().trim().replace(/(?:[:;]-?[)d]|[🙂😊👋])\s*$/u, "").replace(/[.!?,:;]+/g, " ").replace(/\s+/g, " ").trim();
  const greeting = /^(?:hi|hello|hey|hallo|moin|guten tag|guten morgen|guten abend|good morning|good afternoon|good evening|hoi|goedemorgen|goedenavond)(?: mr vve)?$/;
  if (greeting.test(clean)) return "greeting";
  if (/^(?:thanks|thank you|thanks a lot|danke|vielen dank|dankeschön|danke schön|bedankt|dank je(?: wel)?|merci)(?: very much)?(?: mr vve)?$/.test(clean)) return "thanks";
  const question = clean.replace(/^(?:hi|hello|hey|hallo|moin|hoi)(?: mr vve)?\s+/, "");
  if (/^(?:what can you (?:do|tell me|help me with)|how can you help(?: me)?|who are you|what are you|was kannst du (?:mir erzählen|mir sagen|tun|machen)|wobei kannst du mir helfen|wie kannst du mir helfen|wer bist du|wat kun je (?:doen|me vertellen)|waarmee kun je me helpen|wie ben je)(?: here| for me| hier)?$/.test(question)) return "capabilities";
  return null;
}

export function openingAnswer(kind: NonNullable<ReturnType<typeof conversationOpening>>) {
  if (kind === "thanks") return "You're welcome! Let me know if you have another question.";
  if (kind === "greeting") return "Hi! How can I help you with your renovation project today?";
  return "Hi! I'm Mr VvE, your renovation assistant. I can explain your building information, help you navigate the renovation process, compare scenarios, and draft text or data for your review when you ask me to. What would you like to know?";
}

export function allowsChangePlanning(text: string, hasAttachments = false) {
  if (isReadOnlyStepQuestion(text) || (!hasAttachments && (conversationOpening(text) || /^[\s?!.,;:]+$/.test(text.trim())))) return false;
  // Do not turn ordinary questions about existing data into edits. Keep
  // explicit draft requests, attachments, factual statements and short
  // contextual confirmations eligible for the evidence-backed planner.
  if (!hasAttachments && /^(?:hi[,! ]+|hello[,! ]+|hallo[,! ]+)?(?:why|where|when|who|what|how|warum|wieso|weshalb|wo|wann|wer|was|wie|waarom|waar|wanneer|wie|wat|hoe|noch (?:anderes|weitere[sn]?|etwas|mehr)|hast du|gibt es|is there|are there|anything else|any other|have you|do you|heb je|zijn er|is er|explain|erkläre|leg uit|summari[sz]e|fasse zusammen)\b/i.test(text.trim())
    && !/(?:\b(?:please|bitte|alsjeblieft)\b.*\b(?:draft|write|fill|add|update|change|set|save|import|insert|prepare|erstell\w*|schreib\w*|trag\w*|füll\w*|änder\w*|übernimm\w*|voeg\w*|vul\w*)\b|\b(?:can|could|would|will|kannst|könntest|kun|kan)\s+(?:you|du|je|jij)\b.*\b(?:draft|write|fill|add|update|change|set|save|import|insert|prepare|suggest|erstell\w*|schreib\w*|eintrag\w*|füll\w*|änder\w*|übernehm\w*|opstell\w*|invull\w*|toevoeg\w*)\b)/i.test(text)) return false;
  return true;
}

// Research mode should not re-run a previous editing request merely because
// a follow-up is phrased as a short statement or asks for more information.
export function allowsWebChangePlanning(text: string, hasAttachments = false) {
  if (!allowsChangePlanning(text, hasAttachments)) return false;
  if (hasAttachments || decisionDraftFields(text).length || scenarioDecisionDraftFields(text).length) return true;
  const clean = text.normalize("NFKC").trim();
  const action = "(?:draft|write|prepare|fill|add|update|change|set|save|import|insert|populate|erstell\\w*|schreib\\w*|trag\\w*|füll\\w*|änder\\w*|speicher\\w*|übernimm\\w*|voeg\\w*|vul\\w*|schrijf\\w*|maak\\w*)";
  return new RegExp("^(?:(?:please|bitte|alsjeblieft)\\s+)?(?:(?:can|could|would|will|kannst|könntest|kun|kan)\\s+(?:you|du|je|jij)\\s+)?(?:(?:please|bitte|alsjeblieft)\\s+)?" + "(?:also\\s+|auch\\s+)?" + action + "\\b", "i").test(clean);
}
