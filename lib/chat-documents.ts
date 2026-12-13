import { posix } from "node:path";
import { DOMParser, onErrorStopParsing, type Document, type Element } from "@xmldom/xmldom";
import { unzipSync } from "fflate/node";
import { PDFDocument } from "pdf-lib";
import { readLocalPdfText } from "./mjop-local.ts";
import type { LocalImportOptions } from "./mjop-local.ts";
import { imageExtensions, readChatImage } from "./chat-images.ts";
import { storeChatImage } from "./chat-assets.ts";
import { storeDocument } from "./chat-knowledge.ts";
import type { PdfDocumentText } from "./chat-pdf-context.ts";
import { ImportError } from "./mjop-common.ts";
import { ChatBodyLimitError, readChatBody } from "./chat-body.ts";
import {
  chatFileExtensions, maxChatAttachmentNameChars, maxChatAttachmentTextChars, maxChatFileBytes,
  type ChatAttachment,
} from "./chat-model.ts";

const maxXmlEntryBytes = 16 * 1024 * 1024;
const maxOfficeXmlBytes = 64 * 1024 * 1024;
const maxOfficeEntries = 10000;
const maxPdfPages = 300;
const worksheetPath = /^xl\/worksheets\/[\w.-]+\.xml$/;
const wordBody = "word/document.xml";
const workbookPath = "xl/workbook.xml";
const workbookRelations = "xl/_rels/workbook.xml.rels";
const sharedStringsPath = "xl/sharedStrings.xml";
const relationNamespaces = [
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  "http://purl.oclc.org/ooxml/officeDocument/relationships",
];

function readOfficeParts(bytes: Uint8Array, supports: (name: string) => boolean) {
  let total = 0;
  let entries = 0;
  const sizes = new Map<string, number>();
  const result = unzipSync(bytes, {
    filter(part) {
      if (++entries > maxOfficeEntries) throw new ImportError("This Office file contains too many parts. Try a smaller document.", 413);
      if (!supports(part.name)) return false;
      total += part.originalSize;
      if (part.originalSize > maxXmlEntryBytes || total > maxOfficeXmlBytes || !part.compression && part.size !== part.originalSize) {
        throw new ImportError("The Office file is too large to read. Try a smaller document or workbook.", 413);
      }
      if (sizes.has(part.name)) throw new Error("Duplicate Office part");
      sizes.set(part.name, part.originalSize);
      return true;
    },
  });
  for (const [name, size] of sizes) {
    if (result[name]?.length !== size) throw new Error("Invalid Office part size");
  }

  return function xmlPart(name: string) {
    const data = result[name];
    if (!data) return;
    const littleEndian = data[0] === 255 && data[1] === 254 || data[0] === 60 && data[1] === 0;
    const bigEndian = data[0] === 254 && data[1] === 255 || data[0] === 0 && data[1] === 60;
    const text = new TextDecoder(littleEndian ? "utf-16le" : bigEndian ? "utf-16be" : "utf-8", { fatal: true }).decode(data);
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("Unsupported XML declaration");
    return new DOMParser({ onError: onErrorStopParsing }).parseFromString(text, "application/xml");
  };
}

function elements(root: Document | Element, name: string) {
  return Array.from(root.getElementsByTagNameNS("*", name));
}

function children(root: Element, name: string) {
  return Array.from(root.childNodes).filter((node): node is Element => node.nodeType === 1 && (node as Element).localName === name);
}

function paragraphText(paragraph: Element) {
  return Array.from(paragraph.getElementsByTagName("*"), node => {
    if (node.localName === "t") return node.textContent ?? "";
    if (node.localName === "tab") return "\t";
    if (node.localName === "br" || node.localName === "cr") return "\n";
    return "";
  }).join("").trim();
}

function* wordSections(bytes: Uint8Array) {
  const part = readOfficeParts(bytes, name => name === wordBody);
  const doc = part(wordBody);
  const body = doc && elements(doc, "body")[0];
  if (!body) throw new Error("Missing Word body");

  // Keep table cell boundaries and read nested content controls in document order.
  const stack = [body];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.localName === "p") {
      const value = paragraphText(node);
      if (value) yield value;
    } else if (node.localName === "tbl") {
      for (const row of children(node, "tr")) {
        const cells = children(row, "tc").map(cell => elements(cell, "p").map(paragraphText).filter(Boolean).join(" / "));
        if (cells.some(Boolean)) yield cells.join(" | ");
      }
    } else if (node.localName !== "del") {
      const blocks = Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);
      for (let i = blocks.length - 1; i >= 0; i--) stack.push(blocks[i]);
    }
  }
}

function richText(cell: Element) {
  return Array.from(cell.childNodes).map(node => {
    if (node.nodeType !== 1) return "";
    const item = node as Element;
    if (item.localName === "t") return item.textContent ?? "";
    if (item.localName === "r") return children(item, "t").map(child => child.textContent ?? "").join("");
    return "";
  }).join("");
}

function cellText(cell: Element, sharedStrings: string[]) {
  const type = cell.getAttribute("t");
  const raw = children(cell, "v")[0]?.textContent?.trim() ?? "";
  if (type === "inlineStr") {
    const inline = children(cell, "is")[0];
    return inline ? richText(inline) : "";
  }
  if (type === "s") return /^\d+$/.test(raw) ? sharedStrings[Number(raw)] ?? "" : "";
  if (type === "b" && (raw === "0" || raw === "1")) return raw === "1" ? "TRUE" : "FALSE";
  if (raw) return raw;
  return children(cell, "f").length ? "[formula without a saved result]" : "";
}

