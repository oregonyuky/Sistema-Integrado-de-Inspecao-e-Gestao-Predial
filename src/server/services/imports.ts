import ExcelJS from "exceljs";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { AppError, invalid, notFound, toAppError } from "../errors";
import { audit } from "../audit";
import { assertProjectAccess } from "../access";
import { componentSchema, interventionSchema } from "../validation";
import { ensureUuid } from "./common";
import { createComponent } from "./components";
import { createIntervention } from "./interventions";
import { ensureDefaults } from "./options";
import { XLSX_MIME } from "./exports";

/**
 * MOD-15 — RF-167: importação de cadastros (componentes) e históricos (intervenções) por planilha CSV ou XLSX.
 * Etapa 1 ("check"): confere colunas, formato e referências de cada linha, sem gravar nada.
 * Etapa 2 ("apply"): cada linha válida é gravada sozinha pelo mesmo serviço da tela (todas as regras e travas do banco valem);
 * uma linha que falhar não grava nada e entra no relatório de erros. Linhas inválidas nunca geram registro.
 */

export const IMPORT_KINDS = ["components", "interventions"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];
export const MAX_IMPORT_ROWS = 2000;

type ColDef = { key: string; label: string; required?: boolean; help: string; example: string };
export const IMPORT_COLUMNS: Record<ImportKind, ColDef[]> = {
  components: [
    { key: "tipo", label: "tipo", required: true, help: "Código do tipo de componente no catálogo técnico (ou o nome exato)", example: "QD" },
    { key: "nome", label: "nome", required: true, help: "Nome do componente", example: "Quadro de distribuição do térreo" },
    { key: "local", label: "local", help: "Código do local (pavimento ou ambiente); se o código se repete entre blocos, use BLOCO/CÓDIGO", example: "B01/T" },
    { key: "plaqueta", label: "plaqueta", help: "Plaqueta/TAG, única no empreendimento", example: "QD-01" },
    { key: "fabricante", label: "fabricante", help: "Fabricante", example: "ACME" },
    { key: "modelo", label: "modelo", help: "Modelo", example: "QDX-24" },
    { key: "numero_serie", label: "numero_serie", help: "Número de série", example: "123456" },
    { key: "data_instalacao", label: "data_instalacao", help: "Data de instalação (AAAA-MM-DD ou DD/MM/AAAA)", example: "15/03/2019" },
    { key: "descricao", label: "descricao", help: "Descrição", example: "" },
    { key: "observacoes", label: "observacoes", help: "Observações", example: "" },
  ],
  interventions: [
    { key: "tipo", label: "tipo", required: true, help: "Tipo de intervenção (código ou nome: Manutenção, Reforma, Demolição, Ampliação…)", example: "Reforma" },
    { key: "nome", label: "nome", required: true, help: "Nome da intervenção", example: "Troca da impermeabilização da cobertura" },
    { key: "situacao", label: "situacao", help: "Planejada, Em andamento, Concluída ou Cancelada (padrão: Planejada)", example: "Concluída" },
    { key: "inicio", label: "inicio", help: "Data de início", example: "2018-02-01" },
    { key: "termino", label: "termino", help: "Data de término", example: "2018-03-20" },
    { key: "local", label: "local", help: "Código do local; se o código se repete entre blocos, use BLOCO/CÓDIGO", example: "" },
    { key: "componentes", label: "componentes", help: "Códigos dos componentes atingidos, separados por ponto e vírgula", example: "CMP-000001; CMP-000002" },
    { key: "descricao", label: "descricao", help: "Descrição", example: "" },
    { key: "observacoes", label: "observacoes", help: "Observações", example: "" },
  ],
};
const kindLabels: Record<ImportKind, string> = { components: "componentes", interventions: "intervenções" };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[\s.-]+/g, "_");
const PROGRESS: Record<string, string> = { planejada: "PLANNED", planned: "PLANNED", em_andamento: "IN_PROGRESS", in_progress: "IN_PROGRESS", andamento: "IN_PROGRESS", concluida: "DONE", done: "DONE", cancelada: "CANCELLED", cancelled: "CANCELLED" };

