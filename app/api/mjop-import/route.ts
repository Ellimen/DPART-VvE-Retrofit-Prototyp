import { inProject } from "../../../lib/project-db.ts";
import { createMjopImportHandlers } from "../../../lib/mjop-service.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Local PDF batches may take several minutes; no cloud fallback is used.
export const maxDuration = 1800;

const handlers = createMjopImportHandlers();
export const GET = inProject(handlers.GET);
export const POST = inProject(handlers.POST);
