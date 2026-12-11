import { conditionDescription, conditionTone, conditionValue, energyTone, type RatingComparison } from "../lib/ratings";

export function ConditionBadge({ value, inline = false }: { value: unknown; inline?: boolean }) {
  return <span className={"rating-badge rating-tone-" + conditionTone(value) + (inline ? " rating-inline" : "")} data-rating="condition"><span className="rating-dot" aria-hidden="true" />Condition {conditionDescription(value)}</span>;
}
export function EnergyLabelBadge({ value }: { value: unknown }) {
  const label = value === null || value === undefined || String(value).trim() === "" ? "Unknown" : String(value).trim();
  return <span className={"rating-badge rating-tone-" + energyTone(value)} data-rating="energy"><span className="rating-dot" aria-hidden="true" />{label}</span>;
}
/** Colour structured ratings in review prose without changing its other values. */
export function RatedText({ text, rating, side }: { text: string; rating?: RatingComparison; side: "before" | "after" }) {
  if (!rating) return <>{text}</>;
  const value = rating[side];
  const badge = rating.kind === "condition" ? <ConditionBadge value={value} /> : <EnergyLabelBadge value={value} />;
  if (rating.kind === "condition") {
    const score = conditionValue(value);
    const match = new RegExp("Condition " + (score === null ? "(?:unknown|not recorded)" : score + "(?:\\s*\\([^)]*\\))?") + "(?=$|[^a-zA-Z0-9])", "i").exec(text);
    if (match?.index !== undefined) return <>{text.slice(0, match.index)}{badge}{text.slice(match.index + match[0].length)}</>;
    return /^[1-6]$/.test(text.trim()) ? badge : <>{text}</>;
  }
  if (typeof value !== "string" || energyTone(value) === "unknown") return <>{text}</>;
  const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const suffix = "(" + escaped + ")(?=$|[^a-zA-Z0-9+])";
  const match = new RegExp("(\\bValue:\\s*)" + suffix, "i").exec(text)
    ?? new RegExp("(:\\s*)" + suffix, "i").exec(text)
    ?? new RegExp("(^|[^a-zA-Z0-9+])" + suffix, "i").exec(text);
  if (!match) return <>{text}</>;
  const start = match.index + match[1].length;
  return <>{text.slice(0, start)}{badge}{text.slice(start + match[2].length)}</>;
}