function* workbookSections(bytes: Uint8Array) {
  const part = readOfficeParts(bytes, name => [workbookPath, workbookRelations, sharedStringsPath].includes(name) || worksheetPath.test(name));
  const book = part(workbookPath), relations = part(workbookRelations);
  if (!book || !relations) throw new Error("Missing Excel workbook");
  const strings = part(sharedStringsPath);
  const sharedStrings = strings ? elements(strings, "si").map(richText) : [];
  const targets = new Map<string, string>();
  for (const rel of elements(relations, "Relationship")) {
    if (!rel.getAttribute("Type")?.endsWith("/worksheet") || rel.getAttribute("TargetMode") === "External") continue;
    const target = rel.getAttribute("Target"), id = rel.getAttribute("Id");
    if (!target || !id) continue;
    const path = target.startsWith("/") ? target.slice(1) : posix.normalize("xl/" + target);
    if (worksheetPath.test(path)) targets.set(id, path);
  }

  for (const sheet of elements(book, "sheet")) {
    const id = relationNamespaces.map(ns => sheet.getAttributeNS(ns, "id")).find(Boolean);
    const path = id && targets.get(id);
    if (!path) continue;
    const worksheet = part(path);
    if (!worksheet) throw new Error("Missing worksheet");
    let started = false;
    for (const row of elements(worksheet, "row")) {
      const cells = children(row, "c").flatMap(cell => {
        const value = cellText(cell, sharedStrings).trim();
        if (!value) return [];
        const address = cell.getAttribute("r");
        return [address ? address + ": " + value : value];
      });
      if (!cells.length) continue;
      if (!started) {
        yield "Worksheet: " + (sheet.getAttribute("name") ?? "Unnamed sheet");
        started = true;
      }
      yield cells.join(" | ");
    }
  }
}

async function pdfSections(bytes: Uint8Array, signal: AbortSignal): Promise<PdfDocumentText> {
  if (!Buffer.from(bytes.subarray(0, 1024)).includes(Buffer.from("%PDF-"))) throw new Error("Invalid PDF signature");
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const count = pdf.getPageCount();
  if (!count || count > maxPdfPages) throw new ImportError("Use a PDF of up to " + maxPdfPages + " pages. Split longer PDFs before attaching them.", 413);
  const pages = await readLocalPdfText(bytes, count, signal, { page: 200000, total: maxChatAttachmentTextChars });
  return { pageCount: count, pages };
}

function toExcerpt(name: string, sections: Iterable<string>): ChatAttachment {
  let text = "";
  for (const section of sections) {
    const separator = text ? "\n" : "";
    const remaining = maxChatAttachmentTextChars - text.length - separator.length;
    if (section.length > remaining) {
      if (remaining > 0) text += separator + section.slice(0, remaining);
      return { name, text: text.trimEnd(), truncated: true };
    }
    text += separator + section;
  }
  if (!text.trim()) throw new ImportError("No readable text or cells were found. Scanned PDFs need a searchable text layer.", 422);
  return { name, text, truncated: false };
}

const headers = { "Cache-Control": "no-store" };

export async function uploadChatDocument(request: Request, options: LocalImportOptions = {}) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Attach documents from this workspace." }, { status: 403, headers });
  }
  try {
    let name: string;
    try {
      name = decodeURIComponent(request.headers.get("x-chat-document-name") ?? "")
        .replace(/[\x00-\x1f\x7f/\\]/g, "_").trim();
    } catch { throw new ImportError("Choose a supported file with a valid name.", 400); }
    const extension = chatFileExtensions.find(ext => name.toLowerCase().endsWith(ext));
    if (!extension || name.length > maxChatAttachmentNameChars) {
      throw new ImportError("Choose PDF, Word, Excel, PNG, JPEG or WebP with a name of up to " + maxChatAttachmentNameChars + " characters.", 400);
    }
    const bytes = await readChatBody(request, maxChatFileBytes);
    if (!bytes.length) throw new ImportError("Choose a non-empty document.", 400);
    const byteLength = bytes.length;

    const image = (imageExtensions as readonly string[]).includes(extension);
    const pdf = extension === ".pdf" ? await pdfSections(bytes, request.signal) : undefined;
    const extracted = image ? await readChatImage(name, bytes, request.signal, options)
      : toExcerpt(name, pdf ? pdf.pages.filter(page => page.text.trim()).map(page => "PDF page " + page.page + "\n" + page.text)
        : extension === ".docx" ? wordSections(bytes) : workbookSections(bytes));
    request.signal.throwIfAborted();
    const documentId = storeDocument(name, extracted.text, pdf);
    return Response.json({ ...extracted, text: extracted.text.slice(0, 2000), documentId, characters: extracted.text.length, bytes: byteLength, ...(pdf ? { pageCount: pdf.pageCount } : {}), ...(image ? storeChatImage(name, bytes) : {}) }, { headers });
  } catch (error) {
    if (request.signal.aborted) return Response.json({ error: "Reading the document was stopped." }, { status: 499, headers });
    if (error instanceof ChatBodyLimitError) return Response.json({ error: "Each document must be 25 MB or smaller." }, { status: 413, headers });
    if (error instanceof ImportError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: "Could not read this attachment. Choose a readable document or a clear PNG, JPEG or WebP screenshot." }, { status: 422, headers });
  }
}
