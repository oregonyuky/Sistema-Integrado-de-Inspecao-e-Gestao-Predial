import crypto from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import type { Ctx } from "../context";
import { canWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { optText, reqText, uuid } from "../validation";
import { day, ts } from "../serializers";
import { readFile, safeFileName, saveFile, validateUpload } from "../storage";
import { canAccessProject } from "../access";
import { ensureUuid } from "./common";
import { userNames } from "./campaigns";
import { loadGeometry } from "./field-geometry";
import { exportRevision } from "./reports";
import { exportMaintenancePlan, publishedPlan } from "./maintenance";
import { addDays, frequencyText, type FrequencyUnit } from "@/lib/maintenance";
import { notify, publishedIds, usersWith } from "./users";
import { renderBlocksDocx, renderBlocksPdf } from "../report/render";
import type { Block } from "../report/blocks";
import { causeStatusLabels, riskLevelLabels } from "@/lib/occurrence";

/**
 * MOD-13 — RF-137 a RF-150: portal do cliente. Tudo aqui mostra **apenas o que foi publicado** (MOD-14, RF-157):
 * ocorrências, fotos, ações e revisões de laudo com publicação aprovada e vigente. Prioridade só validada.
 * O cliente vê apenas os empreendimentos liberados para ele; a equipe interna pode ver o portal como o cliente o vê.
 */

const PRIO = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3" } as const;
const today = () => new Date().toISOString().slice(0, 10);
const isClient = (ctx: Ctx) => ctx.profile === "CLIENT";

async function portalProject(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  const p = await db.project.findFirst({ where: { id: projectId, organizationId: ctx.organizationId, status: "ACTIVE" }, include: { client: { select: { name: true } } } });
  // RF-137: o cliente só enxerga empreendimentos liberados (escopo do usuário).
  if (!p || !canAccessProject(ctx, p.id)) throw notFound("Empreendimento");
  return p;
}

export async function portalProjects(ctx: Ctx) {
  const rows = await db.project.findMany({
    where: { organizationId: ctx.organizationId, status: "ACTIVE", ...(ctx.projectScope ? { id: { in: ctx.projectScope } } : {}) },
    select: { id: true, code: true, name: true, city: true, state: true }, orderBy: { name: "asc" },
  });
  const pubs = await db.publication.groupBy({ by: ["projectId", "entityType"], where: { organizationId: ctx.organizationId, state: "PUBLISHED", projectId: { in: rows.map((r) => r.id) } }, _count: true });
  return rows.map((r) => ({ ...r, published: Object.fromEntries(pubs.filter((p) => p.projectId === r.id).map((p) => [p.entityType, p._count])) }));
}

// ═════════════ Ocorrências publicadas (RF-139 a RF-142, RF-146) ═════════════

async function publishedOccurrences(ctx: Ctx, projectId: string, campaignId?: string) {
  const ids = await publishedIds(ctx.organizationId, projectId, "OCCURRENCE");
  const photoIds = await publishedIds(ctx.organizationId, projectId, "PHOTO");
  const rows = await db.fieldOccurrence.findMany({
    where: { id: { in: [...ids] }, status: "ACTIVE", record: { campaign: { projectId, ...(campaignId ? { id: campaignId } : {}) } } },
    include: {
      record: { select: { campaign: { select: { id: true, code: true, title: true, plannedStart: true } }, component: { select: { publicCode: true, name: true, typeId: true, locationId: true } } } },
      irregularityType: { select: { name: true } }, manifestation: { select: { name: true } },
      photos: { where: { status: "ACTIVE" }, select: { id: true, caption: true, mimeType: true }, orderBy: { createdAt: "asc" } },
      recommendations: { where: { status: "ACTIVE" }, select: { publicCode: true, kind: true, title: true, description: true, suggestedDeadline: true }, orderBy: { seq: "asc" } },
      diagnoses: { where: { diagnosisStatus: "APPROVED" }, select: { conclusion: true, revision: true }, orderBy: { revision: "desc" }, take: 1 },
    },
    orderBy: { seq: "asc" },
  });
  const geo = await loadGeometry(ctx, projectId);
  return rows.map((o) => {
    const p = geo.pathOf(o.record.component.locationId, o.record.component.typeId);
    return {
      id: o.id, publicCode: o.publicCode, title: o.title, description: o.description,
      campaign: { id: o.record.campaign.id, code: o.record.campaign.code, title: o.record.campaign.title },
      // RF-141: localização.
      location: { area: p.area?.name ?? null, floor: p.floor?.name ?? null, room: p.room?.name ?? null, detail: o.locationDetail, component: `${o.record.component.publicCode} ${o.record.component.name}` },
      system: p.system?.name ?? null,
      // RF-140: só classificação e prioridade validadas.
      priority: o.currentPriority ? { level: o.currentPriority, label: PRIO[o.currentPriority], deadline: day(o.priorityDeadline) } : null,
      immediateRisk: o.immediateRisk,
      nature: o.irregularityType?.name ?? null, manifestation: o.manifestation?.name ?? o.manifestationText,
      cause: o.causeStatus ? `${causeStatusLabels[o.causeStatus]}${o.causeDescription ? `: ${o.causeDescription}` : ""}` : null,
      risks: { safety: o.riskSafety ? riskLevelLabels[o.riskSafety] : null, habitability: o.riskHabitability ? riskLevelLabels[o.riskHabitability] : null, functionality: o.riskFunctionality ? riskLevelLabels[o.riskFunctionality] : null },
      diagnosis: o.diagnoses[0]?.conclusion ?? null,
      recommendations: o.recommendations.map((r) => ({ ...r, suggestedDeadline: day(r.suggestedDeadline) })),
      // RF-142: só fotos liberadas.
      photos: o.photos.filter((f) => photoIds.has(f.id)).map((f) => ({ id: f.id, caption: f.caption, url: `/api/portal/photos/${f.id}` })),
    };
  });
}

export async function portalOccurrences(ctx: Ctx, projectId: string, raw: unknown) {
  await portalProject(ctx, projectId);
  const q = z.object({ campaignId: uuid.optional().catch(undefined), priority: z.enum(["P1", "P2", "P3", "NONE"]).optional().catch(undefined) }).parse(raw ?? {});
  const list = await publishedOccurrences(ctx, projectId, q.campaignId);
  return q.priority ? list.filter((o) => (o.priority?.level ?? "NONE") === q.priority) : list;
}

export async function portalOccurrence(ctx: Ctx, id: string) {
  ensureUuid(id, "Ocorrência");
  const o = await db.fieldOccurrence.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { record: { select: { campaign: { select: { projectId: true } } } } } });
  if (!o) throw notFound("Ocorrência");
  const projectId = o.record.campaign.projectId;
  await portalProject(ctx, projectId);
  const found = (await publishedOccurrences(ctx, projectId)).find((x) => x.id === id);
  if (!found) throw notFound("Ocorrência"); // RF-139: o que não está publicado não existe para o portal.
  const actionIds = await publishedIds(ctx.organizationId, projectId, "ACTION");
  const actions = await db.actionItem.findMany({ where: { id: { in: [...actionIds] }, occurrenceId: id, status: "ACTIVE" }, select: { id: true, publicCode: true, title: true, dueDate: true, executionStatus: true } });
  return { ...found, projectId, actions: actions.map((a) => ({ ...a, dueDate: day(a.dueDate), overdue: a.executionStatus !== "DONE" && day(a.dueDate)! < today() })), comments: await commentsOf(ctx, "OCCURRENCE", id) };
}

