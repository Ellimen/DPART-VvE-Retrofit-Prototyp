"use client";
import { ProjectList, useProjectDirectory } from "./projects";

// No assessment providers here: an empty dashboard must not recreate deleted data.
export function EmptyProjectDashboard() {
  const directory = useProjectDirectory(true);
  return <main className="shell"><ProjectList directory={directory} loading={false} /></main>;
}
