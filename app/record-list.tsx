"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { listWindow } from "../lib/list-view";
import { Icon } from "./icons";

export function ListPager({ page, pages, start, end, total, onPage }: { page: number; pages: number; start: number; end: number; total: number; onPage: (page: number) => void }) {
  return <div className="list-pager"><span className="muted" role="status">{start}–{end} of {total}</span>{pages > 1 && <div><button type="button" className="secondary" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button><span className="muted">Page {page + 1} of {pages}</span><button type="button" className="secondary" disabled={page + 1 === pages} onClick={() => onPage(page + 1)}>Next</button></div>}</div>;
}

export function RecordList<T extends { id: string }>({ rows, detailed, label, describe, children, initialRowId }: { rows: T[]; detailed: boolean; label: string; describe: (row: T) => string; children: (row: T, index: number) => ReactNode; initialRowId?: string }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(() => Math.floor(Math.max(0, rows.findIndex(row => row.id === initialRowId)) / (detailed ? 5 : 10)));
  const count = useRef(rows.length);
  const anchor = useRef<HTMLDivElement>(null);
  const size = detailed ? 5 : 10;
  useEffect(() => {
    if (rows.length > count.current) { setQuery(""); setPage(Math.floor((rows.length - 1) / size)); }
    count.current = rows.length;
  }, [rows.length, size]);
  const window = listWindow(rows, query, page, size, describe);
  function go(next: number) { setPage(next); requestAnimationFrame(() => { anchor.current?.focus(); anchor.current?.scrollIntoView({ block: "start", behavior: "instant" }); }); }
  return <div className="record-list" ref={anchor} tabIndex={-1}>
    {rows.length > 5 && <label className="list-search"><Icon name="search" /><span className="sr-only">Search {label}</span><input type="search" placeholder={"Search " + label.toLowerCase()} value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} /></label>}
    {window.items.map((row) => children(row, rows.findIndex((r) => r.id === row.id)))}
    {!!rows.length && !window.total && <p>No matching entries. Clear the search to see all {rows.length}.</p>}
    {rows.length > 5 && <ListPager {...window} onPage={go} />}
  </div>;
}
