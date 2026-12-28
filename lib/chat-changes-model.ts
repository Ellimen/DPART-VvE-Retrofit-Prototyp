import type { RatingComparison } from "./ratings.ts";
export type BuildingChangeReview = {
  id: string; revision: number; status: "pending" | "saved";
  scope?: "building" | "feasibility"; buildingRevision?: number; view?: string;
  importCoverage?: { total: number; added: number; existing: number; options: string[] };
  importNotice?: string;
  refreshNotice?: string;
  changes: { label: string; before: string; after: string; source: string; quote: string; rating?: RatingComparison }[];
};

/** The current editor revision and optional unsaved form are supplied together. */
export type ChatApplyInput = {
  id: string; selected: number[]; revision: number; buildingRevision?: number;
  draft?: unknown; comparison?: string;
};
export type ChatApplyConflict = {
  saved: false; preview: BuildingChangeReview; conflicts: number[]; comparison: string; error: string;
};
export type ChatApplyResult<T> = { saved: true; record: T } | ChatApplyConflict;
