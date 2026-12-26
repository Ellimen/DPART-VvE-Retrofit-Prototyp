import { strToU8, zipSync } from "fflate";
import type { Assessment } from "./assessment-model.ts";
import type { FeasibilityData } from "./feasibility-model.ts";
import { decisionBriefBlocks } from "./feasibility-brief.ts";

export const wordMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRels = "http://schemas.openxmlformats.org/package/2006/relationships";

function run(text: string, bold = false, size = 22, color = "20383B") {
  const clean = text.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = clean.split(/\r\n?|\n/).map(line => '<w:t xml:space="preserve">' + line + "</w:t>").join("<w:br/>");
  return `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${bold ? "<w:b/>" : ""}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr>${lines}</w:r>`;
}

function estimates(rows: string[][]) {
  const margin = ["top", "left", "bottom", "right"].map(side =>
    '<w:' + side + ' w:w="110" w:type="dxa"/>').join("");
  const body = rows.map((row, i) => {
    const cells = row.map(text => {
      const fill = i === 0 ? "175B4B" : i === 1 ? "E3F1EB" : "F2F6F4";
      return '<w:tc><w:tcPr><w:tcW w:w="4670" w:type="dxa"/><w:shd w:fill="' + fill + '"/></w:tcPr><w:p>' +
        run(text, i === 0, 21, i === 0 ? "FFFFFF" : "20383B") + "</w:p></w:tc>";
    }).join("");
    return "<w:tr><w:trPr><w:cantSplit/>" + (i === 0 ? "<w:tblHeader/>" : "") + "</w:trPr>" + cells + "</w:tr>";
  }).join("");
  return '<w:tbl><w:tblPr><w:tblW w:w="9340" w:type="dxa"/><w:tblCellMar>' + margin +
    '</w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="4670"/><w:gridCol w:w="4670"/></w:tblGrid>' + body + "</w:tbl>";
}

export function decisionWord(building: Assessment, data: FeasibilityData, projectName?: string) {
  const body = decisionBriefBlocks(building, data).map(block => {
    if (block.kind === "table") return estimates(block.rows);
    if (block.kind === "status") return '<w:p><w:pPr><w:keepNext/><w:shd w:fill="EEF2F5"/><w:spacing w:before="130" w:after="120"/></w:pPr>' + run(block.label + " " + block.text, true, 24, "20383B") + "</w:p>";
    if (block.kind === "text") {
      return '<w:p><w:pPr><w:spacing w:before="90" w:after="110" w:line="288" w:lineRule="auto"/></w:pPr>' +
        (block.label ? run(block.label + " ", true) : "") + run(block.text) + "</w:p>";
    }
    const size = { title: 40, section: 30, scenario: 26 }[block.kind];
    const level = { title: 0, section: 1, scenario: 2 }[block.kind];
    return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="' +
      level + '"/></w:pPr>' + run(block.text, true, size, "155948") + "</w:p>";
  }).join("");
  const heading = "VvE   /   RENOVATION OPTIONS" + (projectName ? "     ·     " + projectName : "");
  const document = xml + '<w:document xmlns:w="' + word + '" xmlns:r="' + relationships +
    '"><w:body><w:p><w:pPr><w:keepNext/></w:pPr>' + run(heading, true, 19, "48675F") + "</w:p>" + body +
    '<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1250" w:right="1283" w:bottom="1250" w:left="1283" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const rel = (id: string, type: string, target: string) => strToU8(xml + '<Relationships xmlns="' + packageRels +
    '"><Relationship Id="' + id + '" Type="' + relationships + '/' + type + '" Target="' + target + '"/></Relationships>');
  return zipSync({
    "[Content_Types].xml": strToU8(xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="' + wordMime + '.main+xml"/>' +
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'),
    "_rels/.rels": rel("main", "officeDocument", "word/document.xml"),
    "word/document.xml": strToU8(document),
    "word/_rels/document.xml.rels": rel("footer", "footer", "footer1.xml"),
    "word/footer1.xml": strToU8(xml + '<w:ftr xmlns:w="' + word + '"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>' +
      run("Renovation options    /    ", false, 18, "48675F") + '<w:fldSimple w:instr="PAGE"/></w:p></w:ftr>'),
  });
}
