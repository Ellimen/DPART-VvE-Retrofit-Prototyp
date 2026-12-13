import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openKnowledge } from "../lib/chat-knowledge.ts";
const directory = mkdtempSync(join(tmpdir(), "vivi-doc-test-"));
process.env.VVE_DATABASE_PATH = join(directory, "test.sqlite");
after(() => rmSync(directory, { recursive: true, force: true }));
import { PDFDocument } from "pdf-lib";
import { strToU8, zipSync } from "fflate";
import { uploadChatDocument } from "../lib/chat-documents.ts";
import { maxChatAttachmentTextChars, maxChatFileBytes } from "../lib/chat-model.ts";

const wordNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const sheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageNS = "http://schemas.openxmlformats.org/package/2006/relationships";
const zip = parts => zipSync(Object.fromEntries(Object.entries(parts).map(([name, text]) => [name, strToU8(text)])));
const request = (name, body, headers = {}) => new Request("http://localhost/api/chat/attachments", {
  method: "POST", body,
  headers: { "content-type": "application/octet-stream", "x-chat-document-name": encodeURIComponent(name), ...headers },
});

test("Word attachment keeps paragraph order, Unicode and table cell boundaries", async () => {
  const bytes = zip({ "word/document.xml": `<w:document xmlns:w="${wordNS}"><w:body>
    <w:p><w:r><w:t>VvE &amp; Dämmung</w:t></w:r></w:p>
    <w:tbl><w:tr>
      <w:tc><w:p><w:r><w:t>Dach</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>24.000 €</w:t></w:r></w:p></w:tc>
    </w:tr></w:tbl>
  </w:body></w:document>` });
  const result = await uploadChatDocument(request("Dämmung.DOCX", bytes));
  assert.equal(result.status, 200);
  const { documentId, characters, bytes: size, ...rest } = await result.json(); assert.ok(documentId.startsWith("doc-")); assert.ok(characters > 0);
  assert.deepEqual(rest, { name: "Dämmung.DOCX", text: "VvE & Dämmung\nDach | 24.000 €", truncated: false });
});

test("Excel attachment uses workbook order, worksheet names, shared strings and cached cell values", async () => {
  const bytes = zip({
    "xl/workbook.xml": `<workbook xmlns="${sheetNS}" xmlns:r="${relNS}"><sheets>
      <sheet name="Budget" r:id="rId3"/><sheet name="Zeitplan" r:id="rId1"/>
    </sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packageNS}">
      <Relationship Id="rId1" Type="${relNS}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId3" Type="${relNS}/worksheet" Target="/xl/worksheets/sheet3.xml"/>
    </Relationships>`,
    "xl/sharedStrings.xml": `<sst xmlns="${sheetNS}"><si><r><t>Dach</t></r><r><t>arbeiten</t></r></si></sst>`,
    "xl/worksheets/sheet3.xml": `<worksheet xmlns="${sheetNS}"><sheetData>
      <row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2"><f>8+4</f><v>12</v></c><c r="D2"><f>C2*2</f></c></row>
    </sheetData></worksheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${sheetNS}"><sheetData>
      <row r="1"><c r="A1" t="inlineStr"><is><t>Herbst</t></is></c><c r="B1" t="b"><v>1</v></c></row>
    </sheetData></worksheet>`,
  });
  const result = await uploadChatDocument(request("Plan.xlsx", bytes));
  assert.equal(result.status, 200);
  const attachment = await result.json();
  assert.equal(attachment.text, "Worksheet: Budget\nA2: Dacharbeiten | C2: 12 | D2: [formula without a saved result]\nWorksheet: Zeitplan\nA1: Herbst | B1: TRUE");
  assert.equal(attachment.truncated, false);
});

test("PDF attachment preserves physical page numbers and reports a missing text layer", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.addPage().drawText("Kosten: 24000 EUR");
  pdf.addPage();
  const result = await uploadChatDocument(request("MJOP.pdf", await pdf.save()));
  assert.equal(result.status, 200);
  const uploaded = await result.json();
  assert.match(uploaded.text, /^PDF page 2\nKosten: 24000 EUR/);
  assert.equal(uploaded.pageCount, 3);
  const stored = openKnowledge();
  try {
    assert.equal(stored.pdfPageCount(uploaded.documentId), 3);
    assert.equal(stored.pdfPage(uploaded.documentId, 1), "");
    assert.equal(stored.pdfPage(uploaded.documentId, 3), "");
    assert.match(stored.pdfPage(uploaded.documentId, 2), /24000/);
  } finally { stored.close(); }

  const blank = await PDFDocument.create();
  blank.addPage();
  const unavailable = await uploadChatDocument(request("Scan.pdf", await blank.save()));
  assert.equal(unavailable.status, 422);
  assert.match((await unavailable.json()).error, /searchable text layer/);
});

test("the parser flags limited excerpts and rejects unsupported, malformed and oversized inputs", async () => {
  const longWord = zip({ "word/document.xml": `<w:document xmlns:w="${wordNS}"><w:body><w:p><w:r><w:t>${"x".repeat(maxChatAttachmentTextChars + 10)}</w:t></w:r></w:p></w:body></w:document>` });
  const response = await uploadChatDocument(request("Long.docx", longWord));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.truncated, true);
  assert.equal(body.text.length, 2000);
  assert.equal(body.characters, maxChatAttachmentTextChars);
  const knowledge = openKnowledge();
  try { assert.equal(knowledge.get(body.documentId).text.length, maxChatAttachmentTextChars); } finally { knowledge.close(); }
  assert.equal((await uploadChatDocument(request("Legacy.xls", longWord))).status, 400);
  assert.equal((await uploadChatDocument(request("Broken.xlsx", strToU8("wrong format")))).status, 422);
  assert.equal((await uploadChatDocument(request("Broken.pdf", strToU8("wrong format")))).status, 422);
  assert.equal((await uploadChatDocument(request("Size.docx", longWord, { "content-length": String(maxChatFileBytes + 1) }))).status, 413);
  assert.equal((await uploadChatDocument(request("Size.docx", new Uint8Array(maxChatFileBytes + 1)))).status, 413);
  assert.equal((await uploadChatDocument(request("Origin.docx", longWord, { "sec-fetch-site": "cross-site" }))).status, 403);
});
