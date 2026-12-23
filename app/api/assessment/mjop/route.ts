import { inProject } from "../../../../lib/project-db.ts";
import * as z from "zod";
import { openAssessmentDatabase } from "../../../../lib/assessment-db.ts";
import { readChatBody } from "../../../../lib/chat-body.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
function handleGET() {
  const db = openAssessmentDatabase();
  try { return Response.json({ answer: db.mjopAvailability() }, { headers }); } finally { db.close(); }
}
async function handlePUT(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Answer from this workspace." }, { status: 403, headers });
  try {
    const data = z.strictObject({ answer: z.enum(["yes", "no", "later"]) }).parse(JSON.parse((await readChatBody(request, 2000, request.signal)).toString("utf8")));
    const db = openAssessmentDatabase();
    try { return Response.json({ answer: db.setMjopAvailability(data.answer) }, { headers }); } finally { db.close(); }
  } catch { return Response.json({ error: "Could not save your MJOP answer. Please try again." }, { status: 400, headers }); }
}

export const GET = inProject(handleGET);
export const PUT = inProject(handlePUT);
