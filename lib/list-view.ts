// A shared bounded window for long record and proposal lists. Filtering never
// changes the underlying records or selected proposal IDs.
export function listWindow<T>(items: readonly T[], query: string, page: number, pageSize: number, text: (item: T) => string) {
  const term = query.trim().toLocaleLowerCase();
  const matches = term ? items.filter((item) => text(item).toLocaleLowerCase().includes(term)) : [...items];
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(Math.max(0, page), pages - 1);
  return { items: matches.slice(current * pageSize, (current + 1) * pageSize), page: current, pages, total: matches.length, start: matches.length ? current * pageSize + 1 : 0, end: Math.min((current + 1) * pageSize, matches.length) };
}
