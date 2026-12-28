import { decisionDraftInstructions } from "./decision-text.ts";
import { ValidationError } from "./assessment-model.ts";
import type { RenovationScenario } from "./feasibility-model.ts";
import { technicalDraftTargets, scenarioLabels } from "./technical-drafts.ts";

export type DecisionDraftField = "decisionReason" | "decisionQuestions";
export type ScenarioDecisionDraftField = "additionalBenefits" | "decisionRemarks";

/** Scope only the current request, excluding the legacy shared instruction suffix. */
export function decisionDraftFields(text: string): DecisionDraftField[] {
  const request = text.split(decisionDraftInstructions)[0].trim().replace(/\bremakrs\b/gi, "remarks").replace(/\bbenfits\b/gi, "benefits");
  if (/^(?:why|how|what|where|when|warum|wieso|wie|was|wo)\b/i.test(request)) return [];
  if (!/\b(?:draft|write|prepare|formulate|compose|fill|erstell\w*|entwirf|formulier\w*|schreib\w*|opstell\w*)\b/i.test(request)) return [];
  const fields: DecisionDraftField[] = [];
  if (/\b(?:reasons?|rationale|begründ\w*|begruend\w*|motivatie)\b|decisionReason/i.test(request)) fields.push("decisionReason");
  if (!/\b(?:no|keine?|geen)\s+(?:meeting\s+)?(?:questions?|fragen|vragen)\b/i.test(request) && /\b(?:questions?|fragen\w*|vraag\w*|vragen)\b|decisionQuestions/i.test(request)) fields.push("decisionQuestions");
  return fields;
}

/** Benefits belong to individual scenarios, not to the global reason/questions. */
export function scenarioDecisionDraftFields(text: string): ScenarioDecisionDraftField[] {
  const request = text.split(decisionDraftInstructions)[0].trim().replace(/\bremakrs\b/gi, "remarks").replace(/\bbenfits\b/gi, "benefits");
  if (/^(?:please\s+)?(?:explain|why|how|what|where|when|should i|must i|do i|can i|may i|warum|wieso|wie|was|wo|sollte ich|soll ich|muss ich|kann ich)\b/i.test(request)) return [];
  const continuation = /^(?:and|und|en|also|auch)\s+(?:additional\s+)?(?:benefits?|remarks?|advantages?|arguments?|vorteile|anmerkungen|bemerkungen|voordelen|opmerkingen)(?:\s*\(optional\))?[?!. ]*$/i.test(request);
  const fieldRequest = /\badditional\s+(?:benefits?|remarks?)(?:\s*\(optional\))?/i.test(request) && /\b(?:brauche|benötige|need|this field|both|beide\w*|jedes|each|every|individuell)\b/i.test(request);
  if (!continuation && !fieldRequest && !/\b(?:draft|write|prepare|formulate|compose|fill|give|list|suggest|add|include|provide|populate|put|insert|erstell\w*|entwirf|formulier\w*|schreib\w*|gib|nenne|zeig\w*|ausfüllen|ausfuellen|fülle?n?|eintragen|einfüg\w*|ergänz\w*|hinzufüg\w*|opstell\w*|geef|vul|invullen|toevoegen)\b/i.test(request)) return [];
  const fields: ScenarioDecisionDraftField[] = [];
  if (/\b(?:benefits?|advantages?|arguments?|vorteile\w*|argumente\w*|voordelen\w*)\b|additionalBenefits/i.test(request)) fields.push("additionalBenefits");
  if (/\b(?:remarks?|anmerk\w*|bemerk\w*|opmerking\w*)\b|decisionRemarks/i.test(request)) fields.push("decisionRemarks");
  return fields;
}

// Resolve a short field continuation or explicit confirmation against the
// immediately preceding user request, not against arbitrary older chat text.
export function resolveScenarioDecisionDraft(messages: { role: string; content: string }[]) {
  const request = messages.at(-1)?.content ?? "";
  const previous = messages.slice(0, -1).filter(message => message.role === "user").slice(-2).map(message => message.content);
  const fields = scenarioDecisionDraftFields(request);
  const continuation = /^(?:and|und|en|also|auch)\s+/i.test(request.trim()) && fields.length > 0;
  const confirmation = /^(?:yes|ja|okay|ok)[,! ]+(?:(?:please|bitte)\s+)?(?:add|insert|fill|include|füge|trag|nimm|ergänze|voeg|vul)\b/i.test(request.trim());
  const previousRequest = previous.at(-1) ?? "";
  const priorFields = scenarioDecisionDraftFields(previousRequest);
  if (!fields.length && confirmation && priorFields.length) {
    const targetRequest = /^(?:and|und|en|also|auch)\s+/i.test(previousRequest.trim()) && scenarioDecisionDraftFields(previous[0] ?? "").length
      ? previous[0] : previousRequest;
    return { fields: priorFields, targetRequest };
  }
  return { fields, targetRequest: continuation && priorFields.length ? previousRequest : request };
}

