"use client";
import { useEffect, useState } from "react";
import { maintenanceCalendarYear } from "../lib/building-summary";

export function useUpcomingWorkFilter(detailed: boolean) {
  const [upcomingOnly, setUpcomingOnly] = useState(!detailed);
  useEffect(() => { setUpcomingOnly(!detailed); }, [detailed]);
  return { upcomingOnly, toggle: () => setUpcomingOnly(value => !value) };
}

export function UpcomingWorkFilter({ active, onToggle, year = maintenanceCalendarYear() }: { active: boolean; onToggle: () => void; year?: number }) {
  return <div className="maintenance-display-filter" role="group" aria-label="Show maintenance">
    <span className="maintenance-filter-title">Show maintenance</span>
    <div className="maintenance-display-options"><button type="button" className="secondary" aria-pressed={!active} onClick={() => { if (active) onToggle(); }}>All recorded maintenance</button><button type="button" className="secondary" aria-pressed={active} onClick={() => { if (!active) onToggle(); }}>From {year} onwards</button></div>
    <p className="muted field-hint">{active ? `Only components with work planned in ${year} or later are shown. Earlier years and records without a year are hidden.` : "All components are shown, including maintenance from past years and records without a year."}</p>
  </div>;
}
