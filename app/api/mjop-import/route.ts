import { createMjopImportHandlers } from "../../../lib/mjop-service.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const handlers = createMjopImportHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