export function parseKind(raw: string): ImportKind {
  if (!(IMPORT_KINDS as readonly string[]).includes(raw)) throw notFound("Tipo de importação");
  return raw as ImportKind;
}

// ── Leitura do arquivo ──

/** CSV com separador ; ou , (detectado pelo cabeçalho), aspas duplas e BOM. */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function decode(data: Buffer) {
  const utf8 = data.toString("utf8");
  // Arquivo salvo em Latin-1 (Excel antigo): bytes inválidos viram U+FFFD em UTF-8.
  return utf8.includes("�") ? data.toString("latin1") : utf8;
}

async function readTable(fileName: string, data: Buffer): Promise<string[][]> {
  const ext = fileName.toLowerCase().match(/\.[a-z]+$/)?.[0];
  if (data.length === 0) throw invalid("O arquivo está vazio.");
  if (data.length > 15 * 1024 * 1024) throw new AppError(413, "TOO_LARGE", "O arquivo excede o limite de 15 MB.");
  if (ext === ".csv" || ext === ".txt") return parseCsv(decode(data));
  if (ext === ".xlsx") {
    if (data[0] !== 0x50 || data[1] !== 0x4b) throw invalid("O conteúdo do arquivo não é uma planilha XLSX.");
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(data as unknown as ArrayBuffer); } catch { throw invalid("Não foi possível ler a planilha XLSX."); }
    const ws = wb.worksheets[0];
    if (!ws) throw invalid("A planilha não tem abas.");
    const out: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (r, n) => {
      const vals: string[] = [];
      for (let i = 1; i <= ws.columnCount; i++) {
        const v = r.getCell(i).value as unknown;
        if (v instanceof Date) vals.push(v.toISOString().slice(0, 10));
        else if (v && typeof v === "object" && "text" in (v as object)) vals.push(String((v as { text: unknown }).text));
        else if (v && typeof v === "object" && "result" in (v as object)) vals.push(String((v as { result: unknown }).result ?? ""));
        else vals.push(v == null ? "" : String(v));
      }
      out[n - 1] = vals;
    });
    return Array.from(out, (r) => r ?? []);
  }
  throw invalid("Envie um arquivo .csv ou .xlsx.");
}

function toIsoDate(v: string): string | null | "invalid" {
  const s = v.trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) { const b = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (b) m = [s, b[3], b[2].padStart(2, "0"), b[1].padStart(2, "0")] as unknown as RegExpExecArray; }
  if (!m) return "invalid";
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? "invalid" : iso;
}

// ── Referências do empreendimento ──

async function references(ctx: Ctx, projectId: string, kind: ImportKind) {
  const locations = await db.location.findMany({ where: { projectId, status: "ACTIVE" }, select: { id: true, code: true, building: { select: { code: true } } } });
  // O código do local pode se repetir entre blocos (ex.: "T" em cada bloco): aceita "BLOCO/CÓDIGO".
  const byCode = new Map<string, string[]>();
  const add = (k: string, id: string) => byCode.set(k.toLowerCase(), [...(byCode.get(k.toLowerCase()) ?? []), id]);
  for (const l of locations) { add(l.code, l.id); if (l.building) add(`${l.building.code}/${l.code}`, l.id); }
  const loc = { get: (v: string): string | "ambiguous" | undefined => { const ids = byCode.get(v.trim().toLowerCase()); return !ids ? undefined : ids.length > 1 ? "ambiguous" : ids[0]; } };
  if (kind === "components") {
    const types = await db.catalogItem.findMany({ where: { organizationId: ctx.organizationId, kind: "TYPE" }, select: { id: true, code: true, name: true, status: true } });
    const existingTags = new Set((await db.component.findMany({ where: { projectId, tag: { not: null } }, select: { tag: true } })).map((c) => c.tag!.toLowerCase()));
    return { loc, types, existingTags, options: [] as { id: string; code: string; name: string }[], comps: new Map<string, string>() };
  }
  await ensureDefaults(db, ctx.organizationId, "INTERVENTION_TYPE");
  const options = await db.optionItem.findMany({ where: { organizationId: ctx.organizationId, list: "INTERVENTION_TYPE", status: "ACTIVE" }, select: { id: true, code: true, name: true } });
  const comps = new Map((await db.component.findMany({ where: { projectId, status: "ACTIVE" }, select: { id: true, publicCode: true } })).map((c) => [c.publicCode.toLowerCase(), c.id]));
  return { loc, types: [], existingTags: new Set<string>(), options, comps };
}

