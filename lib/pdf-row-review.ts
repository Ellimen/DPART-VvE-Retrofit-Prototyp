import { importRecordLimits } from "./record-limits.ts";
import * as z from "zod";
import { extractionIssues, ImportError } from "./mjop-common.ts";
import { ExtractionValidationError, factFields, mjopExtractionSchema, parseMjopExtraction, type MjopExtraction, type ImportReview, type SkippedImportEntry } from "./mjop-schema.ts";

const groups = ["facts", "components", "maintenance", "energy", "notes", "properties"] as const;
type Group = typeof groups[number];
const envelope = z.strictObject({
  facts: z.array(z.unknown()).max(importRecordLimits.facts), components: z.array(z.unknown()).max(importRecordLimits.components),
  maintenance: z.array(z.unknown()).max(importRecordLimits.maintenance), energy: z.array(z.unknown()).max(importRecordLimits.energy),
  notes: z.array(z.unknown()).max(importRecordLimits.notes), properties: z.array(z.unknown()).max(importRecordLimits.properties),
  warnings: z.array(z.unknown()).max(30),
});
const empty = (): MjopExtraction => ({ facts: [], components: [], maintenance: [], energy: [], notes: [], properties: [], warnings: [] });
export const mergeImportReviews = (reviews: ImportReview[]): ImportReview => ({
  skippedEntryCount: reviews.reduce((n, r) => n + r.skippedEntryCount, 0),
  skippedEntries: reviews.flatMap((r) => r.skippedEntries).slice(0, 200),
});

// Recovery applies only to complete response envelopes. Each accepted proposal
// must still pass the original schema, semantic and optional evidence checks.
// Never coerce, truncate or import the rejected row's content.
export function reviewExtractionRows(input: unknown, pageCount: number, context: { section: number; pages: number[] }, checkEvidence?: (data: MjopExtraction) => void) {
  const raw = envelope.parse(input), result = empty();
  const skipped: SkippedImportEntry[] = [];
  function reject(group: Group | "warnings", index: number, row: unknown, error: unknown) {
    if (!(error instanceof z.ZodError || error instanceof ExtractionValidationError || error instanceof ImportError && error.diagnostics?.stage === "evidence")) throw error;
    const root = `${group}[${index}]`;
    const field = group === "facts" && row && typeof row === "object" && "field" in row && factFields.includes(row.field as typeof factFields[number]) ? row.field as typeof factFields[number] : undefined;
    const issues = error instanceof ImportError ? error.diagnostics!.issues : extractionIssues(error);
    skipped.push({ ...context, path: root, ...(field ? { field } : {}), stage: error instanceof ImportError ? "evidence" : "schema",
      issues: issues.slice(0, 3).map((issue) => ({ ...issue, path: root + issue.path.replace(/^[a-z]+\[\d+\]/, "").replace(/^\$$/, ""), ...(field ? { field } : {}) })),
    });
  }
  function validate(group: Group, index: number, row: unknown): MjopExtraction | null {
    const candidate: Record<string, unknown> = empty();
    if (group !== "components" && group !== "facts") candidate.components = result.components;
    candidate[group] = [row];
    try {
      const parsed = parseMjopExtraction(candidate, pageCount);
      if (group !== "components") parsed.components = []; // references were checked; do not recheck/import context rows
      checkEvidence?.(parsed);
      return parsed;
    } catch (error) { reject(group, index, row, error); return null; }
  }
  const components = raw.components.map((row, i) => ({ row, index: i, parsed: validate("components", i, row) })).filter((r) => r.parsed !== null);
  const counts = new Map<string, number>();
  // Count keys even on rejected component rows: a valid row must not inherit
  // references that could belong to an invalid namesake.
  for (const row of raw.components) {
    const key = mjopExtractionSchema.shape.components.element.shape.key.safeParse(row && typeof row === "object" && "key" in row ? row.key : undefined);
    if (key.success) counts.set(key.data, (counts.get(key.data) ?? 0) + 1);
  }
  for (const r of components) {
    const component = r.parsed!.components[0];
    if (counts.get(component.key)! > 1) reject("components", r.index, r.row, new ExtractionValidationError("components[0].key", "The component key is repeated; its references cannot be resolved safely.", "duplicate_reference"));
    else result.components.push(component);
  }
  for (const group of groups.filter((g) => g !== "components")) raw[group].forEach((row, i) => {
    const parsed = validate(group, i, row);
    if (!parsed) return;
    for (const target of groups.filter((g) => g !== "components")) (result[target] as unknown[]).push(...parsed[target]);
    result.warnings.push(...parsed.warnings);
  });
  raw.warnings.forEach((row, i) => {
    const checked = mjopExtractionSchema.shape.warnings.element.safeParse(row);
    if (checked.success) result.warnings.push(checked.data);
    else reject("warnings", i, row, checked.error);
  });
  result.warnings = [...new Set(result.warnings)].slice(0, 30);
  // Combined limits/references remain hard failures, rather than silently
  // dropping valid rows to make the result fit.
  const extraction = parseMjopExtraction(result, pageCount);
  return { extraction, review: { skippedEntryCount: skipped.length, skippedEntries: skipped.slice(0, 200) } };
}
