import { inProject } from "../../../../lib/project-db.ts";
import { createComponentMatcher } from "../../../../lib/scenario-components";
export const runtime = "nodejs";
export const POST = inProject(createComponentMatcher());
