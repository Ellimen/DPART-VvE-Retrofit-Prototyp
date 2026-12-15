"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { matchesRecordQuery } from "../lib/record-search";

export function RecordList<T extends { id: string }>({ rows, detailed, label, describe, children, initialRowId, alwaysSearch = false, toolbar }: { rows: T[]; detailed: boolean; label: string; describe: (row: T) => string; children: (row: T, index: number) => ReactNode; initialRowId?: string; alwaysSearch?: boolean; toolbar?: ReactNode }) {
  const [query, setQuery] = useState("");
  const count = useRef(rows.length);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rows.length > count.current) setQuery("");
    count.current = rows.length;
  }, [rows.length]);
  const search = query.trim().toLocaleLowerCase();
  const visible = search ? rows.filter(row => matchesRecordQuery(describe(row), search)) : rows;
  return <div className="record-list" ref={anchor} tabIndex={-1}>
    {(alwaysSearch || rows.length > 5 || toolbar) && <div className="record-list-tools">{(alwaysSearch || rows.length > 5) && <label className="list-search"><Icon name="search" /><span className="sr-only">Search {label}</span><input type="search" placeholder={"Search " + label.toLowerCase()} value={query} onChange={(e) => setQuery(e.target.value)} /></label>}{toolbar}</div>}
    {visible.map((row) => children(row, rows.findIndex((r) => r.id === row.id)))}
    {!!rows.length && !visible.length && <p>No matching entries. Clear the search to see all {rows.length}.</p>}
  </div>;
}
