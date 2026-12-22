import { Workspace } from "./workspace";
import { ProjectProvider } from "./project-context";
import { originalProject } from "../lib/project";
import { projectExists } from "../lib/project-db";

export default async function Home({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const id = (await searchParams).project ?? originalProject;
  if (typeof id !== "string" || !projectExists(id)) {
    return <main className="shell"><h1>Project unavailable</h1><a className="primary" href="/">Back to dashboard</a></main>;
  }
  return <ProjectProvider key={id} id={id}><Workspace /></ProjectProvider>;
}
