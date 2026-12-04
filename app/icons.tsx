import type { ReactNode } from "react";

const paths = {
  building: <><path d="M4 21V3h12v18M16 9h4v12M2 21h20M8 7h4M8 11h4M8 15h4M8 21v-2h4v2" /></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5" /></>,
  tool: <><path d="m14 6 4 4M14 6l1-4a6 6 0 0 1 7 7l-4 1-9 10a3 3 0 0 1-5-5L14 6Z" /><path d="m6 17 1 1" /></>,
  energy: <path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z" />,
  note: <><path d="M14 3H4v18h16V9l-6-6ZM14 3v6h6M8 13h8M8 17h6" /></>,
  sliders: <><path d="M4 6h16M4 12h16M4 18h16" /><path d="M8 3v6M16 9v6M10 15v6" /></>,
  search: <><circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" /></>,
  wallet: <><path d="M20 7H4a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h15V7M20 12h-6v5h6" /><path d="M17 14.5h.01" /></>,
  upload: <><path d="M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  save: <><path d="M4 3h13l4 4v14H3V3h1ZM7 3v6h10V3M7 21v-8h10v8" /></>,
  chevron: <path d="m8 10 4 4 4-4" />,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof paths;
export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return <svg className={"icon " + className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
export const sectionIcons: Record<string, IconName> = { Building: "building", Components: "layers", Maintenance: "tool", Energy: "energy", Notes: "note", "Extra properties": "sliders" };
export const phaseIcons: IconName[] = ["building", "search", "wallet", "tool"];
