import { inProject } from "../../../../lib/project-db.ts";
import { uploadChatDocument } from "../../../../lib/chat-documents.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = inProject((request: Request) => uploadChatDocument(request));