function locationOf(l: Line, refs: Awaited<ReturnType<typeof references>>) {
  const v = l.values.local;
  if (!v) return null;
  const id = refs.loc.get(v);
  if (id === "ambiguous") { l.errors.push(`local: "${v}" existe em mais de um bloco; use BLOCO/CÓDIGO (ex.: B01/${v}).`); return null; }
  if (!id) { l.errors.push(`local: "${v}" não existe neste empreendimento (ou está inativo).`); return null; }
  return id;
}

type Line = { line: number; values: Record<string, string>; errors: string[]; input?: Record<string, unknown> };

function toLines(table: string[][], kind: ImportKind) {
  const cols = IMPORT_COLUMNS[kind];
  const fileErrors: string[] = [];
  const headerIdx = table.findIndex((r) => r.some((c) => c.trim()));
  if (headerIdx < 0) return { fileErrors: ["O arquivo não tem cabeçalho nem linhas."], lines: [] as Line[] };
  const header = table[headerIdx].map((h) => norm(h));
  const known = new Set(cols.map((c) => c.key));
  const unknown = header.filter((h) => h && !known.has(h));
  if (unknown.length) fileErrors.push(`Colunas desconhecidas: ${unknown.join(", ")}. Use o modelo de importação.`);
  const missing = cols.filter((c) => c.required && !header.includes(c.key)).map((c) => c.key);
  if (missing.length) fileErrors.push(`Colunas obrigatórias ausentes: ${missing.join(", ")}.`);
  const dup = header.filter((h, i) => h && header.indexOf(h) !== i);
  if (dup.length) fileErrors.push(`Colunas repetidas: ${[...new Set(dup)].join(", ")}.`);
  const lines: Line[] = [];
  for (let i = headerIdx + 1; i < table.length; i++) {
    const r = table[i];
    if (!r || !r.some((c) => String(c ?? "").trim())) continue;
    const values: Record<string, string> = {};
    header.forEach((h, j) => { if (known.has(h)) values[h] = String(r[j] ?? "").trim(); });
    lines.push({ line: i + 1, values, errors: [] });
  }
  if (!lines.length && !fileErrors.length) fileErrors.push("O arquivo não tem linhas de dados.");
  if (lines.length > MAX_IMPORT_ROWS) fileErrors.push(`O arquivo tem ${lines.length} linhas; o limite é ${MAX_IMPORT_ROWS} por importação.`);
  return { fileErrors, lines };
}

const zodErrors = (issues: { path: (string | number | symbol)[]; message: string }[], map: Record<string, string>) =>
  issues.map((i) => `${map[String(i.path[0])] ?? String(i.path[0] ?? "")}: ${i.message}`.replace(/^: /, ""));

