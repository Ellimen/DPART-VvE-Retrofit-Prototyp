export type BuildingChangeReview = {
  id: string; revision: number; status: "pending" | "saved";
  changes: { label: string; before: string; after: string; source: string; quote: string }[];
};
