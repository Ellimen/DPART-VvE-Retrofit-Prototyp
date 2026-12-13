"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export function RecordList<T extends { id: string }>({ rows, detailed, label, describe, children, initialRowId }: { rows: T[]; detailed: boolean; label: string; describe: (row: T) => string; children: (row: T, index: number) => ReactNode; initialRowId?: string }) {
  const [query, setQuery] = useState("");
  const count = useRef(rows.length);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rows.length > count.current) setQuery("");
    count.current = rows.length;
  }, [rows.length]);
  const search = query.trim().toLocaleLowerCase();
  const visible = search ? rows.filter(row => describe(row).toLocaleLowerCase().includes(search)) : rows;
  return <div className="record-list" ref={anchor} tabIndex={-1}>
    {(rows.length > 5 || query) && <div className="record-list-tools"><label className="list-search"><Icon name="search" /><span className="sr-only">Search {label}</span><input type="search" placeholder={"Search " + label.toLowerCase()} value={query} onChange={(e) => setQuery(e.target.value)} /></label><span className="filter-count" role="status">{visible.length} of {rows.length} entries</span>{query && <button className="quiet" type="button" onClick={() => setQuery("")}>Clear search</button>}</div>}
    {visible.map((row) => children(row, rows.findIndex((r) => r.id === row.id)))}
    {!!rows.length && !visible.length && <p>No matching entries. Clear the search to see all {rows.length}.</p>}
  </div>;
}
