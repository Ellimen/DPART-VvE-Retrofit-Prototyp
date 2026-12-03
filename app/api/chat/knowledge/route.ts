import { openKnowledge, newMemoryId } from "../../../../lib/chat-knowledge.ts";
import { readChatBody } from "../../../../lib/chat-body.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const db = openKnowledge();
  try { return Response.json(db.list(), { headers: { "Cache-Control": "no-store" } }); }
  finally { db.close(); }
}
export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Use this workspace." }, { status: 403 });
  try {
    const data = JSON.parse((await readChatBody(request, 300000)).toString("utf8"));
    if (typeof data.text !== "string" || !data.text.trim() || data.text.length > 100000 || typeof data.title !== "string" || data.title.length > 180) throw Error();
    const db = openKnowledge();
    try { return Response.json({ id: db.put(newMemoryId(), data.title || "Saved knowledge", data.text, "memory") }); }
    finally { db.close(); }
  } catch { return Response.json({ error: "Could not save this knowledge." }, { status: 400 }); }
}
export async function DELETE(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Use this workspace." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^(memory-|doc-)[\w-]+$/.test(id)) return Response.json({ error: "Unknown entry." }, { status: 400 });
  const db = openKnowledge();
  try { db.remove(id); return Response.json({ deleted: true }); } finally { db.close(); }
}