export async function portalPhoto(ctx: Ctx, id: string) {
  ensureUuid(id, "Foto");
  const f = await db.fieldPhoto.findFirst({ where: { id, organizationId: ctx.organizationId, status: "ACTIVE" }, include: { record: { select: { campaign: { select: { projectId: true } } } } } });
  if (!f || !f.occurrenceId) throw notFound("Foto");
  const projectId = f.record.campaign.projectId;
  await portalProject(ctx, projectId);
  const [photos, occs] = await Promise.all([publishedIds(ctx.organizationId, projectId, "PHOTO"), publishedIds(ctx.organizationId, projectId, "OCCURRENCE")]);
  if (!photos.has(id) || !occs.has(f.occurrenceId)) throw notFound("Foto");
  return { data: await readFile(f.storageKey), mimeType: f.mimeType };
}

// ═════════════ Ações e laudos publicados (RF-143 a RF-145) ═════════════

export async function portalActions(ctx: Ctx, projectId: string) {
  await portalProject(ctx, projectId);
  const [ids, occIds] = await Promise.all([publishedIds(ctx.organizationId, projectId, "ACTION"), publishedIds(ctx.organizationId, projectId, "OCCURRENCE")]);
  const rows = await db.actionItem.findMany({
    where: { id: { in: [...ids] }, status: "ACTIVE", plan: { projectId, status: "ACTIVE" } },
    include: { occurrence: { select: { id: true, publicCode: true, title: true, currentPriority: true } }, responsible: { select: { name: true } } },
    orderBy: [{ dueDate: "asc" }],
  });
  const t = today();
  return rows.map((a) => ({
    id: a.id, publicCode: a.publicCode, title: a.title, description: a.description, justification: a.justification, responsible: a.responsible.name,
    dueDate: day(a.dueDate), status: a.executionStatus, completedAt: a.completedAt ? ts(a.completedAt) : null,
    overdue: a.executionStatus !== "DONE" && day(a.dueDate)! < t, daysLate: a.executionStatus !== "DONE" && day(a.dueDate)! < t ? Math.round((Date.parse(t) - a.dueDate.getTime()) / 864e5) : 0,
    priority: a.occurrence.currentPriority ? PRIO[a.occurrence.currentPriority] : null,
    occurrence: occIds.has(a.occurrence.id) ? { id: a.occurrence.id, publicCode: a.occurrence.publicCode, title: a.occurrence.title } : null,
  }));
}

