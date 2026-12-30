import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { Assessment } from "./assessment-model.ts";
import type { FeasibilityData } from "./feasibility-model.ts";
import { decisionBriefBlocks } from "./feasibility-brief.ts";

export const pdfMime = "application/pdf";

// A4 with fixed header/footer margins, using the same content as the Word brief.
export async function decisionPdf(building: Assessment, data: FeasibilityData, projectName?: string) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.12, .22, .23), green = rgb(.08, .35, .29);
  const width = 595.28, height = 841.89, margin = 48, bottom = 54, contentWidth = width - margin * 2;
  doc.setTitle("Renovation options — " + (projectName || building.building.name));
  doc.setAuthor("VvE renovation workspace");
  const clean = (text: string) => text.normalize("NFC").replace(/\t/g, "    ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
    const lines: string[] = [];
    for (const paragraph of clean(text).split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        if (font.widthOfTextAtSize(line ? line + " " + word : word, size) <= maxWidth) {
          line = line ? line + " " + word : word;
          continue;
        }
        if (line) { lines.push(line); line = ""; }
        for (const char of word) {
          if (line && font.widthOfTextAtSize(line + char, size) > maxWidth) { lines.push(line); line = ""; }
          line += char;
        }
      }
      lines.push(line);
    }
    return lines;
  }
  let page = doc.addPage([width, height]), y = height - 79;
  function header() {
    page.drawText("VvE  /  RENOVATION OPTIONS  /  OWNERS MEETING", { x: margin, y: height - 40, font: bold, size: 9, color: green });
    page.drawLine({ start: { x: margin, y: height - 52 }, end: { x: width - margin, y: height - 52 }, color: green, thickness: 1 });
  }
  function nextPage() { page = doc.addPage([width, height]); y = height - 79; header(); }
  function ensure(space: number) { if (y - space < bottom) nextPage(); }
  function paragraph(text: string, size = 11, heading = false, gap = 9) {
    const font = heading ? bold : regular, lineHeight = size * 1.4;
    const lines = wrap(text, font, size, contentWidth);
    if (heading) ensure(Math.min(lines.length * lineHeight + 30, height - 150));
    for (const line of lines) {
      ensure(lineHeight);
      if (line) page.drawText(line, { x: margin, y, font, size, color: heading ? green : ink });
      y -= lineHeight;
    }
    y -= gap;
  }
  try {
    header();
    if (projectName) paragraph("Project: " + projectName, 11, true);
    for (const block of decisionBriefBlocks(building, data)) {
      if (block.kind === "status") {
        const lines = wrap(block.label + " " + block.text, bold, 12, contentWidth - 16), boxHeight = lines.length * 17 + 16;
        ensure(boxHeight + 16);
        const top = y + 12;
        page.drawRectangle({ x: margin, y: top - boxHeight, width: contentWidth, height: boxHeight, color: rgb(.93, .95, .97) });
        lines.forEach((line, index) => page.drawText(line, { x: margin + 8, y: top - 20 - index * 17, font: bold, size: 12, color: ink }));
        y = top - boxHeight - 14;
        continue;
      }
      if (block.kind !== "table") {
        if (block.kind === "text") paragraph((block.label ? block.label + " " : "") + block.text);
        else { y -= 6; paragraph(block.text, block.kind === "title" ? 20 : block.kind === "section" ? 15 : 12, true); }
        continue;
      }
      const tableHeight = block.rows.reduce((total, row, index) => total + Math.max(...row.map(text => wrap(text, index === 0 ? bold : regular, 10, contentWidth / row.length - 16).length)) * 14 + 16, 0);
      if (tableHeight <= height - 79 - bottom) ensure(tableHeight);
      for (const [index, row] of block.rows.entries()) {
        const font = index === 0 ? bold : regular, size = 10, lineHeight = 14, padding = 8;
        const columnWidth = contentWidth / row.length;
        const cells = row.map(text => wrap(text, font, size, columnWidth - padding * 2));
        const count = Math.max(...cells.map(lines => lines.length));
        let offset = 0;
        while (offset < count) {
          ensure(padding * 2 + lineHeight);
          const take = Math.min(count - offset, Math.max(1, Math.floor((y - bottom - padding * 2) / lineHeight)));
          const rowHeight = take * lineHeight + padding * 2;
          page.drawRectangle({ x: margin, y: y - rowHeight + 4, width: contentWidth, height: rowHeight,
            color: index === 0 ? green : rgb(.93, .96, .94) });
          cells.forEach((lines, column) => lines.slice(offset, offset + take).forEach((line, i) => {
            if (line) page.drawText(line, { x: margin + column * columnWidth + padding, y: y - padding - i * lineHeight - 6,
              font, size, color: index === 0 ? rgb(1, 1, 1) : ink });
          }));
          y -= rowHeight;
          offset += take;
          if (offset < count) nextPage();
        }
      }
      y -= 12;
    }
    const pages = doc.getPages();
    pages.forEach((item, index) => item.drawText("Renovation options  /  " + (index + 1) + " of " + pages.length,
      { x: margin, y: 29, font: regular, size: 9, color: ink }));
    return await doc.save();
  } catch (error) {
    if (error instanceof Error && /cannot encode/i.test(error.message)) {
      throw new Error("This brief contains a character the PDF font cannot display. Download the Word version, or remove that character and try again.");
    }
    throw error;
  }
}
