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
  /** Tabela de duas colunas (campo / valor) com cabeçalho. */
  const kvTable = (rows: [string, string][], head: [string, string]) => {
    const ws = [W * 0.34, W * 0.66];
    const row = (cells: [string, string], isHead: boolean) => {
      doc.font("Helvetica").fontSize(9.5);
      const h = Math.max(doc.font(isHead ? "Helvetica-Bold" : "Helvetica-Bold").heightOfString(T(cells[0]), { width: ws[0] - 10 }), doc.font(isHead ? "Helvetica-Bold" : "Helvetica").heightOfString(T(cells[1]), { width: ws[1] - 10 })) + 8;
      if (doc.y + h > doc.page.height - 70) doc.addPage();
      const y = doc.y;
      if (isHead) doc.rect(L, y, W, h).fill("#0F2A4A"); else doc.rect(L, y, ws[0], h).fill("#F1F4F8");
      doc.font("Helvetica-Bold").fillColor(isHead ? "#ffffff" : "#33475B").text(T(cells[0]), L + 5, y + 4, { width: ws[0] - 10 });
      doc.font(isHead ? "Helvetica-Bold" : "Helvetica").fillColor(isHead ? "#ffffff" : "#111").text(T(cells[1]), L + ws[0] + 5, y + 4, { width: ws[1] - 10 });
      doc.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(0.4).strokeColor("#c3ccd3").stroke();
      doc.y = y + h;
    };
    row(head, true);
    for (const r of rows) row(r, false);
    doc.x = L;
  };

  for (const bl of blocks) {
    switch (bl.t) {
      case "cover": {
        if (bl.kicker) doc.moveDown(2).font("Helvetica-Bold").fontSize(9.5).fillColor("#F28C1E").text(T(bl.kicker), { align: "center", characterSpacing: 1 });
        doc.moveDown(bl.rows ? 2 : 6).font("Helvetica-Bold").fontSize(22).fillColor("#0F2A4A").text(T(o.coverHeading), { align: "center" });
        doc.moveDown(0.6).fontSize(16).text(T(bl.title), { align: "center" }).moveDown(bl.subtitle ? 0.8 : 2);
        if (bl.subtitle) doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#33475B").text(T(bl.subtitle), { align: "center" }).moveDown(1.6);
        if (bl.rows?.length) { kvTable(bl.rows, ["Identificação", "Dados"]); doc.moveDown(0.8); }
        doc.font("Helvetica").fontSize(bl.rows ? 9.5 : 11).fillColor("#333");
        for (const l of bl.lines) doc.text(T(l), L, doc.y, { width: W, align: "center" }).moveDown(0.3);
        doc.addPage();
        break;
      }
      case "h1":
        ensure(120); doc.moveDown(0.8).font("Helvetica-Bold").fontSize(14).fillColor("#0F2A4A").text(T(bl.text)).moveDown(0.3);
        doc.moveTo(L, doc.y).lineTo(L + W, doc.y).lineWidth(0.6).strokeColor("#9aa7b1").stroke().moveDown(0.4);
        break;
      case "h2":
        ensure(130); doc.moveDown(0.5).font("Helvetica-Bold").fontSize(11.5).fillColor("#0F2A4A").text(T(bl.text)).moveDown(0.2);
        break;
      case "p":
        doc.font(bl.bold ? "Helvetica-Bold" : bl.italic ? "Helvetica-Oblique" : "Helvetica").fontSize(10.5).fillColor(bl.italic ? "#555" : "#111").text(T(bl.text), L, doc.y, { width: W, align: bl.align ?? "justify" }).moveDown(0.35);
        break;
      case "list":
        doc.font("Helvetica").fontSize(10.5).fillColor("#111");
        bl.items.forEach((it, i) => { ensure(18); doc.text(T(`${bl.numbered ? `${i + 1}.` : "•"}  ${it}`), L + 8, doc.y, { width: W - 8 }); doc.moveDown(0.15); });
        doc.x = L; doc.moveDown(0.3);
        break;
      case "kv": {
        if (bl.head) { kvTable(bl.rows, bl.head); doc.moveDown(0.5); break; }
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
      case "note": {
        doc.font("Helvetica").fontSize(9.5);
        const body = T(bl.text); const h = doc.heightOfString(body, { width: W - 24 }) + 30;
        ensure(h + 6); const y = doc.y;
        doc.rect(L, y, W, h).fill(bl.tone === "warn" ? "#FDF0DC" : "#EEF4FB");
        doc.rect(L, y, 4, h).fill(bl.tone === "warn" ? "#F28C1E" : "#0F2A4A");
        doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0F2A4A").text(T(bl.title), L + 14, y + 8, { width: W - 24 });
        doc.font("Helvetica").fontSize(9.5).fillColor("#222").text(body, L + 14, doc.y + 2, { width: W - 24, align: "justify" });
        doc.x = L; doc.y = y + h + 8;
        break;
      }
      case "sign": {
        ensure(130);
        if (bl.place) doc.font("Helvetica").fontSize(10.5).fillColor("#111").text(T(bl.place), L, doc.y, { width: W, align: "center" });
        doc.moveDown(2.2);
        const y = doc.y; doc.moveTo(L + W * 0.2, y).lineTo(L + W * 0.8, y).lineWidth(0.6).strokeColor("#333").stroke();
        doc.y = y + 4;
        bl.lines.forEach((l, i) => doc.font(i === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(10).fillColor("#111").text(T(l), L, doc.y, { width: W, align: "center" }));
        doc.x = L; doc.moveDown(1);
        break;
      }
      case "pagebreak":
        doc.addPage();
        break;
      case "table": {
        const ws = bl.widths.map((p) => (p / 100) * W);
        const fs = bl.small ? 8 : 9;
        const row = (cells: string[], head: boolean) => {
          doc.font(head ? "Helvetica-Bold" : "Helvetica").fontSize(fs);
          const h = Math.max(...cells.map((t, i) => doc.heightOfString(T(t), { width: ws[i] - 8 }))) + 8;
          if (doc.y + h > doc.page.height - 70) { doc.addPage(); if (!head) { row(bl.head, true); doc.font("Helvetica").fontSize(fs); } }
          const y = doc.y; let x = L;
          if (head) doc.rect(L, y, W, h).fill("#0F2A4A");
          cells.forEach((t, i) => { doc.fillColor(head ? "#ffffff" : "#111").text(T(t), x + 4, y + 4, { width: ws[i] - 8 }); x += ws[i]; });
          doc.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(0.4).strokeColor("#c3ccd3").stroke();
          doc.y = y + h;
        };
        ensure(80); row(bl.head, true);
        for (const r of bl.rows) row(r, false);
        doc.x = L; doc.moveDown(0.6);
        break;
      }
      case "photos": {
        if (bl.single) {
          for (const p of bl.items) {
            const img = await loadImage(p.storageKey, p.mimeType);
            if (img) { ensure(300); try { doc.image(img, L + W * 0.1, doc.y, { fit: [W * 0.8, 280], align: "center" }); doc.y += 284; } catch { /* imagem ilegível */ } }
            doc.font("Helvetica-Oblique").fontSize(8.5).fillColor("#444").text(T(img ? p.caption : `${p.caption} (imagem em formato não incorporável)`), L, doc.y, { width: W, align: "center" });
            doc.x = L; doc.moveDown(0.6);
          }
          break;
        }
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
  const cell = (text: string, pct: number, head = false, opts: { label?: boolean; size?: number } = {}) => new TableCell({
    width: { size: pct, type: WidthType.PERCENTAGE }, shading: head ? { fill: "0F2A4A" } : opts.label ? { fill: "F1F4F8" } : undefined,
    borders: { top: border, bottom: border, left: border, right: border },
    children: text.split("\n").map((line) => new Paragraph({ children: [new TextRun({ text: line, bold: head || opts.label, color: head ? "FFFFFF" : undefined, size: opts.size ?? 18 })] })),
  });
  const kvTable = (rows: [string, string][], head: [string, string]) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ tableHeader: true, children: [cell(head[0], 34, true), cell(head[1], 66, true)] }), ...rows.map(([k, v]) => new TableRow({ cantSplit: true, children: [cell(k, 34, false, { label: true }), cell(v, 66)] }))],
  });
  for (const bl of blocks) {
    switch (bl.t) {
      case "cover":
        if (bl.kicker) children.push(new Paragraph({ spacing: { before: 600 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: bl.kicker, bold: true, size: 19, color: "F28C1E" })] }));
        children.push(new Paragraph({ spacing: { before: bl.rows ? 800 : 2400 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: o.coverHeading, bold: true, size: 44, color: "0F2A4A" })] }));
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: bl.subtitle ? 200 : 600 }, children: [new TextRun({ text: bl.title, bold: true, size: 32, color: "0F2A4A" })] }));
        if (bl.subtitle) children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 }, children: [new TextRun({ text: bl.subtitle, bold: true, size: 21, color: "33475B" })] }));
        if (bl.rows?.length) { children.push(kvTable(bl.rows, ["Identificação", "Dados"])); children.push(new Paragraph({ children: [] })); }
        for (const l of bl.lines) children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: l, size: bl.rows ? 19 : 22, italics: !!bl.rows })] }));
        children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
        break;
      case "h1": children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 }, children: [new TextRun({ text: bl.text })] })); break;
      case "h2": children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: bl.text })] })); break;
      case "p": children.push(new Paragraph({ alignment: bl.align === "center" ? AlignmentType.CENTER : AlignmentType.JUSTIFIED, spacing: { after: 100 }, children: [new TextRun({ text: bl.text, italics: bl.italic, bold: bl.bold, size: 21 })] })); break;
      case "list": bl.items.forEach((it, i) => children.push(new Paragraph(bl.numbered ? { indent: { left: 360, hanging: 360 }, children: [new TextRun({ text: `${i + 1}. ${it}`, size: 21 })] } : { bullet: { level: 0 }, children: [new TextRun({ text: it, size: 21 })] }))); break;
      case "kv":
        children.push(bl.head ? kvTable(bl.rows, bl.head) : new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: bl.rows.map(([k, v]) => new TableRow({ children: [cell(k, 33, false, { label: true }), cell(v, 67)] })) }));
        children.push(new Paragraph({ children: [] }));
        break;
      case "table":
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: bl.head.map((h, i) => cell(h, bl.widths[i], true, { size: bl.small ? 16 : 18 })) }), ...bl.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, bl.widths[i], false, { size: bl.small ? 16 : 18 })) }))] }));
        children.push(new Paragraph({ children: [] }));
        break;
      case "note": {
        const nb = { style: BorderStyle.SINGLE, size: 4, color: bl.tone === "warn" ? "F28C1E" : "9FB3C8" };
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: [new TableCell({
          width: { size: 100, type: WidthType.PERCENTAGE }, shading: { fill: bl.tone === "warn" ? "FDF0DC" : "EEF4FB" },
          borders: { top: nb, bottom: nb, right: nb, left: { style: BorderStyle.SINGLE, size: 24, color: bl.tone === "warn" ? "F28C1E" : "0F2A4A" } },
          margins: { top: 100, bottom: 100, left: 160, right: 160 },
          children: [new Paragraph({ children: [new TextRun({ text: bl.title, bold: true, size: 19, color: "0F2A4A" })] }), new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: [new TextRun({ text: bl.text, size: 19 })] })],
        })] })] }));
        children.push(new Paragraph({ children: [] }));
        break;
      }
      case "sign":
        if (bl.place) children.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new TextRun({ text: bl.place, size: 21 })] }));
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 720 }, children: [new TextRun({ text: "_____________________________________________", size: 21 })] }));
        bl.lines.forEach((l, i) => children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: l, bold: i === 0, size: 21 })] })));
        children.push(new Paragraph({ children: [] }));
        break;
      case "pagebreak": children.push(new Paragraph({ pageBreakBefore: true, children: [] })); break;
      case "photos":
        for (const p of bl.items) {
          const img = await loadImage(p.storageKey, p.mimeType);
          if (img) {
            const dim = imageSize(img, p.mimeType); const w = bl.single ? 440 : 300; const h = dim ? Math.round((w * dim.h) / dim.w) : 225;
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
    styles: {
      default: { document: { run: { font: "Calibri" } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, color: "0F2A4A" }, paragraph: { spacing: { before: 360, after: 120 }, keepNext: true } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 23, bold: true, color: "0F2A4A" }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true } },
      ],
    },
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
