import { createChatHandlers } from "../../../lib/chat-service.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const handlers = createChatHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
