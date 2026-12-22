import { inProject } from "../../../lib/project-db.ts";
import { openAssessmentDatabase } from "../../../lib/assessment-db.ts";
import { readChatBody } from "../../../lib/chat-body.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

async function handlePOST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Reset from the demo itself." }, { status: 403, headers });
  }
  try {
    const body = JSON.parse((await readChatBody(request, 1024)).toString("utf8"));
    if (body?.confirmation !== "RESET") throw new Error("Confirmation required");
  } catch {
    return Response.json({ error: "Confirm the demo reset first." }, { status: 400, headers });
  }
  try {
    const db = openAssessmentDatabase();
    try { db.resetDemo(); }
    finally { db.close(); }
    return Response.json({ reset: true }, { headers });
  } catch (error) {
    console.error("Could not reset the demo", error);
    return Response.json({ error: "Could not reset the demo. Try again." }, { status: 500, headers });
  }
}

export const POST = inProject(handlePOST);
