import type { RatingComparison } from "./ratings.ts";
export type BuildingChangeReview = {
  id: string; revision: number; status: "pending" | "saved";
  scope?: "building" | "feasibility"; buildingRevision?: number; view?: string;
  changes: { label: string; before: string; after: string; source: string; quote: string; rating?: RatingComparison }[];
};
