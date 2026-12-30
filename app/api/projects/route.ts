import { randomUUID } from "node:crypto";
import { openAssessmentDatabase } from "../../../lib/assessment-db.ts";
import { openFeasibilityDatabase } from "../../../lib/feasibility-db.ts";
import { energyLabelState } from "../../../lib/energy-label.ts";
import { readChatBody } from "../../../lib/chat-body.ts";
import { catalogue, projectFile, projects, deleteProject } from "../../../lib/project-db.ts";
import { originalProject, type Project, type ProjectSummary } from "../../../lib/project.ts";
import { existsSync } from "node:fs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function summary(project: Project): ProjectSummary {
  const path = projectFile(project.id);
  if (project.id !== originalProject && !existsSync(path)) throw Error("Missing project file");
  const study = openFeasibilityDatabase(path);
  try {
    const { record, assessmentComplete, completed } = study.overview();
    return { ...project, buildingName: record.building.name, city: record.building.city,
      homes: record.building.homes, componentCount: record.components.length,
      energyLabel: energyLabelState(record).display, assessmentComplete, completed };
  } finally { study.close(); }
}

export function GET() {
  const items = projects();
  const summaries = items.map(project => {
    try { return summary(project); }
    catch { return { ...project, unavailable: true }; }
  });
  return Response.json(summaries, { headers });
}

async function change(request: Request, rename: boolean) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Use the dashboard." }, { status: 403 });
  let input;
  try { input = JSON.parse((await readChatBody(request, 2048)).toString("utf8")); }
  catch { return Response.json({ error: "Enter a project name." }, { status: 400 }); }
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 100 || /[\u0000-\u001f]/.test(name)) {
    return Response.json({ error: "Use a project name of 1 to 100 characters." }, { status: 400 });
  }
  const id = rename ? input.id : randomUUID();
  if (typeof id !== "string") return Response.json({ error: "Choose a project." }, { status: 400 });
  try {
    if (rename) {
      const result = catalogue(db => db.prepare("UPDATE workspace_projects SET name=? WHERE id=?").run(name, id));
      if (!result.changes) return Response.json({ error: "Project not found." }, { status: 404 });
    } else {
      openAssessmentDatabase(projectFile(id)).close();
      catalogue(db => db.prepare("INSERT INTO workspace_projects VALUES (?,?)").run(id, name));
    }
    return Response.json({ id, name }, { status: rename ? 200 : 201, headers });
  } catch {
    return Response.json({ error: "The project could not be saved. Try again." }, { status: 500 });
  }
}

export const POST = (request: Request) => change(request, false);
export const PATCH = (request: Request) => change(request, true);

// Require an explicit confirmation for deletion, including the original project.
export async function DELETE(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Delete projects from the dashboard." }, { status: 403 });
  }
  let input;
  try { input = JSON.parse((await readChatBody(request, 2048)).toString("utf8")); }
  catch { return Response.json({ error: "Choose a project to delete." }, { status: 400 }); }
  if (typeof input?.id !== "string" || input.confirmation !== input.id) {
    return Response.json({ error: "Confirm the project you want to delete." }, { status: 400 });
  }
  try { projectFile(input.id); }
  catch { return Response.json({ error: "Project not found." }, { status: 404 }); }
  try {
    if (!deleteProject(input.id)) return Response.json({ error: "Project not found." }, { status: 404 });
    return Response.json({ deleted: input.id }, { headers });
  } catch (error) {
    const busy = error instanceof Error && error.message.startsWith("This project is busy.");
    return Response.json({ error: busy ? error.message : "The project could not be deleted. Try again." }, { status: busy ? 409 : 500 });
  }
}
