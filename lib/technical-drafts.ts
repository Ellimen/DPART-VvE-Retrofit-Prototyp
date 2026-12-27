import { ValidationError } from "./assessment-model.ts";
import type { RenovationScenario } from "./feasibility-model.ts";

const labels = (text: string) => [...text.matchAll(/\b(S\s*\d{1,2}|Idea\s+\d{1,2}|Scenario\s+\d{1,2})(?!\d|\.\d)\b/gi)].map(match => match[0].replace(/^Scenario\s*/i, "S").replace(/\s+/g, "").toLowerCase());
export function isTechnicalDraftRequest(text: string, view: string) {
  if (/^(?:why|how|what|where|when|explain|describe|wie|warum|was|wo)\b/i.test(text.trim()) || /not a request to change/i.test(text)) return false;
  const technical = /\b(?:technical|technisch\w*|specialist)\b/i.test(text);
  return technical && /\b(?:prepare|draft|write|fill|erstell\w*|entwirf|formulier\w*|schreib\w*|opstell\w*)\b/i.test(text)
    || view === "feasibility-3" && labels(text).length > 0 && /\b(?:nicht|nur|only|instead|statt)\b/i.test(text);
}
export function technicalDraftTargets(text: string, scenarios: RenovationScenario[]) {
  const requested = [...new Set(labels(text))];
  const full = scenarios.filter(row => row.title && text.toLowerCase().includes(row.title.toLowerCase()));
  if (!requested.length) return full.length ? full : scenarios;
  const chosen: RenovationScenario[] = [];
  for (const label of requested) {
    const matches = scenarios.filter(row => labels(row.title).includes(label) || row.id.toLowerCase() === label);
    const exact = matches.filter(row => full.includes(row));
    const selected = exact.length === 1 ? exact : matches;
    if (selected.length !== 1) throw new ValidationError((selected.length ? "More than one saved scenario matches " : "No saved scenario matches ") + label.toUpperCase() + ". If it was just added or renamed, save feasibility data first. Use its full name. Available scenarios: " + scenarios.map(row => row.title).join("; "));
    if (!chosen.includes(selected[0])) chosen.push(selected[0]);
  }
  return chosen;
}
export function technicalStatusHelp() {
  return "**Technical status is a preliminary assessment:**\n\n"
    + "- **Not checked:** this scenario has not yet been assessed. A maintenance-plan entry alone is not a technical assessment.\n"
    + "- **Needs specialist:** there is a specific question that still needs expert input. Record the question in **Specialist check or open technical question**. You do not need an expert's answer before selecting this status.\n"
    + "- **Feasible:** your initial assessment or recorded advice indicates that the option appears technically possible. Explain the basis and any limits; this is not approval to build.\n"
    + "- **Not feasible:** available findings indicate that the option is not technically possible in its current form. Explain the reason.\n\n"
    + "In this step, record what is known and what still needs checking. Detailed expert studies can follow later. Missing information alone does not prove that a scenario is feasible or impossible.";
}