export async function portalReports(ctx: Ctx, projectId: string) {
  await portalProject(ctx, projectId);
  const ids = await publishedIds(ctx.organizationId, projectId, "REPORT_REVISION");
  const rows = await db.reportRevision.findMany({ where: { id: { in: [...ids] }, report: { projectId, status: "ACTIVE" } }, include: { report: { select: { publicCode: true, title: true, campaignId: true } } }, orderBy: { issuedAt: "desc" } });
  const camps = await db.inspectionCampaign.findMany({ where: { id: { in: rows.map((r) => r.report.campaignId) } }, select: { id: true, code: true, title: true } });
  return rows.map((r) => ({
    id: r.id, code: r.report.publicCode, title: r.report.title, revision: r.revision, state: r.state, issuedAt: r.issuedAt ? ts(r.issuedAt) : null,
    campaign: camps.find((c) => c.id === r.report.campaignId) ?? null,
  }));
}

export async function portalReportFile(ctx: Ctx, revisionId: string, format: string) {
  ensureUuid(revisionId, "Revisão");
  const r = await db.reportRevision.findFirst({ where: { id: revisionId, organizationId: ctx.organizationId }, include: { report: { select: { projectId: true } } } });
  if (!r) throw notFound("Laudo");
  await portalProject(ctx, r.report.projectId);
  const ids = await publishedIds(ctx.organizationId, r.report.projectId, "REPORT_REVISION");
  if (!ids.has(revisionId) || r.state === "DRAFT") throw notFound("Laudo");
  return exportRevision(ctx, revisionId, format);
}

// ═════════════ Manutenção (MOD-09 no portal) ═════════════

/**
 * Planos de manutenção do empreendimento como o cliente os vê: só planos ativos com versão publicada,
 * com as atividades da versão publicada e o calendário calculado a partir delas (execuções reais).
 * Não mostra custos, evidências nem as alterações ainda não publicadas.
 */
async function publishedPlansOf(ctx: Ctx, projectId: string) {
  const plans = await db.maintenancePlan.findMany({ where: { projectId, organizationId: ctx.organizationId, status: "ACTIVE" }, select: { id: true, publicCode: true }, orderBy: { seq: "asc" } });
  const out = [];
  for (const p of plans) { const pub = await publishedPlan(ctx, p.id); if (pub) out.push({ id: p.id, publicCode: p.publicCode, pub }); }
  return out;
}

