import { inProject } from "../../../../../lib/project-db.ts";
import { chatImageResponse } from "../../../../../lib/chat-assets.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handleGET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return chatImageResponse((await params).id);
}

export const GET = inProject(handleGET);
