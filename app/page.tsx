import { Workspace } from "./workspace";
import { ProjectProvider } from "./project-context";
import { originalProject } from "../lib/project";
import { EmptyProjectDashboard } from "./empty-project-dashboard";
import { projects, projectExists } from "../lib/project-db";

export default async function Home({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const requested = (await searchParams).project;
  const entries = projects();
  const available = entries.find(entry => projectExists(entry.id));
  if (requested === undefined && !available) return <ProjectProvider id={originalProject}><EmptyProjectDashboard /></ProjectProvider>;
  const id = requested ?? available?.id;
  if (typeof id !== "string" || !projectExists(id)) {
    return <main className="shell"><h1>Project unavailable</h1><a className="primary" href="/">Back to dashboard</a></main>;
  }
  return <ProjectProvider key={id} id={id}><Workspace /></ProjectProvider>;
}
