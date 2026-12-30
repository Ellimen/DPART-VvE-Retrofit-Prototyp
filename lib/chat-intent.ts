import { isReadOnlyStepQuestion, stepPrompt } from "./step-prompts.ts";
import { statedEnergyLabel } from "./chat-energy-label.ts";
import { decisionDraftFields, scenarioDecisionDraftFields, resolveScenarioDecisionDraft } from "./decision-draft.ts";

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

// Default to conversation. Only current, explicit form requests may start a
// change planner. Recent history resolves a target; it never creates intent.
export function allowsChangePlanning(text: string, hasAttachments = false, history: import("./chat-model.ts").ChatInput[] = []) {
  const clean = text.normalize("NFKC").trim();
  if (isReadOnlyStepQuestion(clean) || conversationOpening(clean) || /^[\s?!.,;:]*$/.test(clean)) return false;
  if (stepPrompt(clean)?.prepareChanges) return true;
  if (/^(?:you (?:always|keep|already|just|still)|du (?:schreibst|sagst|machst)|i (?:do not|don't) want|ich (?:will|möchte) nicht)\b/i.test(clean)) return false;
  if (decisionDraftFields(clean).length || scenarioDecisionDraftFields(clean).length) return true;
  if (history.length && resolveScenarioDecisionDraft(history).fields.length) return true;
  if (statedEnergyLabel(history.length ? history : [{ role: "user", content: clean }])) return true;
  if (/^(?:please\s+)?(?:use|verwende|nutze|gebruik)\s+(?:these|the|this|diese|die|dit|deze)\s+(?:scenarios?|szenari\w*|ideas?|ideen?|values?|figures?|checks?|werte|document|pdf|file)\b/i.test(clean) && (hasAttachments || history.some(message => message.attachments?.length))) return true;
  if (hasAttachments && /(?:^|\b)(?:use|import|extract|fill|add|apply|übernimm\w*|importier\w*|extrahier\w*|verwende\w*|vul|gebruik)\b/i.test(clean)
    && !/^(?:how|why|what|wie|warum|was)\b/i.test(clean)) return true;
  // A named form field combined with a request to enter/draft something, in
  // either word order. "Can you write like a real chatbot?" is not an edit.
  if (/^(?:how|why|what|where|when|who|wie|warum|was|wo|wann|wer|should i|soll(?:te)? ich|do i|can i)\b/i.test(clean)) return false;
  const action = /\b(?:draft|write|prepare|formulate|fill|add|update|change|set|save|import|insert|populate|record|enter|correct|replace|create|select|erstell\w*|schreib\w*|entwirf|trag\w*|füll\w*|ausfüllen|eintragen|einfüg\w*|änder\w*|speicher\w*|übernimm\w*|übernehmen|ergänz\w*|voeg\w*|vul\w*|schrijf\w*|maak\w*)\b/i;
  const target = /\b(?:fields?|form|scenarios?|szenari\w*|ideas?|components?|componenten|komponenten?|building (?:data|information|details|name|condition)|address|adresse|city|stadt|floor area|fläche|flaeche|homes|apartments|wohnungen|energy (?:label|use|savings|benefits?)|energielabel|condition|zustand|maintenance|wartung|costs?|kosten|investment|budget|estimates?|assumptions?|findings?|checks?|reason|questions?|remarks?|benefits?|entwurf|begründung|fragen|vorteile|anmerkungen|values?|werte|label)\b/i;
  if (!action.test(clean) && !/^(?:please\s+)?(?:use|verwende|nutze|gebruik)\b.*\b(?:from|aus|van|uit)\b.*\b(?:pdf|document|file|datei|dokument|source|quelle)\b/i.test(clean)) return false;
  if (!target.test(clean)) return false;
  if (/\b(?:do not|don't|nicht|keine?|geen)\s+(?:draft|write|prepare|fill|add|update|change|set|save|import|insert|populate|record|enter|erstell\w*|schreib\w*|füll\w*|änder\w*)\b/i.test(clean)) return false;
  return true;
}

export const allowsWebChangePlanning = allowsChangePlanning;