export async function portalMaintenance(ctx: Ctx, projectId: string) {
  await portalProject(ctx, projectId);
  const t = today();
  const plans = await publishedPlansOf(ctx, projectId);
  return Promise.all(plans.map(async ({ id, publicCode, pub }) => {
    const cal = await pub.calendar({});
    const items = cal.items.map((i) => ({
      activityId: i.activityId, activityCode: i.activityCode, title: i.title, maintenanceType: i.maintenanceType, target: i.target, responsible: i.responsible,
      dueDate: i.dueDate, state: i.state, executedOn: i.execution?.executedOn ?? null,
    }));
    const { estimatedCost: _e, actualCost: _a, ...summary } = cal.summary;
    return {
      id, publicCode, title: pub.title, description: pub.description, startDate: pub.startDate, endDate: pub.endDate,
      version: pub.revision.version, publishedAt: pub.revision.at,
      summary, items,
      next: items.filter((i) => i.state !== "DONE" && (i.state === "OVERDUE" || i.dueDate <= addDays(t, 90))).slice(0, 20),
      activities: pub.activities.map((a) => ({
        id: a.id, publicCode: a.publicCode, title: a.title, maintenanceType: a.maintenanceType,
        target: a.system ? a.system.name : a.component ? `${a.component.publicCode} ${a.component.name}` : "—",
        frequency: a.frequency ?? frequencyText(a.frequencyUnit as FrequencyUnit, a.frequencyValue), procedure: a.procedure, verification: a.verification,
        responsible: a.responsible ? `${a.responsible.name}${a.responsible.companyName ? ` (${a.responsible.companyName})` : ""}` : "—",
        norms: a.norms.map((n) => n.label),
      })),
    };
  }));
}

/** Programa de Manutenção Predial (NBR 5674) da versão publicada, em PDF ou DOCX. */
export async function portalMaintenanceFile(ctx: Ctx, planId: string, format: string) {
  ensureUuid(planId, "Plano");
  const p = await db.maintenancePlan.findFirst({ where: { id: planId, organizationId: ctx.organizationId }, select: { projectId: true } });
  if (!p) throw notFound("Plano de manutenção");
  await portalProject(ctx, p.projectId);
  if (!(await publishedPlan(ctx, planId))) throw notFound("Plano de manutenção"); // sem versão publicada, não existe para o portal.
  return exportMaintenancePlan(ctx, planId, format, { published: true });
}

// ═════════════ Resumo (RF-138) e histórico (RF-146) ═════════════

export async function portalDashboard(ctx: Ctx, projectId: string) {
  const p = await portalProject(ctx, projectId);
  const [occs, actions, reports, plans] = await Promise.all([publishedOccurrences(ctx, projectId), portalActions(ctx, projectId), portalReports(ctx, projectId), publishedPlansOf(ctx, projectId)]);
  const t = today();
  const cals = await Promise.all(plans.map((p) => p.pub.calendar({})));
  const mItems = cals.flatMap((c) => c.items);
  const by = <T,>(list: T[], key: (x: T) => string) => { const m: Record<string, number> = {}; for (const x of list) m[key(x)] = (m[key(x)] ?? 0) + 1; return m; };
  const campaigns = await db.inspectionCampaign.findMany({ where: { projectId, campaignStatus: { not: "CANCELLED" } }, select: { id: true, code: true, title: true, plannedStart: true, finishedAt: true }, orderBy: { plannedStart: "desc" } });
  const pubByCamp = by(occs, (o) => o.campaign.id);
  return {
    project: { id: p.id, code: p.code, name: p.name, client: p.client.name, address: [p.addressLine, p.addressNumber, p.district, `${p.city}/${p.state}`].filter(Boolean).join(", ") },
    occurrences: { total: occs.length, byPriority: by(occs, (o) => o.priority?.level ?? "NONE"), bySystem: by(occs, (o) => o.system ?? "Sem sistema"), immediate: occs.filter((o) => o.immediateRisk).map((o) => ({ id: o.id, publicCode: o.publicCode, title: o.title })) },
    actions: { total: actions.length, done: actions.filter((a) => a.status === "DONE").length, inProgress: actions.filter((a) => a.status === "IN_PROGRESS").length, overdue: actions.filter((a) => a.overdue).length,
      next: actions.filter((a) => a.status !== "DONE").slice(0, 5).map((a) => ({ id: a.id, publicCode: a.publicCode, title: a.title, dueDate: a.dueDate, overdue: a.overdue })) },
    reports: reports.slice(0, 3),
    maintenance: plans.length ? {
      plans: plans.length, overdue: mItems.filter((i) => i.state === "OVERDUE").length, pending: mItems.filter((i) => i.state === "PENDING").length,
      done: mItems.filter((i) => i.state === "DONE").length, total: mItems.length,
      next: mItems.filter((i) => i.state !== "DONE" && (i.state === "OVERDUE" || i.dueDate >= t)).slice(0, 5).map((i) => ({ activityCode: i.activityCode, title: i.title, dueDate: i.dueDate, state: i.state })),
    } : null,
    // RF-146: inspeções com informação publicada.
    inspections: campaigns.filter((c) => pubByCamp[c.id] || reports.some((r) => r.campaign?.id === c.id)).map((c) => ({ id: c.id, code: c.code, title: c.title, date: day(c.finishedAt ?? c.plannedStart), occurrences: pubByCamp[c.id] ?? 0 })),
  };
}

