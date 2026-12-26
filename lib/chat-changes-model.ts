import type { RatingComparison } from "./ratings.ts";
export type BuildingChangeReview = {
  id: string; revision: number; status: "pending" | "saved";
  scope?: "building" | "feasibility"; buildingRevision?: number; view?: string;
  importCoverage?: { total: number; added: number; existing: number; options: string[] };
  importNotice?: string;
  refreshNotice?: string;
  changes: { label: string; before: string; after: string; source: string; quote: string; rating?: RatingComparison }[];
};
