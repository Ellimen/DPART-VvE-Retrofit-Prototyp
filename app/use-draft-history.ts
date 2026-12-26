"use client";
import { useCallback, useState, type SetStateAction } from "react";
import { changeDraft, newDraftHistory, undoDraft, redoDraft } from "../lib/draft-history";
export function useDraftHistory<T>(initial: T) {
  const [history, setHistory] = useState(() => newDraftHistory(initial));
  const setDraft = useCallback((update: SetStateAction<T>) => setHistory(current => changeDraft(current, typeof update === "function" ? (update as (value: T) => T)(current.value) : update)), []);
  const resetDraft = useCallback((value: T) => setHistory(newDraftHistory(value)), []);
  const undo = useCallback(() => setHistory(undoDraft), []), redo = useCallback(() => setHistory(redoDraft), []);
  return { draft: history.value, setDraft, resetDraft, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}
