import { inProject } from "../../../lib/project-db.ts";
import { createTaskGuidance } from "../../../lib/task-guidance.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = inProject(createTaskGuidance());
