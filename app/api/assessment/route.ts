import { inProject } from "../../../lib/project-db.ts";
import { openAssessmentDatabase, RevisionConflict } from "../../../lib/assessment-db.ts";
import { parseAssessment, ValidationError } from "../../../lib/assessment-model.ts";
import { ChatBodyLimitError, readChatBody } from "../../../lib/chat-body.ts";
import { maxAssessmentRequestBytes } from "../../../lib/record-limits.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGET() {
  try {
    const db = openAssessmentDatabase();
    try { return Response.json(db.read(), { headers: { "Cache-Control": "no-store" } }); }
    finally { db.close(); }
  } catch (error) {
    console.error("Could not load building assessment", error);
    return Response.json({ error: "Could not load the building record. Please try again." }, { status: 500 });
  }
}

async function handlePUT(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Save from the prototype itself." }, { status: 403 });
  let input: unknown;
  try {
    const body = await readChatBody(request, maxAssessmentRequestBytes);
    input = JSON.parse(body.toString("utf8"));
  } catch (error) {
    if (error instanceof ChatBodyLimitError) return Response.json({ error: "The building record is too large (maximum 8 MB)." }, { status: 413 });
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    const assessment = parseAssessment(input);
    const db = openAssessmentDatabase();
    try { return Response.json(db.save(assessment), { headers: { "Cache-Control": "no-store" } }); }
    finally { db.close(); }
  } catch (error) {
    if (error instanceof ValidationError) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof RevisionConflict) return Response.json({ error: error.message }, { status: 409 });
    console.error("Could not save building assessment", error);
    return Response.json({ error: "Could not save. Your changes are still available in this page." }, { status: 500 });
  }
}

export const GET = inProject(handleGET);
export const PUT = inProject(handlePUT);
