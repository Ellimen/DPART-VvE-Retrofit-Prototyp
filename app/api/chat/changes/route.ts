import { inProject } from "../../../../lib/project-db.ts";
import { GET as getChanges, POST as postChanges, PATCH as applyChanges } from "../../../../lib/chat-changes.ts";
export const GET = inProject(getChanges);
export const POST = inProject(postChanges);
export const PATCH = inProject(applyChanges);
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