// ═════════════ Solicitações (RF-148) e comentários (RF-149) ═════════════

const staffFor = (ctx: Ctx, projectId: string) => usersWith(ctx.organizationId, "PORTAL", "EDIT", projectId, [ctx.userId]).then(async (ids) => (await db.user.findMany({ where: { id: { in: ids }, profile: { not: "CLIENT" } }, select: { id: true } })).map((u) => u.id));
export const clientsOf = async (organizationId: string, projectId: string, exclude: string[] = []) =>
  (await db.user.findMany({ where: { organizationId, profile: "CLIENT", status: "ACTIVE", id: { notIn: exclude }, projectAccess: { some: { projectId } } }, select: { id: true } })).map((u) => u.id);

export async function listRequests(ctx: Ctx, projectId: string) {
  await portalProject(ctx, projectId);
  const rows = await db.clientRequest.findMany({ where: { organizationId: ctx.organizationId, projectId }, orderBy: { seq: "desc" } });
  const names = await userNames(rows.flatMap((r) => [r.createdById, r.triagedById]));
  const occ = await db.fieldOccurrence.findMany({ where: { id: { in: rows.map((r) => r.linkedOccurrenceId).filter((x): x is string => !!x) } }, select: { id: true, publicCode: true, title: true } });
  const pub = await publishedIds(ctx.organizationId, projectId, "OCCURRENCE");
  return rows.map((r) => {
    const o = occ.find((x) => x.id === r.linkedOccurrenceId);
    return {
      id: r.id, publicCode: r.publicCode, title: r.title, description: r.description, locationText: r.locationText, hasFile: !!r.storageKey, fileName: r.fileName,
      status: r.requestStatus, triageNote: r.triageNote, triagedBy: r.triagedById ? names.get(r.triagedById) ?? null : null, triagedAt: r.triagedAt ? ts(r.triagedAt) : null,
      // Para o cliente, a ocorrência ligada só aparece se estiver publicada.
      linkedOccurrence: o && (!isClient(ctx) || pub.has(o.id)) ? o : null,
      createdBy: names.get(r.createdById) ?? null, createdAt: ts(r.createdAt),
    };
  });
}

export async function createRequest(ctx: Ctx, projectId: string, raw: unknown, file: { name: string; type: string; data: Buffer } | null) {
  const p = await portalProject(ctx, projectId);
  const v = z.object({ title: reqText(200), description: reqText(4000), locationText: optText(500) }).parse(raw);
  let f: { fileName?: string; mimeType?: string; sizeBytes?: number; sha256?: string; storageKey?: string } = {};
  if (file) {
    const { mime } = validateUpload(file.name, file.type, file.data);
    const key = await saveFile(ctx.organizationId, `portal/${projectId}`, file.data);
    f = { fileName: safeFileName(file.name), mimeType: mime, sizeBytes: file.data.length, sha256: crypto.createHash("sha256").update(file.data).digest("hex"), storageKey: key };
  }
  const staff = await staffFor(ctx, projectId);
  return db.$transaction(async (tx) => {
    const r = await tx.clientRequest.create({ data: { organizationId: ctx.organizationId, projectId, ...v, ...f, createdById: ctx.userId } });
    await audit(tx, ctx, "client_request", r.id, "CREATE", { ...v, fileName: f.fileName ?? null });
    await notify(tx, ctx.organizationId, staff, { kind: "CLIENT_REQUEST", title: `Nova solicitação do cliente em ${p.name}: ${v.title}`, link: `/empreendimentos/${projectId}/solicitacoes` });
    return { id: r.id, publicCode: r.publicCode };
  });
}

export async function requestFile(ctx: Ctx, id: string) {
  ensureUuid(id, "Solicitação");
  const r = await db.clientRequest.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r || !r.storageKey) throw notFound("Arquivo");
  await portalProject(ctx, r.projectId);
  return { data: await readFile(r.storageKey), mimeType: r.mimeType!, fileName: r.fileName! };
}

