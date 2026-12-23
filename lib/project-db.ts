import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { originalProject, type Project } from "./project.ts";

const activePath = new AsyncLocalStorage<string>();
const primaryPath = () => process.env.VVE_DATABASE_PATH ?? join(process.cwd(), "data", "vve.sqlite");
export const projectDatabasePath = () => activePath.getStore() ?? primaryPath();

export function projectFile(id: string) {
  if (id === originalProject) return primaryPath();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) throw Error("Invalid project");
  return join(primaryPath() + ".projects", id + ".sqlite");
}

// Only the catalogue lives alongside the original building. Each project keeps
// its own assessment, study, uploaded files, full-text index and change reviews.
export function catalogue<T>(use: (db: DatabaseSync) => T): T {
  const path = primaryPath();
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS workspace_projects (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
      INSERT OR IGNORE INTO workspace_projects VALUES ('default', '');`);
    return use(db);
  } finally { db.close(); }
}

export function projects() {
  return catalogue(db => db.prepare("SELECT id, name FROM workspace_projects ORDER BY rowid").all() as Project[]);
}

export function projectExists(id: string) {
  return id === originalProject || Boolean(catalogue(db => db.prepare("SELECT 1 FROM workspace_projects WHERE id=?").get(id)) && existsSync(projectFile(id)));
}

// Bind once per request, including async Ollama callbacks. Never change process.env
// or a shared active-project variable when a second tab opens another project.
export function inProject<Args extends unknown[]>(handler: (request: Request, ...args: Args) => Response | Promise<Response>) {
  return (request: Request, ...args: Args) => {
    const ids = request ? new URL(request.url).searchParams.getAll("project") : [];
    const id = ids[0] ?? originalProject;
    if (ids.length > 1 || !id) return Response.json({ error: "Choose one project." }, { status: 400 });
    if (!projectExists(id)) {
      return Response.json({ error: "Project not found. Return to the dashboard." }, { status: 404 });
    }
    return activePath.run(projectFile(id), () => handler(request, ...args));
  };
}
