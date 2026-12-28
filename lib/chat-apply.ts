import { createHash } from "node:crypto";
import type { BuildingChangeReview, ChatApplyConflict, ChatApplyInput } from "./chat-changes-model.ts";
import { ValidationError } from "./assessment-model.ts";

export function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
      : item)).digest("hex");
}

export function checkedIndices(selected: number[], count: number) {
  const indices = [...new Set(selected)].sort((a, b) => a - b);
  if (!indices.length || indices.some(i => !Number.isInteger(i) || i < 0 || i >= count)) throw new ValidationError("Invalid change selection.");
  return indices;
}

/** Only an actual change to a reviewed value/related field needs another review.
 * The comparison is bound to the exact form and revisions, not to an old tab. */
export function compareBeforeApply(input: ChatApplyInput, updated: BuildingChangeReview, base: unknown, conflicts: number[]): ChatApplyConflict | null {
  const comparison = fingerprint([input.id, input.revision, input.buildingRevision, base, updated.changes]);
  if (!input.selected.some(index => conflicts.includes(index)) || input.comparison === comparison) return null;
  return { saved: false, comparison, conflicts, preview: updated,
    error: "Some current values or related fields changed since this proposal was prepared. Review the updated comparison and select any affected suggestions you still want to save. Your edits have not been lost or saved." };
}