/** Triagem técnica: só a equipe interna decide; nada vira ocorrência validada automaticamente. */
export async function triageRequest(ctx: Ctx, id: string, raw: unknown) {
  if (isClient(ctx) || !canWrite(ctx)) throw forbidden("Só a equipe técnica faz a triagem.");
  ensureUuid(id, "Solicitação");
  const r = await db.clientRequest.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r || !canAccessProject(ctx, r.projectId)) throw notFound("Solicitação");
  if (r.requestStatus !== "RECEIVED") throw conflict("TRIAGED", "Esta solicitação já foi triada.");
  const v = z.object({ decision: z.enum(["ACCEPTED", "LINKED", "DISMISSED"], { errorMap: () => ({ message: "Escolha a decisão." }) }), note: reqText(2000), occurrenceId: uuid.nullish().or(z.literal("")).transform((x) => x || null) }).parse(raw);
  if (v.decision === "LINKED") {
    if (!v.occurrenceId) throw invalid("Escolha a ocorrência.", { occurrenceId: "Escolha a ocorrência." });
    const o = await db.fieldOccurrence.findFirst({ where: { id: v.occurrenceId, organizationId: ctx.organizationId, record: { campaign: { projectId: r.projectId } } } });
    if (!o) throw invalid("Ocorrência de outro empreendimento.", { occurrenceId: "Ocorrência inválida." });
  }
  return db.$transaction(async (tx) => {
    await tx.clientRequest.update({ where: { id }, data: { requestStatus: v.decision, triageNote: v.note, linkedOccurrenceId: v.decision === "LINKED" ? v.occurrenceId : null, triagedById: ctx.userId, triagedAt: new Date() } });
    await audit(tx, ctx, "client_request", id, "TRIAGE", v);
    await notify(tx, ctx.organizationId, [r.createdById], { kind: "CLIENT_REQUEST", title: `Sua solicitação ${r.publicCode} foi analisada`, body: v.note, link: `/portal/${r.projectId}?aba=solicitacoes` });
    return { id };
  });
}

const commentEntity = z.enum(["PROJECT", "OCCURRENCE", "ACTION", "REQUEST"]);
/** Empreendimento da entidade comentada; para o cliente, a entidade precisa estar publicada (ou ser dele/do empreendimento). */
async function commentTarget(ctx: Ctx, type: z.infer<typeof commentEntity>, id: string) {
  ensureUuid(id);
  let projectId: string | null = null;
  if (type === "PROJECT") projectId = id;
  else if (type === "OCCURRENCE") projectId = (await db.fieldOccurrence.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { record: { select: { campaign: { select: { projectId: true } } } } } }))?.record.campaign.projectId ?? null;
  else if (type === "ACTION") projectId = (await db.actionItem.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { plan: { select: { projectId: true } } } }))?.plan.projectId ?? null;
  else projectId = (await db.clientRequest.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { projectId: true } }))?.projectId ?? null;
  if (!projectId) throw notFound("Registro");
  await portalProject(ctx, projectId);
  if (isClient(ctx) && (type === "OCCURRENCE" || type === "ACTION")) {
    const ids = await publishedIds(ctx.organizationId, projectId, type);
    if (!ids.has(id)) throw notFound("Registro");
  }
  return projectId;
}

export async function commentsOf(ctx: Ctx, type: string, id: string) {
  const t = commentEntity.parse(type);
  await commentTarget(ctx, t, id);
  const rows = await db.portalComment.findMany({ where: { organizationId: ctx.organizationId, entityType: t, entityId: id }, orderBy: { createdAt: "asc" } });
  const names = await userNames(rows.map((r) => r.authorId));
  return rows.map((r) => ({ id: r.id, body: r.body, author: names.get(r.authorId) ?? null, fromClient: r.fromClient, at: ts(r.createdAt) }));
}

export async function addComment(ctx: Ctx, raw: unknown) {
  const v = z.object({ entityType: commentEntity, entityId: uuid, body: reqText(4000) }).parse(raw);
  if (!isClient(ctx) && !canWrite(ctx)) throw forbidden("Seu perfil não comenta no portal.");
  const projectId = await commentTarget(ctx, v.entityType, v.entityId);
  const to = isClient(ctx) ? await staffFor(ctx, projectId) : await clientsOf(ctx.organizationId, projectId, [ctx.userId]);
  return db.$transaction(async (tx) => {
    const c = await tx.portalComment.create({ data: { organizationId: ctx.organizationId, projectId, entityType: v.entityType, entityId: v.entityId, body: v.body, authorId: ctx.userId, fromClient: isClient(ctx) } });
    await audit(tx, ctx, "portal_comment", c.id, "CREATE", v);
    const link = isClient(ctx) ? (v.entityType === "REQUEST" ? `/empreendimentos/${projectId}/solicitacoes` : `/portal/${projectId}`) : `/portal/${projectId}`;
    await notify(tx, ctx.organizationId, to, { kind: "COMMENT", title: isClient(ctx) ? "Novo comentário do cliente" : "Nova resposta da equipe técnica", body: v.body.slice(0, 200), link });
    return { id: c.id };
  });
}

