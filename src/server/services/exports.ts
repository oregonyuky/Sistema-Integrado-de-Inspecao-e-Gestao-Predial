import crypto from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { z } from "zod";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { AppError, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { optText, uuid } from "../validation";
import { day, ts } from "../serializers";
import { readFile, removeFile, saveFile } from "../storage";
import { assertProjectAccess, requirePermission } from "../access";
import { allows } from "@/lib/permissions";
import { ensureUuid } from "./common";
import { userNames } from "./campaigns";
import { loadGeometry } from "./field-geometry";
import { dashboard } from "./dashboard";
import { portalActions, portalOccurrences } from "./portal";
import { renderBlocksDocx, renderBlocksPdf } from "../report/render";
import type { Block } from "../report/blocks";
import { causeStatusLabels, diagnosisStatusLabels, riskLevelLabels } from "@/lib/occurrence";

/**
 * MOD-15 — RF-160 a RF-164 e RF-168: exportações e relatórios emitidos.
 * Tudo respeita o que o usuário pode ver: empreendimentos liberados (escopo) e módulos permitidos pelo perfil.
 * Cada planilha/seção só entra se o perfil puder consultar o módulo de origem.
 */

const PRIO = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3" } as const;
const ACT_ST = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;
const COMP_ST = { ACTIVE: "Ativo", INACTIVE: "Inativo" } as const;
const today = () => new Date().toISOString().slice(0, 10);
const pc = (n: number) => `${String(n).replace(".", ",")}%`;
const br = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const stamp = () => new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");
const can = (ctx: Ctx, m: Parameters<typeof allows>[1]) => allows(ctx.permissions, m, "VIEW");
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

async function projectFor(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  const p = await db.project.findFirst({ where: { id: projectId, organizationId: ctx.organizationId }, include: { client: { select: { name: true } } } });
  if (!p) throw notFound("Empreendimento");
  assertProjectAccess(ctx, p.id);
  return { ...p, address: [p.addressLine, p.addressNumber, p.district, `${p.city}/${p.state}`].filter(Boolean).join(", ") };
}

const filterSchema = z.object({ campaignId: uuid.optional().catch(undefined) });
async function campaignFor(projectId: string, campaignId?: string) {
  if (!campaignId) return null;
  const c = await db.inspectionCampaign.findFirst({ where: { id: campaignId, projectId }, select: { id: true, code: true, title: true, plannedStart: true, plannedEnd: true, finishedAt: true } });
  if (!c) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
  return c;
}

// ═════════════ Dados de origem ═════════════

/** Ocorrências ativas do empreendimento (visão interna, com o estado da análise). */
export async function occurrenceRows(ctx: Ctx, projectId: string, campaignId?: string) {
  const rows = await db.fieldOccurrence.findMany({
    where: { organizationId: ctx.organizationId, status: "ACTIVE", record: { campaign: { projectId, ...(campaignId ? { id: campaignId } : {}) } } },
    include: {
      record: { select: { campaign: { select: { id: true, code: true, title: true } }, component: { select: { publicCode: true, name: true, typeId: true, locationId: true } } } },
      irregularityType: { select: { name: true } }, manifestation: { select: { name: true } },
      photos: { where: { status: "ACTIVE" }, select: { id: true, caption: true, mimeType: true, storageKey: true, fileName: true, sha256: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      recommendations: { where: { status: "ACTIVE" }, select: { publicCode: true, title: true, description: true, suggestedDeadline: true }, orderBy: { seq: "asc" } },
      diagnoses: { where: { diagnosisStatus: { not: "SUPERSEDED" } }, select: { diagnosisStatus: true, conclusion: true, revision: true }, orderBy: { revision: "desc" } },
      actions: { where: { status: "ACTIVE", plan: { status: "ACTIVE" } }, select: { publicCode: true, title: true, dueDate: true, executionStatus: true }, orderBy: { seq: "asc" } },
    },
    orderBy: { seq: "asc" },
  });
  const geo = await loadGeometry(ctx, projectId);
  return rows.map((o) => {
    const p = geo.pathOf(o.record.component.locationId, o.record.component.typeId);
    const approved = o.diagnoses.find((d) => d.diagnosisStatus === "APPROVED");
    const latest = approved ?? o.diagnoses[0];
    return {
      id: o.id, publicCode: o.publicCode, title: o.title, description: o.description ?? "",
      campaign: o.record.campaign,
      area: p.area?.name ?? "", floor: p.floor?.name ?? "", room: p.room?.name ?? "", detail: o.locationDetail ?? "",
      component: `${o.record.component.publicCode} ${o.record.component.name}`, system: p.system?.name ?? "",
      nature: o.irregularityType?.name ?? "", manifestation: o.manifestation?.name ?? o.manifestationText ?? "",
      cause: o.causeStatus ? `${causeStatusLabels[o.causeStatus]}${o.causeDescription ? `: ${o.causeDescription}` : ""}` : "",
      riskSafety: o.riskSafety ? riskLevelLabels[o.riskSafety] : "", riskHabitability: o.riskHabitability ? riskLevelLabels[o.riskHabitability] : "", riskFunctionality: o.riskFunctionality ? riskLevelLabels[o.riskFunctionality] : "",
      priority: o.currentPriority ? PRIO[o.currentPriority] : "", priorityLevel: o.currentPriority, priorityDeadline: day(o.priorityDeadline), immediateRisk: o.immediateRisk,
      diagnosisStatus: latest ? diagnosisStatusLabels[latest.diagnosisStatus] : "Sem diagnóstico", diagnosis: approved?.conclusion ?? "",
      recommendations: o.recommendations.map((r) => ({ ...r, suggestedDeadline: day(r.suggestedDeadline) })),
      actions: o.actions.map((a) => ({ publicCode: a.publicCode, title: a.title, dueDate: day(a.dueDate), status: a.executionStatus })),
      photos: o.photos,
      createdAt: ts(o.createdAt),
    };
  });
}

export async function actionRows(ctx: Ctx, projectId: string, campaignId?: string) {
  const rows = await db.actionItem.findMany({
    where: { organizationId: ctx.organizationId, status: "ACTIVE", plan: { projectId, status: "ACTIVE" }, ...(campaignId ? { occurrence: { record: { campaignId } } } : {}) },
    include: { plan: { select: { publicCode: true, title: true } }, occurrence: { select: { publicCode: true, title: true, currentPriority: true } }, responsible: { select: { name: true } } },
    orderBy: [{ dueDate: "asc" }, { seq: "asc" }],
  });
  const t = today();
  return rows.map((a) => {
    const due = day(a.dueDate)!;
    const overdue = a.executionStatus !== "DONE" && due < t;
    return {
      publicCode: a.publicCode, plan: a.plan.publicCode, title: a.title, occurrence: `${a.occurrence.publicCode} ${a.occurrence.title}`,
      priority: a.occurrence.currentPriority ? PRIO[a.occurrence.currentPriority] : "", responsible: a.responsible.name, dueDate: due,
      status: ACT_ST[a.executionStatus as keyof typeof ACT_ST] ?? a.executionStatus, overdue, daysLate: overdue ? Math.round((Date.parse(t) - a.dueDate.getTime()) / 864e5) : 0,
      completedAt: a.completedAt ? ts(a.completedAt) : null,
    };
  });
}

export async function componentRows(ctx: Ctx, projectId: string) {
  const rows = await db.component.findMany({ where: { organizationId: ctx.organizationId, projectId }, orderBy: { seq: "asc" } });
  const geo = await loadGeometry(ctx, projectId);
  const types = new Map((await db.catalogItem.findMany({ where: { organizationId: ctx.organizationId, id: { in: [...new Set(rows.map((r) => r.typeId))] } }, select: { id: true, code: true, name: true } })).map((t) => [t.id, t]));
  return rows.map((c) => {
    const p = geo.pathOf(c.locationId, c.typeId);
    const t = types.get(c.typeId);
    return {
      id: c.id, publicCode: c.publicCode, name: c.name, typeCode: t?.code ?? "", type: t?.name ?? "", system: p.system?.name ?? "",
      area: p.area?.name ?? "", floor: p.floor?.name ?? "", room: p.room?.name ?? "",
      tag: c.tag ?? "", manufacturer: c.manufacturer ?? "", model: c.model ?? "", serialNumber: c.serialNumber ?? "", installedOn: day(c.installedOn),
      status: COMP_ST[c.status as keyof typeof COMP_ST] ?? c.status,
    };
  });
}

/** Indicadores do MOD-12 como linhas (indicador, item, valor). */
async function indicatorRows(ctx: Ctx, projectId: string, campaignId?: string) {
  const d = await dashboard(ctx, { projectId, campaignId });
  const k = d.kpis;
  const out: [string, string, string | number][] = [];
  const add = (code: string, name: string, item: string, v: string | number) => out.push([`${code} ${name}`, item, v]);
  add("KPI-001", "Componentes cadastrados", "Ativos", k["KPI-001"].components);
  add("KPI-002", "Componentes inspecionados", "No escopo", k["KPI-002"].inScope);
  add("KPI-002", "Componentes inspecionados", "Inspecionados", k["KPI-002"].inspected);
  add("KPI-002", "Componentes inspecionados", "% do escopo", k["KPI-002"].inspectedPct);
  add("KPI-003", "Itens não vistoriados", "Pendentes", k["KPI-003"].PENDING);
  add("KPI-003", "Itens não vistoriados", "Sem acesso", k["KPI-003"].INACCESSIBLE);
  add("KPI-003", "Itens não vistoriados", "Não se aplica", k["KPI-003"].NOT_APPLICABLE);
  add("KPI-004", "Ocorrências", "Total", k["KPI-004"].total);
  for (const b of k["KPI-005"]) add("KPI-005", "Ocorrências por sistema", b.label, b.value);
  for (const b of k["KPI-006"]) add("KPI-006", "Ocorrências por bloco", b.label, b.value);
  for (const [p, v] of Object.entries(k["KPI-007"])) add("KPI-007", "Ocorrências por prioridade", p === "NONE" ? "Sem prioridade validada" : PRIO[p as keyof typeof PRIO], v);
  for (const b of k["KPI-008"]) add("KPI-008", "Ocorrências por natureza", b.label, b.value);
  add("KPI-009", "Diagnósticos pendentes", "Pendentes", k["KPI-009"].pending);
  add("KPI-009", "Diagnósticos pendentes", "Aprovados", k["KPI-009"].APPROVED);
  add("KPI-010", "Ações pendentes", "Pendentes", k["KPI-010"].pending);
  add("KPI-010", "Ações pendentes", "Bloqueadas", k["KPI-010"].blocked);
  add("KPI-011", "Ações atrasadas", "Atrasadas", k["KPI-011"].overdue);
  add("KPI-012", "Ações concluídas", "Concluídas", k["KPI-012"].done);
  add("KPI-012", "Ações concluídas", "% do total", k["KPI-012"].donePct);
  add("KPI-013", "Documentos", "Exigidos", k["KPI-013"].total);
  add("KPI-013", "Documentos", "Recebidos", k["KPI-013"].RECEIVED);
  add("KPI-013", "Documentos", "Obrigatórios faltando", k["KPI-013"].mandatoryMissing);
  for (const c of k["KPI-014"]) {
    add("KPI-014", "Comparação entre inspeções", `${c.current.code}: ocorrências`, c.current.occurrences);
    if (c.previous) add("KPI-014", "Comparação entre inspeções", `${c.previous.code}: ocorrências`, c.previous.occurrences);
    add("KPI-014", "Comparação entre inspeções", "Persistentes", c.persistent);
    add("KPI-014", "Comparação entre inspeções", "Novas", c.new);
  }
  for (const s of k["KPI-015"]) add("KPI-015", "Condição por sistema", `${s.label}: bom/regular/ruim/crítico`, `${s.GOOD}/${s.FAIR}/${s.POOR}/${s.CRITICAL}`);
  return { rows: out, scope: d.scope };
}

// ═════════════ RF-160: planilha Excel ═════════════

type Col = { header: string; key: string; width: number };
function sheet(wb: ExcelJS.Workbook, name: string, cols: Col[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols;
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECEA" } };
  for (const r of rows) ws.addRow(r);
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

export async function exportSpreadsheet(ctx: Ctx, projectId: string, raw: unknown) {
  const p = await projectFor(ctx, projectId);
  const q = filterSchema.parse(raw ?? {});
  const camp = await campaignFor(p.id, q.campaignId);
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIIGP"; wb.created = new Date();
  const included: string[] = [];
  const about = wb.addWorksheet("Sobre");
  if (can(ctx, "ANALISE")) {
    const occ = await occurrenceRows(ctx, p.id, camp?.id);
    sheet(wb, "Ocorrências", [
      { header: "Código", key: "code", width: 12 }, { header: "Campanha", key: "campaign", width: 11 }, { header: "Ocorrência", key: "title", width: 36 }, { header: "Descrição", key: "description", width: 40 },
      { header: "Bloco/área", key: "area", width: 16 }, { header: "Pavimento", key: "floor", width: 14 }, { header: "Ambiente", key: "room", width: 16 }, { header: "Detalhe do local", key: "detail", width: 20 },
      { header: "Componente", key: "component", width: 28 }, { header: "Sistema", key: "system", width: 20 }, { header: "Natureza", key: "nature", width: 22 }, { header: "Manifestação", key: "manifestation", width: 22 },
      { header: "Causa provável", key: "cause", width: 30 }, { header: "Risco segurança", key: "rs", width: 12 }, { header: "Risco habitabilidade", key: "rh", width: 12 }, { header: "Risco funcionalidade", key: "rf", width: 12 },
      { header: "Prioridade validada", key: "priority", width: 14 }, { header: "Tratar até", key: "deadline", width: 11 }, { header: "Risco imediato", key: "immediate", width: 9 },
      { header: "Diagnóstico", key: "diagStatus", width: 16 }, { header: "Conclusão do diagnóstico", key: "diagnosis", width: 40 }, { header: "Ações", key: "actions", width: 24 }, { header: "Fotos", key: "photos", width: 7 },
    ], occ.map((o) => ({
      code: o.publicCode, campaign: o.campaign.code, title: o.title, description: o.description, area: o.area, floor: o.floor, room: o.room, detail: o.detail, component: o.component, system: o.system,
      nature: o.nature, manifestation: o.manifestation, cause: o.cause, rs: o.riskSafety, rh: o.riskHabitability, rf: o.riskFunctionality, priority: o.priority,
      deadline: o.priorityDeadline ? new Date(`${o.priorityDeadline}T00:00:00Z`) : null, immediate: o.immediateRisk ? "Sim" : "Não",
      diagStatus: o.diagnosisStatus, diagnosis: o.diagnosis, actions: o.actions.map((a) => a.publicCode).join(", "), photos: o.photos.length,
    })));
    included.push(`Ocorrências (${occ.length})`);
  }
  if (can(ctx, "ACOES")) {
    const acts = await actionRows(ctx, p.id, camp?.id);
    sheet(wb, "Ações", [
      { header: "Código", key: "publicCode", width: 12 }, { header: "Plano", key: "plan", width: 11 }, { header: "Ação", key: "title", width: 36 }, { header: "Ocorrência", key: "occurrence", width: 32 },
      { header: "Prioridade", key: "priority", width: 13 }, { header: "Responsável", key: "responsible", width: 22 }, { header: "Prazo", key: "due", width: 11 }, { header: "Situação", key: "status", width: 14 }, { header: "Dias de atraso", key: "daysLate", width: 9 },
    ], acts.map((a) => ({ ...a, due: new Date(`${a.dueDate}T00:00:00Z`) })));
    included.push(`Ações (${acts.length})`);
  }
  if (can(ctx, "CADASTROS")) {
    const comps = await componentRows(ctx, p.id);
    sheet(wb, "Componentes", [
      { header: "Código", key: "publicCode", width: 12 }, { header: "Nome", key: "name", width: 30 }, { header: "Tipo (código)", key: "typeCode", width: 12 }, { header: "Tipo", key: "type", width: 22 }, { header: "Sistema", key: "system", width: 20 },
      { header: "Bloco/área", key: "area", width: 16 }, { header: "Pavimento", key: "floor", width: 14 }, { header: "Ambiente", key: "room", width: 16 }, { header: "Plaqueta", key: "tag", width: 12 },
      { header: "Fabricante", key: "manufacturer", width: 16 }, { header: "Modelo", key: "model", width: 14 }, { header: "Nº de série", key: "serialNumber", width: 14 }, { header: "Instalação", key: "installedOn", width: 11 }, { header: "Situação", key: "status", width: 9 },
    ], comps);
    const ind = await indicatorRows(ctx, p.id, camp?.id);
    sheet(wb, "Indicadores", [{ header: "Indicador", key: "k", width: 40 }, { header: "Item", key: "i", width: 36 }, { header: "Valor", key: "v", width: 14 }], ind.rows.map(([k, i, v]) => ({ k, i, v })));
    included.push(`Componentes (${comps.length})`, "Indicadores");
  }
  if (!included.length) throw new AppError(403, "FORBIDDEN", "Seu perfil não permite consultar ocorrências, ações nem cadastros.");
  for (const n of ["Ocorrências", "Ações", "Componentes"]) {
    const ws = wb.getWorksheet(n);
    if (!ws) continue;
    for (const key of ["deadline", "due"]) { try { ws.getColumn(key).numFmt = "dd/mm/yyyy"; } catch { /* coluna inexistente */ } }
  }
  about.columns = [{ width: 26 }, { width: 70 }];
  [["Empreendimento", `${p.code} — ${p.name}`], ["Cliente", p.client.name], ["Campanha", camp ? `${camp.code} — ${camp.title}` : "Todas (indicadores: campanha mais recente)"], ["Gerado em", stamp()],
    ["Planilhas", included.join(", ")], ["Observação", "Contém apenas os dados que o seu perfil pode consultar."]].forEach((r) => about.addRow(r));
  about.getColumn(1).font = { bold: true };
  const data = Buffer.from(await wb.xlsx.writeBuffer());
  await db.$transaction((tx) => audit(tx, ctx, "project", p.id, "EXPORT", { format: "xlsx", campaignId: camp?.id ?? null, sheets: included }));
  return { data, name: `siigp-${p.code}${camp ? `-${camp.code}` : ""}.xlsx`, mime: XLSX_MIME };
}

/** RF-160 no portal: só o que foi publicado (ocorrências e ações). */
export async function portalSpreadsheet(ctx: Ctx, projectId: string) {
  const [occ, acts] = await Promise.all([portalOccurrences(ctx, projectId, {}), portalActions(ctx, projectId)]);
  const p = await projectFor(ctx, projectId);
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIIGP";
  sheet(wb, "Ocorrências", [
    { header: "Código", key: "code", width: 12 }, { header: "Inspeção", key: "camp", width: 11 }, { header: "Ocorrência", key: "title", width: 36 }, { header: "Local", key: "loc", width: 30 }, { header: "Sistema", key: "system", width: 20 },
    { header: "Prioridade", key: "prio", width: 13 }, { header: "Tratar até", key: "deadline", width: 11 }, { header: "Risco imediato", key: "imm", width: 9 }, { header: "Diagnóstico", key: "diag", width: 40 },
  ], occ.map((o) => ({ code: o.publicCode, camp: o.campaign.code, title: o.title, loc: [o.location.area, o.location.floor, o.location.room].filter(Boolean).join(" › "), system: o.system ?? "",
    prio: o.priority?.label ?? "", deadline: br(o.priority?.deadline), imm: o.immediateRisk ? "Sim" : "Não", diag: o.diagnosis ?? "" })));
  sheet(wb, "Plano de ação", [
    { header: "Código", key: "publicCode", width: 12 }, { header: "Ação", key: "title", width: 36 }, { header: "Responsável", key: "responsible", width: 22 }, { header: "Prazo", key: "due", width: 11 },
    { header: "Situação", key: "st", width: 14 }, { header: "Dias de atraso", key: "daysLate", width: 9 },
  ], acts.map((a) => ({ ...a, due: br(a.dueDate), st: ACT_ST[a.status as keyof typeof ACT_ST] ?? a.status })));
  return { data: Buffer.from(await wb.xlsx.writeBuffer()), name: `portal-${p.code}.xlsx`, mime: XLSX_MIME };
}

// ═════════════ RF-163: fotos organizadas por ocorrência ═════════════

const folderName = (s: string) => s.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 80);
const extOf = (mime: string, name: string) => ({ "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" } as Record<string, string>)[mime] ?? (name.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? "");

export async function exportPhotos(ctx: Ctx, projectId: string, raw: unknown) {
  requirePermission(ctx, "ANALISE", "VIEW");
  const p = await projectFor(ctx, projectId);
  const q = filterSchema.parse(raw ?? {});
  const camp = await campaignFor(p.id, q.campaignId);
  const occ = await occurrenceRows(ctx, p.id, camp?.id);
  const zip = new JSZip();
  const index: string[][] = [["ocorrencia", "titulo", "campanha", "arquivo", "legenda", "sha256"]];
  let count = 0;
  for (const o of occ) {
    if (!o.photos.length) continue;
    const dir = folderName(`${o.publicCode} - ${o.title}`);
    let n = 0;
    for (const f of o.photos) {
      n++;
      const file = `${String(n).padStart(2, "0")}${f.caption ? ` - ${folderName(f.caption).slice(0, 40)}` : ""}${extOf(f.mimeType, f.fileName)}`;
      zip.file(`${dir}/${file}`, await readFile(f.storageKey), { date: f.createdAt });
      index.push([o.publicCode, o.title, o.campaign.code, `${dir}/${file}`, f.caption ?? "", f.sha256]);
      count++;
    }
  }
  const csv = index.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  zip.file("indice.csv", "﻿" + csv);
  const data = await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  await db.$transaction((tx) => audit(tx, ctx, "project", p.id, "EXPORT", { format: "photos-zip", campaignId: camp?.id ?? null, photos: count }));
  return { data, name: `fotos-${p.code}${camp ? `-${camp.code}` : ""}.zip`, mime: "application/zip", count };
}

// ═════════════ RF-164: dados estruturados (JSON) ═════════════

export async function exportData(ctx: Ctx, projectId: string) {
  const p = await projectFor(ctx, projectId);
  const out: Record<string, unknown> = {
    format: "siigp.project-export/1", generatedAt: new Date().toISOString(),
    project: { id: p.id, code: p.code, name: p.name, client: p.client.name, address: p.address },
  };
  const sections: string[] = [];
  if (can(ctx, "CADASTROS")) {
    const [buildings, locations] = await Promise.all([
      db.building.findMany({ where: { projectId: p.id }, select: { id: true, code: true, name: true, status: true }, orderBy: { code: "asc" } }),
      db.location.findMany({ where: { projectId: p.id }, select: { id: true, code: true, name: true, locationType: true, buildingId: true, parentLocationId: true, status: true }, orderBy: { code: "asc" } }),
    ]);
    out.buildings = buildings; out.locations = locations; out.components = await componentRows(ctx, p.id);
    sections.push("buildings", "locations", "components");
  }
  if (can(ctx, "CAMPO") || can(ctx, "ANALISE")) {
    out.campaigns = (await db.inspectionCampaign.findMany({ where: { projectId: p.id }, select: { id: true, code: true, title: true, campaignStatus: true, plannedStart: true, plannedEnd: true, finishedAt: true }, orderBy: { code: "asc" } }))
      .map((c) => ({ ...c, plannedStart: day(c.plannedStart), plannedEnd: day(c.plannedEnd), finishedAt: c.finishedAt ? ts(c.finishedAt) : null }));
    sections.push("campaigns");
  }
  if (can(ctx, "ANALISE")) {
    out.occurrences = (await occurrenceRows(ctx, p.id)).map(({ photos, ...o }) => ({ ...o, photos: photos.map((f) => ({ id: f.id, caption: f.caption, mimeType: f.mimeType, sha256: f.sha256 })) }));
    sections.push("occurrences");
  }
  if (can(ctx, "ACOES")) { out.actions = await actionRows(ctx, p.id); sections.push("actions"); }
  if (can(ctx, "DOCUMENTOS")) {
    out.documents = (await db.document.findMany({ where: { projectId: p.id }, include: { documentType: { select: { name: true } }, versions: { select: { versionNumber: true, fileName: true, sha256: true, createdAt: true }, orderBy: { versionNumber: "asc" } } }, orderBy: { createdAt: "asc" } }))
      .map((d) => ({ id: d.id, title: d.title, type: d.documentType.name, status: d.status, versions: d.versions.map((v) => ({ ...v, createdAt: ts(v.createdAt) })) }));
    sections.push("documents");
  }
  if (can(ctx, "LAUDOS")) {
    out.reports = (await db.report.findMany({ where: { projectId: p.id }, include: { revisions: { select: { revision: true, state: true, issuedAt: true }, orderBy: { revision: "asc" } } }, orderBy: { seq: "asc" } }))
      .map((r) => ({ id: r.id, publicCode: r.publicCode, title: r.title, status: r.status, revisions: r.revisions.map((v) => ({ ...v, issuedAt: v.issuedAt ? ts(v.issuedAt) : null })) }));
    sections.push("reports");
  }
  if (!sections.length) throw new AppError(403, "FORBIDDEN", "Seu perfil não permite consultar os dados deste empreendimento.");
  out.sections = sections;
  await db.$transaction((tx) => audit(tx, ctx, "project", p.id, "EXPORT", { format: "json", sections }));
  return out;
}

// ═════════════ RF-161, RF-162 e RF-168: relatórios emitidos com versões preservadas ═════════════

export const generatedKindLabels = { TECHNICAL: "Relatório técnico de ocorrências", MANAGERIAL: "Relatório gerencial" } as const;
const generateSchema = z.object({ kind: z.enum(["TECHNICAL", "MANAGERIAL"], { message: "Escolha o tipo de relatório." }), campaignId: uuid.nullish().transform((v) => v ?? undefined), note: optText(500) });

async function technicalBlocks(ctx: Ctx, p: Awaited<ReturnType<typeof projectFor>>, camp: Awaited<ReturnType<typeof campaignFor>>, head: string[]): Promise<Block[]> {
  const occ = await occurrenceRows(ctx, p.id, camp?.id);
  const acts = await actionRows(ctx, p.id, camp?.id);
  const b: Block[] = [{ t: "cover", title: p.name, lines: head }];
  b.push({ t: "h1", text: "1. Resumo" }, { t: "kv", rows: [
    ["Ocorrências", String(occ.length)], ["Prioridade 1", String(occ.filter((o) => o.priorityLevel === "P1").length)], ["Prioridade 2", String(occ.filter((o) => o.priorityLevel === "P2").length)],
    ["Prioridade 3", String(occ.filter((o) => o.priorityLevel === "P3").length)], ["Sem prioridade validada", String(occ.filter((o) => !o.priorityLevel).length)],
    ["Risco imediato", String(occ.filter((o) => o.immediateRisk).length)], ["Com diagnóstico aprovado", String(occ.filter((o) => o.diagnosis).length)], ["Ações", String(acts.length)],
  ] });
  b.push({ t: "h1", text: "2. Ocorrências" });
  if (!occ.length) b.push({ t: "p", text: "Nenhuma ocorrência registrada.", italic: true });
  for (const o of occ) {
    b.push({ t: "h2", text: `${o.publicCode} — ${o.title}${o.immediateRisk ? " (RISCO IMEDIATO)" : ""}` });
    const kv: [string, string][] = [
      ["Campanha", `${o.campaign.code} — ${o.campaign.title}`], ["Local", [o.area, o.floor, o.room, o.detail].filter(Boolean).join(" › ") || "—"], ["Componente", o.component], ["Sistema", o.system || "—"],
      ["Natureza", o.nature || "Não classificada"], ["Manifestação", o.manifestation || "—"], ["Causa provável", o.cause || "—"],
      ["Riscos", `segurança: ${o.riskSafety || "—"} · habitabilidade: ${o.riskHabitability || "—"} · funcionalidade: ${o.riskFunctionality || "—"}`],
      ["Prioridade", o.priority ? `${o.priority}${o.priorityDeadline ? ` · tratar até ${br(o.priorityDeadline)}` : ""}` : "Sem prioridade validada"], ["Diagnóstico", o.diagnosisStatus],
    ];
    if (o.description) kv.splice(0, 0, ["Descrição", o.description]);
    if (o.diagnosis) kv.push(["Conclusão", o.diagnosis]);
    b.push({ t: "kv", rows: kv });
    if (o.recommendations.length) b.push({ t: "list", items: o.recommendations.map((r) => `${r.publicCode} ${r.title}: ${r.description}${r.suggestedDeadline ? ` (prazo sugerido ${br(r.suggestedDeadline)})` : ""}`) });
    if (o.actions.length) b.push({ t: "list", items: o.actions.map((a) => `${a.publicCode} ${a.title} — prazo ${br(a.dueDate)} — ${ACT_ST[a.status as keyof typeof ACT_ST] ?? a.status}`) });
    const photos = o.photos.filter((f) => f.mimeType === "image/png" || f.mimeType === "image/jpeg").slice(0, 4);
    if (photos.length) b.push({ t: "photos", items: photos.map((f) => ({ storageKey: f.storageKey, mimeType: f.mimeType, caption: `${o.publicCode} — ${f.caption ?? "foto"}` })) });
  }
  b.push({ t: "h1", text: "3. Plano de ação" });
  if (acts.length) b.push({ t: "table", head: ["Código", "Ação", "Responsável", "Prazo", "Situação"], widths: [12, 40, 20, 12, 16], rows: acts.map((a) => [a.publicCode, a.title, a.responsible, br(a.dueDate), `${a.status}${a.overdue ? ` — atrasada ${a.daysLate} dia(s)` : ""}`]) });
  else b.push({ t: "p", text: "Nenhuma ação registrada.", italic: true });
  return b;
}

async function managerialBlocks(ctx: Ctx, p: Awaited<ReturnType<typeof projectFor>>, camp: Awaited<ReturnType<typeof campaignFor>>, head: string[]): Promise<Block[]> {
  const d = await dashboard(ctx, { projectId: p.id, campaignId: camp?.id });
  const k = d.kpis;
  const acts = await actionRows(ctx, p.id, camp?.id);
  const b: Block[] = [{ t: "cover", title: p.name, lines: head }];
  b.push({ t: "h1", text: "1. Indicadores" }, { t: "kv", rows: [
    ["Inspeção considerada", d.scope.campaigns.map((c) => `${c.code} — ${c.title}`).join("; ") || "Nenhuma"],
    ["Componentes cadastrados", String(k["KPI-001"].components)], ["Componentes inspecionados", `${k["KPI-002"].inspected} de ${k["KPI-002"].inScope} (${pc(k["KPI-002"].inspectedPct)})`],
    ["Itens não vistoriados", `${k["KPI-003"].total} (pendentes ${k["KPI-003"].PENDING}, sem acesso ${k["KPI-003"].INACCESSIBLE})`], ["Ocorrências", String(k["KPI-004"].total)],
    ["Por prioridade", `P1 ${k["KPI-007"].P1} · P2 ${k["KPI-007"].P2} · P3 ${k["KPI-007"].P3} · sem prioridade ${k["KPI-007"].NONE}`],
    ["Diagnósticos pendentes", String(k["KPI-009"].pending)], ["Ações pendentes", `${k["KPI-010"].pending} (bloqueadas ${k["KPI-010"].blocked})`], ["Ações atrasadas", String(k["KPI-011"].overdue)],
    ["Ações concluídas", `${k["KPI-012"].done} de ${k["KPI-012"].total} (${pc(k["KPI-012"].donePct)})`], ["Documentos obrigatórios faltando", String(k["KPI-013"].mandatoryMissing)],
  ] });
  b.push({ t: "h2", text: "Ocorrências por sistema" });
  b.push(k["KPI-005"].length ? { t: "table", head: ["Sistema", "Ocorrências"], widths: [70, 30], rows: k["KPI-005"].map((x) => [x.label, String(x.value)]) } : { t: "p", text: "Sem ocorrências.", italic: true });
  b.push({ t: "h2", text: "Comparação com a inspeção anterior" });
  b.push(k["KPI-014"].length ? { t: "table", head: ["Inspeção", "Ocorrências", "Anterior", "Ocorrências", "Persistentes", "Novas"], widths: [18, 16, 18, 16, 16, 16],
    rows: k["KPI-014"].map((c) => [c.current.code, String(c.current.occurrences), c.previous?.code ?? "—", c.previous ? String(c.previous.occurrences) : "—", String(c.persistent), String(c.new)]) } : { t: "p", text: "Sem inspeção para comparar.", italic: true });
  b.push({ t: "h1", text: "2. Ações atrasadas" });
  const late = acts.filter((a) => a.overdue);
  b.push(late.length ? { t: "table", head: ["Código", "Ação", "Responsável", "Prazo", "Atraso"], widths: [12, 42, 20, 12, 14], rows: late.map((a) => [a.publicCode, a.title, a.responsible, br(a.dueDate), `${a.daysLate} dia(s)`]) } : { t: "p", text: "Nenhuma ação atrasada.", italic: true });
  b.push({ t: "h1", text: "3. Próximos prazos" });
  const next = acts.filter((a) => !a.overdue && a.status !== "Concluída").slice(0, 15);
  b.push(next.length ? { t: "table", head: ["Código", "Ação", "Responsável", "Prazo", "Situação"], widths: [12, 42, 20, 12, 14], rows: next.map((a) => [a.publicCode, a.title, a.responsible, br(a.dueDate), a.status]) } : { t: "p", text: "Nenhuma ação em aberto.", italic: true });
  return b;
}

export async function generateReport(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  requirePermission(ctx, "LAUDOS", "EDIT");
  const p = await projectFor(ctx, projectId);
  const input = generateSchema.parse(raw);
  if (input.kind === "TECHNICAL") { requirePermission(ctx, "ANALISE", "VIEW"); requirePermission(ctx, "ACOES", "VIEW"); }
  else requirePermission(ctx, "CADASTROS", "VIEW");
  const camp = await campaignFor(p.id, input.campaignId);
  const author = (await userNames([ctx.userId])).get(ctx.userId) ?? "";
  const label = generatedKindLabels[input.kind];
  const keys: string[] = [];
  try {
    const id = await db.$transaction(async (tx) => {
      // Mesmo bloqueio do trigger: o número impresso no documento é o que o banco vai gravar.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`generated_reports:${p.id}:${input.kind}`}))`;
      const max = await tx.generatedReport.aggregate({ where: { projectId: p.id, kind: input.kind }, _max: { version: true } });
      const version = (max._max.version ?? 0) + 1;
      const when = stamp();
      const head = [`Cliente: ${p.client.name}`, p.address, camp ? `Inspeção: ${camp.code} — ${camp.title}` : input.kind === "TECHNICAL" ? "Todas as inspeções do empreendimento" : "Inspeção mais recente do empreendimento", `Versão ${version} — emitida em ${when} por ${author}`, ...(input.note ? [`Motivo: ${input.note}`] : [])];
      const blocks = input.kind === "TECHNICAL" ? await technicalBlocks(ctx, p, camp, head) : await managerialBlocks(ctx, p, camp, head);
      const o = { title: `${label} — ${p.name} — v${version}`, author, subject: label, footer: `${p.code} — ${label.toLowerCase()} v${version} de ${when}`, draft: false, coverHeading: label.toUpperCase() };
      const [pdf, docx] = [await renderBlocksPdf(blocks, o), await renderBlocksDocx(blocks, o)];
      const pdfKey = await saveFile(ctx.organizationId, `generated-${p.id}`, pdf); keys.push(pdfKey);
      const docxKey = await saveFile(ctx.organizationId, `generated-${p.id}`, docx); keys.push(docxKey);
      const r = await tx.generatedReport.create({ data: {
        organizationId: ctx.organizationId, projectId: p.id, campaignId: camp?.id ?? null, kind: input.kind, title: `${label} — ${p.name}`, note: input.note,
        pdfKey, pdfSize: pdf.length, pdfSha256: sha(pdf), docxKey, docxSize: docx.length, docxSha256: sha(docx), createdById: ctx.userId,
      } });
      if (r.version !== version) throw new AppError(409, "CONFLICT", "Outra versão foi emitida ao mesmo tempo. Tente de novo.");
      await audit(tx, ctx, "generated_report", r.id, "CREATE", { projectId: p.id, kind: input.kind, version, campaignId: camp?.id ?? null, pdfSha256: r.pdfSha256, docxSha256: r.docxSha256 });
      return r.id;
    }, { timeout: 120_000, maxWait: 10_000 });
    return (await listGeneratedReports(ctx, p.id)).find((r) => r.id === id)!;
  } catch (e) {
    for (const k of keys) await removeFile(k).catch(() => {});
    throw e;
  }
}

export async function listGeneratedReports(ctx: Ctx, projectId: string) {
  requirePermission(ctx, "LAUDOS", "VIEW");
  const p = await projectFor(ctx, projectId);
  const rows = await db.generatedReport.findMany({ where: { projectId: p.id }, orderBy: [{ kind: "asc" }, { version: "desc" }] });
  const names = await userNames(rows.map((r) => r.createdById));
  const camps = await db.inspectionCampaign.findMany({ where: { id: { in: rows.map((r) => r.campaignId).filter((x): x is string => !!x) } }, select: { id: true, code: true } });
  return rows.map((r) => ({
    id: r.id, kind: r.kind, kindLabel: generatedKindLabels[r.kind], version: r.version, title: r.title, note: r.note,
    campaign: camps.find((c) => c.id === r.campaignId) ?? null, createdBy: names.get(r.createdById) ?? null, createdAt: ts(r.createdAt),
    pdf: { size: r.pdfSize, sha256: r.pdfSha256 }, docx: { size: r.docxSize, sha256: r.docxSha256 },
  }));
}

/** Download de uma versão emitida. O hash é conferido: arquivo alterado no armazenamento não é entregue. */
export async function generatedReportFile(ctx: Ctx, id: string, format: string) {
  requirePermission(ctx, "LAUDOS", "VIEW");
  ensureUuid(id, "Relatório");
  if (format !== "pdf" && format !== "docx") throw invalid("Formato inválido: use pdf ou docx.");
  const r = await db.generatedReport.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { project: { select: { code: true } } } });
  if (!r) throw notFound("Relatório");
  assertProjectAccess(ctx, r.projectId, "Relatório");
  const data = await readFile(format === "pdf" ? r.pdfKey : r.docxKey);
  if (sha(data) !== (format === "pdf" ? r.pdfSha256 : r.docxSha256)) throw new AppError(409, "INTEGRITY", "O arquivo desta versão não confere com o registrado (hash diferente). Restaure a cópia de segurança.");
  return { data, name: `${r.kind === "TECHNICAL" ? "relatorio-tecnico" : "relatorio-gerencial"}-${r.project.code}-v${r.version}.${format}`, mime: format === "pdf" ? "application/pdf" : DOCX_MIME };
}

/** RF-168: histórico de versões de documentos, laudos e relatórios emitidos do empreendimento. */
export async function versionHistory(ctx: Ctx, projectId: string) {
  const p = await projectFor(ctx, projectId);
  const out: { documents: unknown[] | null; reports: unknown[] | null; generated: unknown[] | null } = { documents: null, reports: null, generated: null };
  if (can(ctx, "DOCUMENTOS")) {
    const docs = await db.document.findMany({ where: { projectId: p.id }, include: { versions: { orderBy: { versionNumber: "desc" } } }, orderBy: { createdAt: "asc" } });
    const names = await userNames(docs.flatMap((d) => d.versions.map((v) => v.uploadedByUserId)));
    out.documents = docs.map((d) => ({ id: d.id, title: d.title, status: d.status, versions: d.versions.map((v) => ({ id: v.id, versionNumber: v.versionNumber, fileName: v.fileName, sizeBytes: v.sizeBytes, sha256: v.sha256, changeNote: v.changeNote, by: v.uploadedByUserId ? names.get(v.uploadedByUserId) ?? null : null, createdAt: ts(v.createdAt) })) }));
  }
  if (can(ctx, "LAUDOS")) {
    const reps = await db.report.findMany({ where: { projectId: p.id }, include: { revisions: { orderBy: { revision: "desc" }, select: { id: true, revision: true, state: true, issuedAt: true, revisionReason: true } } }, orderBy: { seq: "asc" } });
    out.reports = reps.map((r) => ({ id: r.id, publicCode: r.publicCode, title: r.title, revisions: r.revisions.map((v) => ({ ...v, issuedAt: v.issuedAt ? ts(v.issuedAt) : null })) }));
    out.generated = await listGeneratedReports(ctx, p.id);
  }
  return out;
}