function checkComponent(l: Line, refs: Awaited<ReturnType<typeof references>>, seenTags: Set<string>) {
  const v = l.values;
  const t = v.tipo ? refs.types.filter((x) => x.code.toLowerCase() === v.tipo.toLowerCase() || x.name.toLowerCase() === v.tipo.toLowerCase()) : [];
  if (!v.tipo) l.errors.push("tipo: informe o tipo de componente.");
  else if (!t.length) l.errors.push(`tipo: "${v.tipo}" não existe no catálogo técnico.`);
  else if (t.length > 1) l.errors.push(`tipo: "${v.tipo}" corresponde a mais de um tipo; use o código.`);
  else if (t[0].status !== "ACTIVE") l.errors.push(`tipo: "${v.tipo}" está inativo no catálogo.`);
  const locationId = locationOf(l, refs);
  const installedOn = toIsoDate(v.data_instalacao ?? "");
  if (installedOn === "invalid") l.errors.push("data_instalacao: data inválida (use AAAA-MM-DD ou DD/MM/AAAA).");
  const tag = v.plaqueta?.toLowerCase();
  if (tag && refs.existingTags.has(tag)) l.errors.push(`plaqueta: "${v.plaqueta}" já existe no empreendimento.`);
  else if (tag && seenTags.has(tag)) l.errors.push(`plaqueta: "${v.plaqueta}" repetida no arquivo.`);
  if (tag) seenTags.add(tag);
  const input = {
    typeId: t.length === 1 ? t[0].id : "00000000-0000-0000-0000-000000000000", locationId: locationId ?? null, name: v.nome ?? "", tag: v.plaqueta || null, manufacturer: v.fabricante || null,
    model: v.modelo || null, serialNumber: v.numero_serie || null, installedOn: installedOn === "invalid" ? null : installedOn, description: v.descricao || null, notes: v.observacoes || null,
  };
  const parsed = componentSchema.safeParse(input);
  if (!parsed.success) l.errors.push(...zodErrors(parsed.error.issues.filter((i) => i.path[0] !== "typeId"), { name: "nome", tag: "plaqueta", manufacturer: "fabricante", model: "modelo", serialNumber: "numero_serie", description: "descricao", notes: "observacoes" }));
  l.input = input;
}

function checkIntervention(l: Line, refs: Awaited<ReturnType<typeof references>>) {
  const v = l.values;
  const t = v.tipo ? refs.options.filter((x) => x.code.toLowerCase() === v.tipo.toLowerCase() || norm(x.name) === norm(v.tipo)) : [];
  if (!v.tipo) l.errors.push("tipo: informe o tipo de intervenção.");
  else if (t.length !== 1) l.errors.push(`tipo: "${v.tipo}" não é um tipo de intervenção ativo.`);
  const progress = v.situacao ? PROGRESS[norm(v.situacao)] : "PLANNED";
  if (!progress) l.errors.push(`situacao: "${v.situacao}" inválida (use Planejada, Em andamento, Concluída ou Cancelada).`);
  const startDate = toIsoDate(v.inicio ?? ""); const endDate = toIsoDate(v.termino ?? "");
  if (startDate === "invalid") l.errors.push("inicio: data inválida.");
  if (endDate === "invalid") l.errors.push("termino: data inválida.");
  const locationId = locationOf(l, refs);
  const codes = (v.componentes ?? "").split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  const componentIds: string[] = [];
  for (const c of codes) { const id = refs.comps.get(c.toLowerCase()); if (id) componentIds.push(id); else l.errors.push(`componentes: "${c}" não existe neste empreendimento (ou está inativo).`); }
  const input = {
    typeId: t.length === 1 ? t[0].id : "00000000-0000-0000-0000-000000000000", name: v.nome ?? "", description: v.descricao || null, notes: v.observacoes || null,
    startDate: startDate === "invalid" ? null : startDate, endDate: endDate === "invalid" ? null : endDate, progress: progress ?? "PLANNED", locationId: locationId ?? null, componentIds: [...new Set(componentIds)], areas: [],
  };
  const parsed = interventionSchema.safeParse(input);
  if (!parsed.success) l.errors.push(...zodErrors(parsed.error.issues.filter((i) => i.path[0] !== "typeId"), { name: "nome", description: "descricao", notes: "observacoes", startDate: "inicio", endDate: "termino" }));
  l.input = input;
}

