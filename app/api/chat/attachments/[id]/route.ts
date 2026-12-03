import { chatImageResponse } from "../../../../../lib/chat-assets.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return chatImageResponse((await params).id);
}
