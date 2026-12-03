import { uploadChatDocument } from "../../../../lib/chat-documents.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = (request: Request) => uploadChatDocument(request);
