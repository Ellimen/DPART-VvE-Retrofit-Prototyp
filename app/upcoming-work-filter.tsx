"use client";
import { useEffect, useState } from "react";

export function useUpcomingWorkFilter(detailed: boolean) {
  const [upcomingOnly, setUpcomingOnly] = useState(!detailed);
  useEffect(() => { setUpcomingOnly(!detailed); }, [detailed]);
  return { upcomingOnly, toggle: () => setUpcomingOnly(value => !value) };
}

export function UpcomingWorkFilter({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return <button type="button" className="secondary upcoming-work-filter" aria-pressed={active} onClick={onToggle}>Only upcoming work</button>;
}
