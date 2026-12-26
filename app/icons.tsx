import type { ReactNode } from "react";
import type { GroupFilter } from "../lib/assessment-groups";

const paths = {
  building: <><path d="M4 21V3h12v18M16 9h4v12M2 21h20M8 7h4M8 11h4M8 15h4M8 21v-2h4v2" /></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  roof: <><path d="m2 12 10-9 10 9M5 10v11h14V10M15 5V3h3v5M9 21v-6h6v6" /></>,
  facade: <><path d="M4 21V3h16v18M2 21h20M4 12h16" /><path d="M8 6h3v3H8zM14 6h3v3h-3zM8 15h3v3H8zM14 15h3v3h-3z" /></>,
  interior: <><path d="M3 21h18M5 21V3h14v18M8 21V5l8 3v13M12 13v2" /></>,
  pipes: <><path d="M3 4h6v5h6V4h6v6h-3v5H9v5H3v-6h3v-2H3V4ZM6 1v3M18 1v3M1 17h2M1 7h2M21 7h2M6 20v3" /></>,
  structure: <><path d="M3 3h18v4H3zM5 7v11M9 7v11M15 7v11M19 7v11M3 18h18v3H3z" /></>,
  grounds: <><path d="m12 2-6 7h3l-5 7h6v6h4v-6h6l-5-7h3l-6-7ZM2 22h20" /></>,
  other: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="7" cy="12" r=".6" /><circle cx="12" cy="12" r=".6" /><circle cx="17" cy="12" r=".6" /></>,
  tool: <><path d="m14 6 4 4M14 6l1-4a6 6 0 0 1 7 7l-4 1-9 10a3 3 0 0 1-5-5L14 6Z" /><path d="m6 17 1 1" /></>,
  energy: <path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z" />,
  note: <><path d="M14 3H4v18h16V9l-6-6ZM14 3v6h6M8 13h8M8 17h6" /></>,
  sliders: <><path d="M4 6h16M4 12h16M4 18h16" /><path d="M8 3v6M16 9v6M10 15v6" /></>,
  search: <><circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" /></>,
  wallet: <><path d="M20 7H4a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h15V7M20 12h-6v5h6" /><path d="M17 14.5h.01" /></>,
  upload: <><path d="M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 11h18M7 15h2M13 15h2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  chat: <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z" />,
  arrowLeft: <path d="M21 12H3m6-6-6 6 6 6" />,
  arrowDown: <path d="M12 3v18m-6-6 6 6 6-6" />,
  vote: <><path d="m8 3 10 5-4 8-10-5 4-8ZM9 8l2 3 4-1M5 14H3v7h18v-7h-5M8 17h8" /></>,
  save: <><path d="M4 3h13l4 4v14H3V3h1ZM7 3v6h10V3M7 21v-8h10v8" /></>,
  chevron: <path d="m8 10 4 4 4-4" />,
  undo: <path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12" />,
  redo: <path d="m15 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12" />,
  discard: <><path d="M4 7v5h5M4 12a8 8 0 1 1 3 6" /><path d="m10 9 5 6m0-6-5 6" /></>,
  settings: <><path d="M9.21 5.26 L10.36 4.89 L10.37 2.74 L13.63 2.74 L13.64 4.89 L14.79 5.26 L15.87 5.81 L17.39 4.3 L19.7 6.61 L18.19 8.13 L18.74 9.21 L19.11 10.36 L21.26 10.37 L21.26 13.63 L19.11 13.64 L18.74 14.79 L18.19 15.87 L19.7 17.39 L17.39 19.7 L15.87 18.19 L14.79 18.74 L13.64 19.11 L13.63 21.26 L10.37 21.26 L10.36 19.11 L9.21 18.74 L8.13 18.19 L6.61 19.7 L4.3 17.39 L5.81 15.87 L5.26 14.79 L4.89 13.64 L2.74 13.63 L2.74 10.37 L4.89 10.36 L5.26 9.21 L5.81 8.13 L4.3 6.61 L6.61 4.3 L8.13 5.81 L9.21 5.26 Z" /><circle cx="12" cy="12" r="3" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.01" /></>,
  trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></>,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof paths;
export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return <svg className={"icon " + className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
export const sectionIcons: Record<string, IconName> = { Building: "building", Components: "layers", Maintenance: "tool", Energy: "energy", Notes: "note", "Extra properties": "sliders" };
// Share the same visual identity between sidebar categories and their records.
export const buildingGroupIcons: Record<GroupFilter, IconName> = {
  all: "grid", roof: "roof", exterior: "facade", interior: "interior",
  installations: "pipes", structure: "structure", grounds: "grounds", other: "other",
};
export const phaseIcons: IconName[] = ["building", "search", "wallet", "tool"];
