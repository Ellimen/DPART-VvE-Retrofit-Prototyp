"use client";
import { Icon } from "./icons";

export function TaskFeedback({ dirty, saving, loading, error, hint }: {
  dirty?: boolean; saving?: boolean; loading?: boolean; error?: string; hint?: string;
}) {
  const status = loading ? "Loading data…" : saving ? "Saving…" : error ? "Changes not saved" : dirty ? "Unsaved changes" : "";
  if (!status && !hint) return null;
  return <div className="task-feedback">
    <span className="save-status" role="status" aria-live="polite">{status}</span>
    <span className="task-action-hint">{hint}</span>
  </div>;
}

export function DraftEditControls({ dirty, saving, loading, locked = false, canUndo, canRedo, undo, redo, discard }: {
  dirty?: boolean; saving?: boolean; loading?: boolean; locked?: boolean;
  canUndo?: boolean; canRedo?: boolean; undo?: () => void; redo?: () => void; discard?: () => void;
}) {
  const blocked = locked || loading || saving;
  return <div className="draft-edit-controls" role="group" aria-label="Draft edits" data-slot="discard">
    <button type="button" className="secondary draft-undo" disabled={blocked || !canUndo} onClick={undo} title="Undo the last unsaved edit"><Icon name="undo" />Undo</button>
    <button type="button" className="secondary draft-redo" disabled={blocked || !canRedo} onClick={redo} title="Redo the last undone edit"><Icon name="redo" />Redo</button>
    <button type="button" className="secondary action-danger draft-discard" disabled={blocked || !dirty} onClick={discard} title={dirty ? "Discard unsaved edits. Undo can restore them." : "There are no unsaved changes."}><Icon name="discard" />Discard edits</button>
  </div>;
}
