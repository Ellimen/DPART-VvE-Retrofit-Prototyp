import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { originalProject, type Project } from "./project.ts";

const activePath = new AsyncLocalStorage<string>();
const primaryPath = () => process.env.VVE_DATABASE_PATH ?? join(process.cwd(), "data", "vve.sqlite");
export const projectDatabasePath = () => activePath.getStore() ?? primaryPath();
const requests = new Map<string, number>();

export function projectFile(id: string) {
  if (id === originalProject) return primaryPath();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) throw Error("Invalid project");
  return join(primaryPath() + ".projects", id + ".sqlite");
}

// Bootstrap the original project only once. Deletion must never recreate it.
export function catalogue<T>(use: (db: DatabaseSync) => T): T {
  const path = primaryPath();
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout=5000; BEGIN IMMEDIATE");
    const initialized = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='workspace_projects'").get();
    db.exec("CREATE TABLE IF NOT EXISTS workspace_projects (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT");
    if (!initialized) db.prepare("INSERT INTO workspace_projects VALUES (?,?)").run(originalProject, "");
    const result = use(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* The transaction may not have started. */ }
    throw error;
  } finally { db.close(); }
}

export function projects() {
  return catalogue(db => db.prepare("SELECT id, name FROM workspace_projects ORDER BY rowid").all() as Project[]);
}

export function projectExists(id: string) {
  return Boolean(catalogue(db => db.prepare("SELECT 1 FROM workspace_projects WHERE id=?").get(id)) && existsSync(projectFile(id)));
}

export function deleteProject(id: string) {
  const path = projectFile(id);
  if (requests.get(resolve(path))) throw Error("This project is busy. Wait for its current request to finish and try again.");
  return catalogue(db => {
    if (!db.prepare("SELECT 1 FROM workspace_projects WHERE id=?").get(id)) return false;
    if (id === originalProject) {
      // The original file also holds the catalogue. Preserve it and every other
      // project's file while purging this project's tables transactionally.
      db.exec("PRAGMA defer_foreign_keys=ON");
      const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name <> 'workspace_projects'").all() as { name: string; sql: string }[];
      tables.sort((a, b) => Number(/CREATE VIRTUAL/i.test(b.sql)) - Number(/CREATE VIRTUAL/i.test(a.sql)));
      for (const { name } of tables) db.exec('DROP TABLE IF EXISTS "' + name.replaceAll('"', '""') + '"');
    } else {
      for (const suffix of ["", "-wal", "-shm"]) rmSync(path + suffix, { force: true });
    }
    db.prepare("DELETE FROM workspace_projects WHERE id=?").run(id);
    return true;
  });
}

// Bind once per request, including async Ollama callbacks. Track live requests
// so project files cannot be deleted while an upload or generation is writing.
export function inProject<Args extends unknown[]>(handler: (request: Request, ...args: Args) => Response | Promise<Response>) {
  return (request: Request, ...args: Args) => {
    const ids = request ? new URL(request.url).searchParams.getAll("project") : [];
    const id = ids[0] ?? originalProject;
    if (ids.length > 1 || !id) return Response.json({ error: "Choose one project." }, { status: 400 });
    if (!projectExists(id)) return Response.json({ error: "Project not found. Return to the dashboard." }, { status: 404 });
    const path = resolve(projectFile(id));
    requests.set(path, (requests.get(path) ?? 0) + 1);
    const release = () => { const count = (requests.get(path) ?? 1) - 1; if (count) requests.set(path, count); else requests.delete(path); };
    try {
      const result = activePath.run(projectFile(id), () => handler(request, ...args));
      if (result instanceof Promise) return result.finally(release);
      release();
      return result;
    } catch (error) { release(); throw error; }
  };
}
