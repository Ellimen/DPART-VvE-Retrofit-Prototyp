import { inProject } from "../../../../lib/project-db.ts";
import { GET as getChanges, POST as postChanges } from "../../../../lib/chat-changes.ts";
export const GET = inProject(getChanges);
export const POST = inProject(postChanges);
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
