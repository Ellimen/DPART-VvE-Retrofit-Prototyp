import { inProject } from "../../../lib/project-db.ts";
import * as z from "zod";
import { openFeasibilityDatabase } from "../../../lib/feasibility-db.ts";
import { RevisionConflict } from "../../../lib/assessment-db.ts";
import { ValidationError } from "../../../lib/assessment-model.ts";
import { ChatBodyLimitError, readChatBody } from "../../../lib/chat-body.ts";
import { feasibilityFieldErrors } from "../../../lib/feasibility-validation.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
function handleGET() {
  const db = openFeasibilityDatabase();
  try { return Response.json(db.read(), { headers }); } finally { db.close(); }
}
async function mutate(request: Request, completion: boolean) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Save from the workspace." }, { status: 403, headers });
  try {
    const body = JSON.parse((await readChatBody(request, 500000, request.signal)).toString("utf8"));
    const db = openFeasibilityDatabase();
    try {
      if (completion) {
        const input = z.strictObject({ revision: z.number().int().min(0), step: z.enum(["2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5"]), complete: z.boolean() }).parse(body);
        return Response.json(db.complete(input.revision, input.step, input.complete), { headers });
      }
      const input = z.strictObject({ revision: z.number().int().min(0), buildingRevision: z.number().int().min(0), data: z.unknown() }).parse(body);
      const issues = feasibilityFieldErrors(input.data);
      if (issues.length) return Response.json({ error: issues[0].label + ": " + issues[0].message, fieldErrors: issues }, { status: 400, headers });
      return Response.json(db.save(input.revision, input.buildingRevision, input.data), { headers });
    } finally { db.close(); }
  } catch (error) {
    const status = error instanceof RevisionConflict ? 409 : error instanceof ChatBodyLimitError ? 413 : error instanceof z.ZodError || error instanceof ValidationError || error instanceof SyntaxError ? 400 : 500;
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof RevisionConflict || error instanceof ValidationError ? error.message : "Could not save feasibility data. Your draft is retained.";
    return Response.json({ error: message }, { status, headers });
  }
}
export const PUT = inProject((request: Request) => mutate(request, false));
export const POST = inProject((request: Request) => mutate(request, true));

export const GET = inProject(handleGET);
