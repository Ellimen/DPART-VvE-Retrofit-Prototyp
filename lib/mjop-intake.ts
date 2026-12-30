import type { MjopAvailability } from "./assessment-model.ts";

export const mjopQuestion = "Do you have a multi-year maintenance plan (MJOP)?";
export const mjopUploadTodo = "Upload your MJOP, review the extracted information and add the values you want to use. You can also continue without uploading.";
export const mjopImportAppliedEvent = "vve:mjop-import-applied";

export function mjopIntakePhase(answer: MjopAvailability | null | undefined, loading: boolean, uploadPending: boolean): "loading" | "question" | "upload" | null {
  if (answer === null) return loading ? "loading" : "question";
  return answer === "yes" && uploadPending ? "upload" : null;
}

/** Reveal the existing importer; only an explicit Upload click opens the native file chooser. */
export function openMjopUpload(chooseFile = false, page: Pick<Document, "getElementById"> = document): boolean {
  const input = page.getElementById("building-pdf-file");
  if (!input) return false;
  const panel = input.closest<HTMLDetailsElement>("details.mjop-import");
  if (panel) { panel.open = true; panel.scrollIntoView({ block: "center" }); }
  if (!input.matches(":disabled")) {
    input.focus({ preventScroll: true });
    if (chooseFile) input.click();
  }
  return true;
}