export async function importFile(ctx: Ctx, projectId: string, kindRaw: string, mode: string, file: { name: string; data: Buffer } | null) {
  requireWrite(ctx);
  const kind = parseKind(kindRaw);
  if (mode !== "check" && mode !== "apply") throw invalid("Modo inválido: use check ou apply.");
  ensureUuid(projectId, "Empreendimento");
  const p = await db.project.findFirst({ where: { id: projectId, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Empreendimento");
  assertProjectAccess(ctx, p.id);
  if (p.status !== "ACTIVE") throw new AppError(409, "INACTIVE", "Empreendimento inativo não recebe importação.");
  if (!file) throw invalid("Envie o arquivo.", { file: "Escolha um arquivo .csv ou .xlsx." });
  const { fileErrors, lines } = toLines(await readTable(file.name, file.data), kind);
  const base = { kind, mode, fileName: file.name, total: lines.length };
  if (fileErrors.length) return { ...base, fileErrors, valid: 0, invalid: lines.length, created: 0, failed: 0, lines: [] };

  const refs = await references(ctx, p.id, kind);
  const seenTags = new Set<string>();
  for (const l of lines) (kind === "components" ? checkComponent(l, refs, seenTags) : checkIntervention(l, refs));
  type LineStatus = "valid" | "invalid" | "created" | "failed";
  const report = lines.map((l) => ({ line: l.line, name: l.values.nome ?? "", status: (l.errors.length ? "invalid" : "valid") as LineStatus, errors: l.errors, code: null as string | null }));
  if (mode === "check") return { ...base, fileErrors: [], valid: report.filter((r) => r.status === "valid").length, invalid: report.filter((r) => r.status === "invalid").length, created: 0, failed: 0, lines: report };

  // apply: cada linha válida é gravada sozinha; a que falhar não deixa nada gravado.
  let created = 0; let failed = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const r = report[i];
    if (r.status === "invalid") continue;
    try {
      if (kind === "components") { const c = await createComponent(ctx, p.id, l.input); r.code = c.publicCode; }
      else { const c = await createIntervention(ctx, p.id, l.input); r.code = c.name; }
      r.status = "created"; created++;
    } catch (e) {
      const err = toAppError(e);
      const f = (err.details as { fields?: Record<string, string> } | undefined)?.fields;
      r.status = "failed"; failed++;
      r.errors = f ? Object.entries(f).map(([k, m]) => `${k}: ${m}`) : [err.message];
    }
  }
  const invalidCount = report.filter((r) => r.status === "invalid").length;
  await db.$transaction((tx) => audit(tx, ctx, "project", p.id, "IMPORT", { kind, fileName: file.name, total: lines.length, created, invalid: invalidCount, failed }));
  return { ...base, fileErrors: [], valid: lines.length - invalidCount, invalid: invalidCount, created, failed, lines: report };
}

/** Modelo de importação (CSV com ; ou XLSX) com o cabeçalho e uma linha de exemplo. */
export async function importTemplate(kindRaw: string, format: string) {
  const kind = parseKind(kindRaw);
  const cols = IMPORT_COLUMNS[kind];
  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(kindLabels[kind]);
    ws.addRow(cols.map((c) => c.label)).font = { bold: true };
    ws.addRow(cols.map((c) => c.example));
    ws.columns.forEach((c) => { c.width = 22; });
    const help = wb.addWorksheet("Instruções");
    help.columns = [{ width: 20 }, { width: 14 }, { width: 80 }];
    help.addRow(["Coluna", "Obrigatória", "Conteúdo"]).font = { bold: true };
    for (const c of cols) help.addRow([c.label, c.required ? "Sim" : "Não", c.help]);
    return { data: Buffer.from(await wb.xlsx.writeBuffer()), name: `modelo-${kind}.xlsx`, mime: XLSX_MIME };
  }
  const q = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const csv = "﻿" + [cols.map((c) => c.label), cols.map((c) => c.example)].map((r) => r.map(q).join(";")).join("\r\n") + "\r\n";
  return { data: Buffer.from(csv, "utf8"), name: `modelo-${kind}.csv`, mime: "text/csv; charset=utf-8" };
}
