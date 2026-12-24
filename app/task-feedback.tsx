"use client";
export function TaskFeedback({ dirty, saving, loading, error, hint, canUndo, canRedo, undo, redo, locked = false }: {
  dirty?: boolean; saving?: boolean; loading?: boolean; error?: string; hint?: string;
  canUndo?: boolean; canRedo?: boolean; undo?: () => void; redo?: () => void; locked?: boolean;
}) {
  return <div className="task-feedback">
    <span className="save-status" role="status" aria-live="polite">{loading ? "Loading data…" : saving ? "Saving…" : error ? "Changes not saved" : dirty ? "Unsaved changes" : "All changes saved"}</span>
    <span className="task-action-hint">{hint}</span>
    <div className="draft-history" aria-label="Edit history">
      <button type="button" className="secondary" disabled={locked || loading || saving || !canUndo} onClick={undo}>Undo</button>
      <button type="button" className="secondary" disabled={locked || loading || saving || !canRedo} onClick={redo}>Redo</button>
    </div>
  </div>;
}