export function scenarioDecisionDraftTargets(text: string, scenarios: RenovationScenario[], selectedIds: string[]) {
  const request = text.split(decisionDraftInstructions)[0].trim().replace(/\bremakrs\b/gi, "remarks").replace(/\bbenfits\b/gi, "benefits");
  const named = scenarioLabels(request).length > 0
    || scenarios.some(row => row.title && request.toLowerCase().includes(row.title.toLowerCase()));
  if (named) return technicalDraftTargets(request, scenarios);
  const ordinalNames = ["first|1st|erste[nrs]?|eerste", "second|2nd|zweite[nrs]?|tweede", "third|3rd|dritte[nrs]?|derde", "fourth|4th|vierte[nrs]?|vierde", "fifth|5th|fünfte[nrs]?|fuenfte[nrs]?|vijfde"];
  const ordinalWord = "(?:" + ordinalNames.join("|") + ")";
  const ordinalList = request.match(new RegExp("\\b(?:for|für|fuer|voor)\\s+(?:(?:the|die|das|den|de|het)\\s+)?(" + ordinalWord + "(?:\\s*(?:,|and|und|en|&)\\s*(?:the\\s+)?" + ordinalWord + ")*)\\s+(?:scenarios?|szenario|szenarien|ideas?|ideen?|options?)\\b", "i"));
  if (ordinalList) {
    const matches = [...ordinalList[1].matchAll(new RegExp(ordinalWord, "gi"))].map(match => ordinalNames.findIndex(names => new RegExp("^(?:" + names + ")$", "i").test(match[0])));
    if (matches.some(index => !scenarios[index])) throw new ValidationError("That scenario position does not exist. Use the full saved scenario name.");
    return [...new Set(matches)].map(index => scenarios[index]);
  }
  const selected = scenarios.filter(row => selectedIds.includes(row.id));
  const both = /\b(?:both|beide\w*|beiden|allebei)\b/i.test(request);
  let targets = /\b(?:all|each|every|alle|allen|jedes|jeden|jede)\b/i.test(request) ? scenarios : selected.length ? selected : scenarios;
  if (both && /\b(?:ideas?|ideen?)\b/i.test(request)) {
    const ideas = scenarios.filter(row => /\b(?:Idea|Idee)\s*\d+\b/i.test(row.title));
    if (ideas.length) targets = ideas;
  }
  if (!targets.length || both && targets.length !== 2) throw new ValidationError("Please name the scenarios for the benefits or remarks. Available scenarios: " + (scenarios.map(row => row.title).join("; ") || "none saved yet"));
  return targets;
}

export function decisionDraftInstruction(fields: DecisionDraftField[], scenarioFields: ScenarioDecisionDraftField[] = [], targets: RenovationScenario[] = []) {
  if (scenarioFields.length) return "This is an explicit decision-text draft request. Return requested=true. Fill the fixed drafts object for every supplied scenario alias (" + targets.map(row => row.title).join("; ") + "). "
    + "For each scenario write the requested " + scenarioFields.join(" and ") + " text exactly once in its named property. Combine all benefits for that scenario in one coherent text, using short bullets if useful. "
    + (fields.length ? "Also fill only the requested study properties: " + fields.join(" and ") + ". " : "")
    + "Use the exact object keys in the output schema. Do not return an operations array, invent IDs or repeat earlier reason/questions requests. "
    + "Write qualitative, possible benefits grounded in the saved measures and findings for that scenario, and keep unresolved checks as qualifications. Prefer qualitative text without figures or repeated estimates; the comparison already shows the costs and energy effects. Do not invent savings percentages, guarantees, verified suitability, specifications or other figures. Mention a recorded figure (such as a planned maintenance year) only when genuinely useful and clearly supported by that same scenario. Use unnumbered bullets; do not repeat scenario numbers or titles in the field text. "
    + "Do not invent maintenance-cost claims or infer compatibility from missing information. Do not present unrelated building advice or work outside this scenario as a benefit. Describe potential energy, cost and carbon effects with the recorded qualifications. Preserve the selected scenarios, their measures and estimates. The values must be ready to insert directly into the form for the owners. Keep source markers and application field names out of the prose. Supporting references may go in the separate evidence metadata.";
  return "This is an explicit decision-text draft request. Return requested=true and concrete changes ONLY for "
    + [fields.length ? "setStudy " + fields.join(" and ") : "", scenarioFields.length ? "setScenario " + scenarioFields.join(" and ") : ""].filter(Boolean).join("; ")
    + ". Include every requested field and no other fields. Preserve the selected scenarios, their measures and estimates. "
    + (fields.includes("decisionReason") ? "Write a concise reason for the already selected scenarios using their recorded measures, comparisons and uncertainties. " : "")
    + (fields.includes("decisionQuestions") ? "Write a numbered list of stand-alone questions that the owners can use at their meeting. Base them on the proposed scenarios and actual open checks; do not write a rationale instead. " : "")
    + "The field values must be ready to insert directly into the form; no field names or JSON inside the text. Keep supporting references in separate evidence metadata.";
}
