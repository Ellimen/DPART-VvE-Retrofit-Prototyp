export type DraftHistory<T> = { value: T; past: T[]; future: T[] };
export function newDraftHistory<T>(value: T): DraftHistory<T> { return { value, past: [], future: [] }; }
export function changeDraft<T>(state: DraftHistory<T>, value: T): DraftHistory<T> {
  if (JSON.stringify(value) === JSON.stringify(state.value)) return state;
  return { value, past: [...state.past, state.value].slice(-50), future: [] };
}
export function undoDraft<T>(state: DraftHistory<T>): DraftHistory<T> {
  if (!state.past.length) return state;
  return { value: state.past.at(-1)!, past: state.past.slice(0, -1), future: [state.value, ...state.future] };
}
export function redoDraft<T>(state: DraftHistory<T>): DraftHistory<T> {
  if (!state.future.length) return state;
  return { value: state.future[0], past: [...state.past, state.value], future: state.future.slice(1) };
}
