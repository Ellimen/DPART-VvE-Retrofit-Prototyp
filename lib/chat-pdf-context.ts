import type { KnowledgeSource } from "./chat-knowledge.ts";

export type PdfDocumentText = { pageCount: number; pages: { page: number; text: string }[] };

export function boundedPdfSourceText(text: string, limit: number): string | null {
  if (text.length <= limit) return text;
  const data = JSON.parse(text) as { text?: string; excerptTruncated?: boolean };
  if (typeof data.text !== "string") return null;
  data.excerptTruncated = true;
  while (JSON.stringify(data).length > limit && data.text.length) data.text = data.text.slice(0, Math.floor(data.text.length * 0.75));
  const result = JSON.stringify(data);
  return data.text && result.length <= limit ? result : null;
}

/** Use the latest user request, never page numbers invented in an older answer. */
export function requestedPdfPages(query: string) {
  const pages = new Set<number>();
  const pattern = /\b(?:(?:on\s*)?pages?|seiten?|s\.|pagina(?:s|['\u2019]s)?|pag\.?|p\.)\s*(\d{1,4})(?:\s*(?:-|\u2013|bis|to|through|t\/m|tot)\s*(\d{1,4}))?/giu;
  for (const match of query.matchAll(pattern)) {
    const start = Number(match[1]), end = match[2] ? Number(match[2]) : start;
    for (let page = start; page <= end && pages.size < 6; page++) pages.add(page);
    if (pages.size === 6) break;
  }
  return [...pages];
}

/** Older uploads contain page markers, but no verified total including blank pages. */
export function legacyPdfPage(text: string, page: number): string | undefined {
  const markers = [...text.matchAll(/^PDF page (\d+)\r?$/gm)];
  const index = markers.findIndex(match => Number(match[1]) === page);
  if (index < 0) return undefined;
  const marker = markers[index];
  return text.slice(marker.index! + marker[0].length, markers[index + 1]?.index ?? text.length).trim();
}

export function pdfDocumentSources(doc: KnowledgeSource, pageCount: number | null, requested: number[], readPage: (page: number) => string | undefined, attachmentPriority = 0): KnowledgeSource[] {
  const excerpts: KnowledgeSource[] = [];
  const requestedPages = requested.map(page => {
    if (pageCount !== null && (page < 1 || page > pageCount)) return { page, status: "outside_document" };
    const text = readPage(page);
    if (text === undefined) return { page, status: "text_unavailable", pageExists: pageCount === null ? null : true };
    if (!text.trim()) return { page, status: "no_readable_text", pageExists: pageCount === null ? null : true };
    const limit = 2200;
    const excerpt = { physicalPage: page, pageCountVerified: pageCount !== null, fullPageTextCharacters: text.length, excerptTruncated: text.length > limit, text: text.slice(0, limit) };
    while (JSON.stringify(excerpt).length > 3000) { excerpt.text = excerpt.text.slice(0, Math.floor(excerpt.text.length * 0.8)); excerpt.excerptTruncated = true; }
    excerpts.push({ id: doc.id + "-pdf-page-" + page, title: doc.title + " - physical PDF page " + page + (pageCount === null ? " (legacy page marker)" : ""), kind: "document", text: JSON.stringify(excerpt) });
    return { page, status: "text_available", pageExists: pageCount === null ? null : true };
  });
  return [{ id: doc.id + "-pdf-info", title: doc.title + " - PDF coverage", kind: "document", text: JSON.stringify({ filename: doc.title, attachmentPriority, physicalPageCount: pageCount, pageCountVerified: pageCount !== null, coverage: "Selected text-layer excerpts, not a complete document or image reading.", ...(pageCount === null ? { note: "Older upload: total page count was not stored. Do not infer it from page markers or retrieved excerpts; reattach the PDF to verify the total." } : {}), requestedPages }) }, ...excerpts];
}
