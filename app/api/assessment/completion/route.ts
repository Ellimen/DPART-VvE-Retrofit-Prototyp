import { inProject } from "../../../../lib/project-db.ts";
import * as z from "zod";
import { openAssessmentDatabase, RevisionConflict } from "../../../../lib/assessment-db.ts";
import { ValidationError } from "../../../../lib/assessment-model.ts";
import { readChatBody } from "../../../../lib/chat-body.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
function handleGET() {
  const db = openAssessmentDatabase();
  try { return Response.json({ complete: db.completion(), revision: db.read().building.revision }, { headers }); } finally { db.close(); }
}
async function handlePOST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Complete this step from the workspace." }, { status: 403, headers });
  try {
    const data = z.strictObject({ revision: z.number().int().min(0), complete: z.boolean() }).parse(JSON.parse((await readChatBody(request, 2000, request.signal)).toString("utf8")));
    const db = openAssessmentDatabase();
    try { return Response.json({ complete: db.setCompletion(data.revision, data.complete), revision: data.revision }, { headers }); } finally { db.close(); }
  } catch (error) {
    return Response.json({ error: error instanceof RevisionConflict || error instanceof ValidationError ? error.message : "Could not update step completion. Please try again." }, { status: error instanceof RevisionConflict ? 409 : 400, headers });
  }
}

export const GET = inProject(handleGET);
export const POST = inProject(handlePOST);
