"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { originalProject, projectApiUrl, projectKey } from "../lib/project";

const ProjectId = createContext(originalProject);

export function ProjectProvider({ id, children }: { id: string; children: ReactNode }) {
  return <ProjectId.Provider value={id}>{children}</ProjectId.Provider>;
}

export function useProject() {
  const id = useContext(ProjectId);
  return useMemo(() => ({
    id,
    request: (path: string, init?: RequestInit) => fetch(projectApiUrl(id, path), init),
    asset: (url?: string) => url && projectApiUrl(id, url),
    key: (key: string) => projectKey(id, key),
  }), [id]);
}
