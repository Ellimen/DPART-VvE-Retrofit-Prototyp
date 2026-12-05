export const conditionLabels = ["Excellent", "Good", "Fair", "Moderate", "Poor", "Very poor"] as const;
export type RatingTone = "green" | "amber" | "red" | "unknown";
export type RatingKind = "condition" | "energy";
export type RatingComparison = { kind: RatingKind; before: number | string | null; after: number | string | null };

export function conditionValue(value: unknown): number | null {
  const score = typeof value === "number" ? value : typeof value === "string" && /^[1-6]$/.test(value.trim()) ? Number(value) : null;
  return score !== null && Number.isInteger(score) && score >= 1 && score <= 6 ? score : null;
}
export function conditionTone(value: unknown): RatingTone {
  const score = conditionValue(value);
  return score === null ? "unknown" : score <= 2 ? "green" : score <= 4 ? "amber" : "red";
}
export function conditionDescription(value: unknown) {
  const score = conditionValue(value);
  return score === null ? "Unknown" : `${score} (${conditionLabels[score - 1]})`;
}
export function energyTone(value: unknown): RatingTone {
  const label = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^(?:A\+{0,4}|B)$/.test(label) ? "green" : /^[CD]$/.test(label) ? "amber" : /^[EFG]$/.test(label) ? "red" : "unknown";
}
/** Includes dwelling-specific labels without treating them as one building label. */
export function isEnergyRatingName(name: string) {
  return /^(?:energylabel|energielabel|energieklasse|energyclass|epclabel)/.test(name.toLocaleLowerCase().replace(/[^a-z]/g, ""));
}
