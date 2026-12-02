import { createMjopImportHandlers } from "../../../lib/mjop-service.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Local PDF batches may take several minutes; no cloud fallback is used.
export const maxDuration = 1800;

const handlers = createMjopImportHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