// ═════════════ Relatório gerencial (RF-150) ═════════════

export async function managementReport(ctx: Ctx, projectId: string, format: string) {
  if (format !== "pdf" && format !== "docx") throw invalid("Formato inválido: use pdf ou docx.");
  const d = await portalDashboard(ctx, projectId);
  const [occs, actions, reports, plans] = await Promise.all([publishedOccurrences(ctx, projectId), portalActions(ctx, projectId), portalReports(ctx, projectId), publishedPlansOf(ctx, projectId)]);
  const t = today();
  const cals = await Promise.all(plans.map((p) => p.pub.calendar({})));
  const mItems = cals.flatMap((c) => c.items);
  const stamp = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const br = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
  const st = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;
  const b: Block[] = [
    { t: "cover", title: d.project.name, lines: [`Cliente: ${d.project.client}`, d.project.address, `Gerado em ${stamp}`, "Contém apenas informações publicadas pela equipe técnica."] },
    { t: "h1", text: "1. Resumo" },
    { t: "kv", rows: [["Ocorrências publicadas", String(d.occurrences.total)], ["Prioridade 1", String(d.occurrences.byPriority.P1 ?? 0)], ["Prioridade 2", String(d.occurrences.byPriority.P2 ?? 0)], ["Prioridade 3", String(d.occurrences.byPriority.P3 ?? 0)],
      ["Situações de risco imediato", String(d.occurrences.immediate.length)], ["Ações publicadas", String(d.actions.total)], ["Ações concluídas", String(d.actions.done)], ["Ações atrasadas", String(d.actions.overdue)], ["Laudos publicados", String(reports.length)]] },
    { t: "h1", text: "2. Ocorrências" },
    ...(occs.length ? [{ t: "table" as const, head: ["Código", "Ocorrência", "Local", "Sistema", "Prioridade", "Tratar até"], widths: [12, 30, 22, 14, 12, 10],
      rows: occs.map((o) => [o.publicCode, `${o.title}${o.immediateRisk ? " (RISCO IMEDIATO)" : ""}`, [o.location.area, o.location.floor, o.location.room].filter(Boolean).join(" › ") || "—", o.system ?? "—", o.priority?.label ?? "Sem prioridade validada", br(o.priority?.deadline ?? null)]) }] : [{ t: "p" as const, text: "Nenhuma ocorrência publicada.", italic: true }]),
    { t: "h1", text: "3. Plano de ação" },
    ...(actions.length ? [{ t: "table" as const, head: ["Código", "Ação", "Responsável", "Prazo", "Situação"], widths: [12, 40, 20, 12, 16],
      rows: actions.map((a) => [a.publicCode, a.title, a.responsible, br(a.dueDate), `${st[a.status as keyof typeof st]}${a.overdue ? ` — atrasada ${a.daysLate} dia(s)` : ""}`]) }] : [{ t: "p" as const, text: "Nenhuma ação publicada.", italic: true }]),
    { t: "h1", text: "4. Laudos publicados" },
    ...(reports.length ? [{ t: "list" as const, items: reports.map((r) => `${r.code} — ${r.title} (revisão ${r.revision}${r.state === "SUPERSEDED" ? ", substituída" : ""})`) }] : [{ t: "p" as const, text: "Nenhum laudo publicado.", italic: true }]),
  ];
  const o = { title: `Relatório gerencial — ${d.project.name}`, author: "SIIGP", subject: "Relatório gerencial do portal do cliente", footer: `${d.project.code} — relatório gerencial de ${stamp}`, draft: false, coverHeading: "RELATÓRIO GERENCIAL" };
  const data = format === "pdf" ? await renderBlocksPdf(b, o) : await renderBlocksDocx(b, o);
  return { data, name: `relatorio-gerencial-${d.project.code}.${format}`, mime: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}
