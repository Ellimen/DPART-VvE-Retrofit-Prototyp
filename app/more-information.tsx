"use client";

import { useState, type ReactNode } from "react";

// Keep large comparison tables and source excerpts out of the DOM until requested.
export function MoreInformation({ title, children, preload = false, className = "step-about" }: {
  title: string; children: ReactNode; preload?: boolean; className?: string;
}) {
  const [visited, setVisited] = useState(false);
  return <details className={className} onToggle={event => { if (event.currentTarget.open) setVisited(true); }}>
    <summary>{title}</summary>
    {(visited || preload) && children}
  </details>;
}
