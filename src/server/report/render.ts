import zlib from "node:zlib";
import PDFDocument from "pdfkit";
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";
import type { ReportContent } from "@/lib/report";
import { readFile } from "../storage";
import { toBlocks, type Block } from "./blocks";

/**
 * Exportação do laudo (RF-101). O PDF usa as fontes padrão do PDF (Helvetica, codificação WinAnsi), que cobrem
 * o português; caracteres fora dela são trocados por equivalentes simples. Fotos: PNG e JPEG (WEBP é listado sem imagem).
 */

const WINANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const MAP: Record<string, string> = { "²": "2", "³": "3", "¹": "1", "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "≠": "!=", "✓": "v", "✔": "v", "✗": "x", " ": " ", " ": " ", " ": " " };
export const winAnsi = (s: string) => [...s].map((ch) => MAP[ch] ?? (ch.charCodeAt(0) < 256 || WINANSI_EXTRA.has(ch) ? ch : "?")).join("");

/** Lê a foto e confere se ela pode ser incorporada (PNG com dados íntegros ou JPEG); senão, só a legenda entra. */
async function loadImage(key: string, mime: string): Promise<Buffer | null> {
  if (!/^image\/(png|jpeg)$/.test(mime)) return null;
  let b: Buffer;
  try { b = await readFile(key); } catch { return null; }
  if (mime === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8 && jpegSize(b) ? b : null;
  return pngOk(b) ? b : null;
}

function pngOk(b: Buffer) {
  if (b.length < 33 || b.subarray(1, 4).toString("latin1") !== "PNG") return false;
  const idat: Buffer[] = []; let i = 8;
  while (i + 8 <= b.length) {
    const len = b.readUInt32BE(i); const type = b.subarray(i + 4, i + 8).toString("latin1");
    if (i + 12 + len > b.length) return false;
    if (type === "IDAT") idat.push(b.subarray(i + 8, i + 8 + len));
    if (type === "IEND") break;
    i += 12 + len;
  }
  try { zlib.inflateSync(Buffer.concat(idat)); return idat.length > 0; } catch { return false; }
}

/** Opções de um documento genérico feito de blocos (laudo, relatórios gerenciais). */
export type DocOptions = { title: string; author: string; subject: string; footer: string; draft: boolean; coverHeading: string };
const reportOptions = (c: ReportContent): DocOptions => ({
  title: `${c.meta.reportCode} — ${c.meta.title}`, author: c.responsibility.name ?? "SIIGP", subject: "Laudo de inspeção predial",
  footer: `${c.meta.reportCode} — Revisão ${c.meta.revision}${c.meta.draft ? " — MINUTA" : ""}`, draft: c.meta.draft, coverHeading: "LAUDO DE INSPEÇÃO PREDIAL",
});

export const renderPdf = (c: ReportContent) => renderBlocksPdf(toBlocks(c), reportOptions(c));
export const renderDocx = (c: ReportContent) => renderBlocksDocx(toBlocks(c), reportOptions(c));

export async function renderBlocksPdf(blocks: Block[], o: DocOptions): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margins: { top: 60, bottom: 64, left: 56, right: 56 }, bufferPages: true, info: { Title: winAnsi(o.title), Author: winAnsi(o.author), Subject: winAnsi(o.subject) } });
  const chunks: Buffer[] = [];
  doc.on("data", (d: Buffer) => chunks.push(d));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const W = doc.page.width - 112; const L = 56;
  const T = (s: string) => winAnsi(s);
  const ensure = (h: number) => { if (doc.y + h > doc.page.height - 70) doc.addPage(); };

  for (const bl of blocks) {
    switch (bl.t) {
      case "cover":
        doc.moveDown(6).font("Helvetica-Bold").fontSize(22).fillColor("#1d2b36").text(T(o.coverHeading), { align: "center" });
        doc.moveDown(0.6).fontSize(16).text(T(bl.title), { align: "center" }).moveDown(2);
        doc.font("Helvetica").fontSize(11).fillColor("#333");
        for (const l of bl.lines) doc.text(T(l), { align: "center" }).moveDown(0.3);
        doc.addPage();
        break;
      case "h1":
        ensure(60); doc.moveDown(0.8).font("Helvetica-Bold").fontSize(14).fillColor("#1d2b36").text(T(bl.text)).moveDown(0.3);
        doc.moveTo(L, doc.y).lineTo(L + W, doc.y).lineWidth(0.6).strokeColor("#9aa7b1").stroke().moveDown(0.4);
        break;
      case "h2":
        ensure(90); doc.moveDown(0.5).font("Helvetica-Bold").fontSize(11.5).fillColor("#1d2b36").text(T(bl.text)).moveDown(0.2);
        break;
      case "p":
        doc.font(bl.bold ? "Helvetica-Bold" : bl.italic ? "Helvetica-Oblique" : "Helvetica").fontSize(10.5).fillColor(bl.italic ? "#555" : "#111").text(T(bl.text), { align: "justify" }).moveDown(0.35);
        break;
      case "list":
        doc.font("Helvetica").fontSize(10.5).fillColor("#111");
        for (const it of bl.items) { ensure(18); doc.text(T(`•  ${it}`), L + 8, doc.y, { width: W - 8 }); doc.moveDown(0.15); }
        doc.x = L; doc.moveDown(0.3);
        break;
      case "kv": {
        for (const [k, v] of bl.rows) {
          doc.font("Helvetica").fontSize(10);
          const h = Math.max(doc.heightOfString(T(v), { width: W * 0.65 }), doc.heightOfString(T(k), { width: W * 0.33 }));
          ensure(h + 6); const y = doc.y;
          doc.font("Helvetica-Bold").fillColor("#444").text(T(k), L, y, { width: W * 0.33 });
          doc.font("Helvetica").fillColor("#111").text(T(v), L + W * 0.35, y, { width: W * 0.65 });
          doc.y = y + h + 4;
        }
        doc.x = L; doc.moveDown(0.3);
        break;
      }
      case "table": {
        const ws = bl.widths.map((p) => (p / 100) * W);
        const row = (cells: string[], head: boolean) => {
          doc.font(head ? "Helvetica-Bold" : "Helvetica").fontSize(9);
          const h = Math.max(...cells.map((t, i) => doc.heightOfString(T(t), { width: ws[i] - 8 }))) + 8;
          if (doc.y + h > doc.page.height - 70) { doc.addPage(); if (!head) row(bl.head, true); }
          const y = doc.y; let x = L;
          if (head) doc.rect(L, y, W, h).fill("#e8edf1");
          cells.forEach((t, i) => { doc.fillColor("#111").text(T(t), x + 4, y + 4, { width: ws[i] - 8 }); x += ws[i]; });
          doc.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(0.4).strokeColor("#c3ccd3").stroke();
          doc.y = y + h;
        };
        ensure(40); row(bl.head, true);
        for (const r of bl.rows) row(r, false);
        doc.x = L; doc.moveDown(0.6);
        break;
      }
      case "photos": {
        const colW = (W - 16) / 2; let col = 0; let rowTop = doc.y; let rowH = 0;
        for (const p of bl.items) {
          const img = await loadImage(p.storageKey, p.mimeType);
          const capH = 26; const imgH = img ? 150 : 0;
          if (col === 0) { if (doc.y + imgH + capH > doc.page.height - 70) doc.addPage(); rowTop = doc.y; rowH = 0; }
          const x = L + col * (colW + 16);
          if (img) { try { doc.image(img, x, rowTop, { fit: [colW, imgH], align: "center" }); } catch { /* imagem ilegível: só a legenda */ } }
          doc.font("Helvetica-Oblique").fontSize(8.5).fillColor("#444").text(T(img ? p.caption : `${p.caption} (imagem em formato não incorporável)`), x, rowTop + imgH + 4, { width: colW });
          rowH = Math.max(rowH, imgH + capH);
          col = (col + 1) % 2;
          if (col === 0) doc.y = rowTop + rowH + 8;
        }
        if (col === 1) doc.y = rowTop + rowH + 8;
        doc.x = L; doc.moveDown(0.3);
        break;
      }
    }
  }
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    if (o.draft) {
      doc.save().rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] }).font("Helvetica-Bold").fontSize(70).fillColor("#d0453a").opacity(0.09)
        .text("MINUTA", 0, doc.page.height / 2 - 40, { width: doc.page.width, align: "center", lineBreak: false }).restore().opacity(1);
    }
    const bottom = doc.page.margins.bottom; doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor("#666").text(T(`${o.footer} — página ${i + 1} de ${range.count}`), L, doc.page.height - 40, { width: W, align: "center", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
  return done;
}

export async function renderBlocksDocx(blocks: Block[], o: DocOptions): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [];
  const border = { style: BorderStyle.SINGLE, size: 4, color: "C3CCD3" };
  const cell = (text: string, pct: number, head = false) => new TableCell({
    width: { size: pct, type: WidthType.PERCENTAGE }, shading: head ? { fill: "E8EDF1" } : undefined,
    borders: { top: border, bottom: border, left: border, right: border },
    children: [new Paragraph({ children: [new TextRun({ text, bold: head, size: 18 })] })],
  });
  for (const bl of blocks) {
    switch (bl.t) {
      case "cover":
        children.push(new Paragraph({ spacing: { before: 2400 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: o.coverHeading, bold: true, size: 44 })] }));
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 600 }, children: [new TextRun({ text: bl.title, bold: true, size: 32 })] }));
        for (const l of bl.lines) children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: l, size: 22 })] }));
        children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
        break;
      case "h1": children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 }, children: [new TextRun({ text: bl.text })] })); break;
      case "h2": children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: bl.text })] })); break;
      case "p": children.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 100 }, children: [new TextRun({ text: bl.text, italics: bl.italic, bold: bl.bold, size: 21 })] })); break;
      case "list": for (const it of bl.items) children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: it, size: 21 })] })); break;
      case "kv":
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: bl.rows.map(([k, v]) => new TableRow({ children: [cell(k, 33, true), cell(v, 67)] })) }));
        children.push(new Paragraph({ children: [] }));
        break;
      case "table":
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: bl.head.map((h, i) => cell(h, bl.widths[i], true)) }), ...bl.rows.map((r) => new TableRow({ children: r.map((t, i) => cell(t, bl.widths[i])) }))] }));
        children.push(new Paragraph({ children: [] }));
        break;
      case "photos":
        for (const p of bl.items) {
          const img = await loadImage(p.storageKey, p.mimeType);
          if (img) {
            const dim = imageSize(img, p.mimeType); const w = 300; const h = dim ? Math.round((w * dim.h) / dim.w) : 225;
            children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: p.mimeType === "image/png" ? "png" : "jpg", data: img, transformation: { width: w, height: Math.min(h, 420) } })] }));
          }
          children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new TextRun({ text: img ? p.caption : `${p.caption} (imagem em formato não incorporável)`, italics: true, size: 18 })] }));
        }
        break;
    }
  }
  const footerText = `${o.footer} — página `;
  const doc = new Document({
    creator: o.author, title: o.title, description: o.subject,
    styles: { default: { document: { run: { font: "Calibri" } } } },
    sections: [{
      properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
      headers: o.draft ? { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "MINUTA EM ELABORAÇÃO — SEM VALIDADE TÉCNICA", bold: true, color: "D0453A", size: 18 })] })] }) } : undefined,
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: footerText, size: 16, color: "666666" }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "666666" }), new TextRun({ text: " de ", size: 16, color: "666666" }), new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: "666666" })] })] }) },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}

/** Dimensões de PNG/JPEG lidas do cabeçalho, para manter a proporção no DOCX. */
function imageSize(b: Buffer, mime: string): { w: number; h: number } | null {
  if (mime === "image/png" && b.length > 24) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (mime === "image/jpeg") return jpegSize(b);
  return null;
}

function jpegSize(b: Buffer): { w: number; h: number } | null {
  {
    let i = 2;
    while (i < b.length - 9) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}
