import crypto from "node:crypto";
import type { ActionItem, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { canWrite, isAdmin, requireWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import {
  actionListQuery, actionPlanGenerateSchema, actionPlanSchema, actionReviewSchema, actionSchema, actionStatusSchema, actionUpdateSchema, optText, reinspectionSchema, toDate,
} from "../validation";
import { day, ts } from "../serializers";
import { readFile, safeFileName, saveFile, validateUpload } from "../storage";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { userNames } from "./campaigns";
import { notify, reviewersFor } from "./users";

/**
 * MOD-11 — RF-125 a RF-136: plano de ação.
 * A prioridade técnica vem sempre da ocorrência (validada no MOD-06) e é mostrada ao lado da situação gerencial
 * da ação, sem se misturar com ela. Uma ação que exige validação só é encerrada depois de aprovada por um
 * revisor técnico (regra também garantida no banco).
 */

const today = () => new Date().toISOString().slice(0, 10);
const PRIO_ORDER = { P1: 0, P2: 1, P3: 2 } as const;

export const actionStatusLabels = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;

// ═════════════ Carregamento ═════════════

async function loadPlan(ctx: Ctx, id: string, tx: Tx | typeof db = db) {
  ensureUuid(id, "Plano");
  const p = await tx.actionPlan.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Plano de ação");
  return p;
}

async function loadAction(ctx: Ctx, id: string, tx: Tx | typeof db = db) {
  ensureUuid(id, "Ação");
  const a = await tx.actionItem.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { plan: true } });
  if (!a) throw notFound("Ação");
  return a;
}

function ensureOpen(a: ActionItem & { plan: { status: string } }) {
  if (a.status !== "ACTIVE") throw conflict("INACTIVE", "Ação desativada.");
  if (a.plan.status !== "ACTIVE") throw conflict("INACTIVE", "Plano desativado.");
  if (a.executionStatus === "DONE") throw conflict("CLOSED", "Ação encerrada não pode ser alterada.");
}

async function isReviewer(ctx: Ctx) {
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { technicalReviewer: true, status: true } });
  return canWrite(ctx) && !!me?.technicalReviewer && me.status === "ACTIVE";
}

/** Ocorrência ativa do empreendimento, com a prioridade técnica vigente. */
async function loadProjectOccurrence(tx: Tx | typeof db, ctx: Ctx, projectId: string, occurrenceId: string) {
  const o = await tx.fieldOccurrence.findFirst({
    where: { id: occurrenceId, organizationId: ctx.organizationId, record: { campaign: { projectId } } },
    select: { id: true, publicCode: true, title: true, status: true, currentPriority: true, priorityDeadline: true, causeDescription: true, description: true },
  });
  if (!o) throw invalid("Ocorrência inexistente ou de outro empreendimento.", { occurrenceId: "Ocorrência inválida." });
  if (o.status !== "ACTIVE") throw invalid("Ocorrência removida.", { occurrenceId: "Ocorrência removida." });
  return o;
}

async function checkResponsible(tx: Tx | typeof db, ctx: Ctx, id: string, field = "responsibleId") {
  const r = await tx.projectResponsible.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r) throw invalid("Responsável inexistente.", { [field]: "Responsável inexistente." });
  if (r.status !== "ACTIVE") throw invalid("Responsável inativo.", { [field]: "Responsável inativo." });
}

async function checkCampaign(tx: Tx | typeof db, ctx: Ctx, projectId: string, campaignId: string | null) {
  if (!campaignId) return;
  const c = await tx.inspectionCampaign.findFirst({ where: { id: campaignId, organizationId: ctx.organizationId, projectId } });
  if (!c) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
}

// ═════════════ Serialização ═════════════

const actionInclude = {
  occurrence: { select: { id: true, publicCode: true, title: true, currentPriority: true, priorityDeadline: true, immediateRisk: true } },
  recommendation: { select: { id: true, publicCode: true, title: true, kind: true } },
  responsible: { select: { id: true, name: true, companyName: true } },
  plan: { select: { id: true, publicCode: true, title: true, projectId: true, status: true } },
  _count: { select: { evidences: { where: { status: "ACTIVE" as const } }, reinspections: true } },
} satisfies Prisma.ActionItemInclude;
type ActionRow = Prisma.ActionItemGetPayload<{ include: typeof actionInclude }>;

function serAction(a: ActionRow, names: Map<string, string>) {
  const due = day(a.dueDate)!;
  return {
    id: a.id, publicCode: a.publicCode, title: a.title, description: a.description, justification: a.justification, acceptanceCriteria: a.acceptanceCriteria,
    plan: { id: a.plan.id, publicCode: a.plan.publicCode, title: a.plan.title },
    occurrence: { ...a.occurrence, priorityDeadline: day(a.occurrence.priorityDeadline) },
    // RF-129: prioridade técnica (da ocorrência) separada da situação gerencial (executionStatus).
    technicalPriority: a.occurrence.currentPriority,
    recommendation: a.recommendation, responsible: a.responsible, dueDate: due,
    executionStatus: a.executionStatus, blockedReason: a.blockedReason, startedAt: a.startedAt ? ts(a.startedAt) : null,
    completedAt: a.completedAt ? ts(a.completedAt) : null, completionNote: a.completionNote,
    overdue: a.executionStatus !== "DONE" && due < today(),
    requiresValidation: a.requiresValidation, validationStatus: a.validationStatus,
    validationRequestedAt: a.validationRequestedAt ? ts(a.validationRequestedAt) : null, validationRequestedBy: a.validationRequestedById ? names.get(a.validationRequestedById) ?? null : null,
    validatedBy: a.validatedById ? names.get(a.validatedById) ?? null : null, validatedAt: a.validatedAt ? ts(a.validatedAt) : null, validationNote: a.validationNote,
    evidenceCount: a._count.evidences, reinspectionCount: a._count.reinspections,
    status: a.status, createdBy: names.get(a.createdById) ?? null, createdAt: ts(a.createdAt), updatedAt: ts(a.updatedAt),
  };
}

async function serActions(rows: ActionRow[]) {
  const names = await userNames(rows.flatMap((a) => [a.createdById, a.validatedById, a.validationRequestedById]));
  return rows.map((a) => serAction(a, names));
}

const sortActions = <T extends { technicalPriority: keyof typeof PRIO_ORDER | null; dueDate: string; executionStatus: string }>(list: T[]) =>
  list.sort((x, y) =>
    Number(x.executionStatus === "DONE") - Number(y.executionStatus === "DONE") ||
    (x.technicalPriority ? PRIO_ORDER[x.technicalPriority] : 9) - (y.technicalPriority ? PRIO_ORDER[y.technicalPriority] : 9) ||
    x.dueDate.localeCompare(y.dueDate));

// ═════════════ Planos (RF-125) ═════════════

export async function listPlans(ctx: Ctx, projectId: string, includeInactive = false) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const plans = await db.actionPlan.findMany({
    where: { organizationId: ctx.organizationId, projectId, ...(includeInactive ? {} : { status: "ACTIVE" }) },
    include: { campaign: { select: { id: true, code: true, title: true } }, actions: { where: { status: "ACTIVE" }, select: { executionStatus: true, dueDate: true } } },
    orderBy: { seq: "desc" },
  });
  const t = today();
  return plans.map((p) => {
    const by = { PENDING: 0, IN_PROGRESS: 0, BLOCKED: 0, DONE: 0 } as Record<string, number>;
    for (const a of p.actions) by[a.executionStatus]++;
    return {
      id: p.id, publicCode: p.publicCode, title: p.title, objective: p.objective, campaign: p.campaign, status: p.status, createdAt: ts(p.createdAt),
      total: p.actions.length, byStatus: by, overdue: p.actions.filter((a) => a.executionStatus !== "DONE" && day(a.dueDate)! < t).length,
    };
  });
}

export async function getPlan(ctx: Ctx, id: string) {
  const p = await loadPlan(ctx, id);
  const campaign = p.campaignId ? await db.inspectionCampaign.findUnique({ where: { id: p.campaignId }, select: { id: true, code: true, title: true } }) : null;
  const rows = await db.actionItem.findMany({ where: { planId: id }, include: actionInclude });
  const names = await userNames([p.createdById]);
  return {
    id: p.id, publicCode: p.publicCode, projectId: p.projectId, title: p.title, objective: p.objective, campaign, status: p.status,
    createdBy: names.get(p.createdById) ?? null, createdAt: ts(p.createdAt), actions: sortActions(await serActions(rows)),
  };
}

export async function updatePlan(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadPlan(ctx, id);
  if (cur.status !== "ACTIVE") throw conflict("INACTIVE", "Plano desativado.");
  const v = actionPlanSchema.parse(raw);
  await checkCampaign(db, ctx, cur.projectId, v.campaignId);
  return db.$transaction(async (tx) => {
    const u = await tx.actionPlan.update({ where: { id }, data: { ...v, updatedById: ctx.userId } });
    await audit(tx, ctx, "action_plan", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

export async function setPlanStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadPlan(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.actionPlan.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "action_plan", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

/**
 * RF-125: cria o plano e, em uma única transação, uma ação por recomendação escolhida e uma por ocorrência escolhida
 * (ocorrência sem recomendação). Prazo e responsável vêm da origem (prazo sugerido da recomendação ou prazo da
 * prioridade da ocorrência) ou dos valores padrão informados; se faltarem, nada é criado e a resposta diz o que falta.
 */
export async function createPlan(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  await loadActiveProject(db, ctx, projectId);
  const v = actionPlanGenerateSchema.parse(raw);
  await checkCampaign(db, ctx, projectId, v.campaignId);
  if (v.defaultResponsibleId) await checkResponsible(db, ctx, v.defaultResponsibleId, "defaultResponsibleId");

  const recs = v.recommendationIds.length
    ? await db.technicalRecommendation.findMany({
        where: { id: { in: v.recommendationIds }, organizationId: ctx.organizationId, occurrence: { record: { campaign: { projectId } } } },
        include: { occurrence: { select: { id: true, publicCode: true, status: true, priorityDeadline: true } } },
      })
    : [];
  if (recs.length !== new Set(v.recommendationIds).size) throw invalid("Há recomendações inexistentes ou de outro empreendimento.", { recommendationIds: "Recomendação inválida." });
  if (recs.some((r) => r.status !== "ACTIVE" || r.occurrence.status !== "ACTIVE")) throw invalid("Há recomendações ou ocorrências desativadas na seleção.", { recommendationIds: "Recomendação desativada." });
  const occs = await Promise.all([...new Set(v.occurrenceIds)].map((oid) => loadProjectOccurrence(db, ctx, projectId, oid)));

  type Draft = { occurrenceId: string; recommendationId: string | null; title: string; description: string | null; justification: string; dueDate: string | null; source: string };
  const drafts: Draft[] = [
    ...recs.sort((a, b) => a.seq - b.seq).map((r) => ({
      occurrenceId: r.occurrenceId, recommendationId: r.id, title: r.title, description: r.description,
      justification: `Recomendação técnica ${r.publicCode} da ocorrência ${r.occurrence.publicCode}.`,
      dueDate: day(r.suggestedDeadline) ?? day(r.occurrence.priorityDeadline), source: r.publicCode,
    })),
    ...occs.map((o) => ({
      occurrenceId: o.id, recommendationId: null, title: `Tratar ${o.publicCode} — ${o.title}`.slice(0, 200), description: o.description,
      justification: `Ocorrência ${o.publicCode}${o.causeDescription ? `: ${o.causeDescription}` : ""}`.slice(0, 4000),
      dueDate: day(o.priorityDeadline), source: o.publicCode,
    })),
  ];
  const missing: string[] = [];
  for (const d of drafts) {
    if (!d.dueDate && !v.defaultDueDate) missing.push(`${d.source}: sem prazo`);
  }
  if (drafts.length && !v.defaultResponsibleId) missing.push("responsável padrão não informado");
  if (missing.length) {
    const need = [!v.defaultResponsibleId && "o responsável", missing.some((m) => m.endsWith("sem prazo")) && "o prazo padrão"].filter(Boolean).join(" e ");
    throw invalid(`Não foi possível gerar as ações: ${missing.join("; ")}. Informe ${need}.`, {
      ...(v.defaultResponsibleId ? {} : { defaultResponsibleId: "Informe o responsável." }),
      ...(missing.some((m) => m.endsWith("sem prazo")) ? { defaultDueDate: "Informe o prazo padrão." } : {}),
    });
  }

  return db.$transaction(async (tx) => {
    const plan = await tx.actionPlan.create({
      data: { organizationId: ctx.organizationId, projectId, campaignId: v.campaignId, title: v.title, objective: v.objective, createdById: ctx.userId, updatedById: ctx.userId },
    });
    await audit(tx, ctx, "action_plan", plan.id, "CREATE", { title: v.title, objective: v.objective, campaignId: v.campaignId, sources: drafts.map((d) => d.source) });
    const created: string[] = [];
    for (const d of drafts) {
      const a = await tx.actionItem.create({
        data: {
          organizationId: ctx.organizationId, planId: plan.id, occurrenceId: d.occurrenceId, recommendationId: d.recommendationId, title: d.title, description: d.description,
          justification: d.justification, responsibleId: v.defaultResponsibleId!, dueDate: toDate((d.dueDate ?? v.defaultDueDate)!), createdById: ctx.userId, updatedById: ctx.userId,
        },
      });
      await audit(tx, ctx, "action_item", a.id, "CREATE", { planId: plan.id, occurrenceId: d.occurrenceId, recommendationId: d.recommendationId, title: d.title, responsibleId: v.defaultResponsibleId, dueDate: d.dueDate ?? v.defaultDueDate });
      created.push(a.publicCode);
    }
    return { id: plan.id, publicCode: plan.publicCode, actions: created };
  });
}

/** Recomendações e ocorrências do empreendimento que podem originar ações (indica as que já têm ação aberta). */
export async function planSources(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const where = { organizationId: ctx.organizationId, status: "ACTIVE" as const, record: { campaign: { projectId } } };
  const [occs, open] = await Promise.all([
    db.fieldOccurrence.findMany({
      where, orderBy: { seq: "asc" },
      select: {
        id: true, publicCode: true, title: true, currentPriority: true, priorityDeadline: true, record: { select: { campaign: { select: { code: true } } } },
        recommendations: { where: { status: "ACTIVE" }, select: { id: true, publicCode: true, title: true, kind: true, suggestedDeadline: true }, orderBy: { seq: "asc" } },
      },
    }),
    db.actionItem.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", executionStatus: { not: "DONE" }, plan: { projectId, status: "ACTIVE" } }, select: { occurrenceId: true, recommendationId: true, publicCode: true } }),
  ]);
  const openByRec = new Map(open.filter((a) => a.recommendationId).map((a) => [a.recommendationId!, a.publicCode]));
  const openByOcc = new Map<string, string[]>();
  for (const a of open) openByOcc.set(a.occurrenceId, [...(openByOcc.get(a.occurrenceId) ?? []), a.publicCode]);
  return occs.map((o) => ({
    id: o.id, publicCode: o.publicCode, title: o.title, campaign: o.record.campaign.code, currentPriority: o.currentPriority, priorityDeadline: day(o.priorityDeadline),
    openActions: openByOcc.get(o.id) ?? [],
    recommendations: o.recommendations.map((r) => ({ ...r, suggestedDeadline: day(r.suggestedDeadline), openAction: openByRec.get(r.id) ?? null })),
  }));
}

// ═════════════ Ações (RF-126 a RF-131) ═════════════

export async function listActions(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = actionListQuery.parse(raw);
  const where: Prisma.ActionItemWhereInput = {
    organizationId: ctx.organizationId, status: "ACTIVE", plan: { projectId, status: "ACTIVE", ...(q.planId ? { id: q.planId } : {}) },
    ...(q.status === "OPEN" ? { executionStatus: { not: "DONE" } } : q.status ? { executionStatus: q.status } : {}),
    ...(q.overdue ? { executionStatus: { not: "DONE" }, dueDate: { lt: toDate(today()) } } : {}),
    ...(q.responsibleId ? { responsibleId: q.responsibleId } : {}),
    ...(q.priority ? { occurrence: { currentPriority: q.priority === "NONE" ? null : q.priority } } : {}),
  };
  const rows = await db.actionItem.findMany({ where, include: actionInclude });
  return sortActions(await serActions(rows));
}

export async function getAction(ctx: Ctx, id: string) {
  await loadAction(ctx, id);
  const a = await db.actionItem.findUniqueOrThrow({ where: { id }, include: actionInclude });
  const [evidences, reinspections] = await Promise.all([
    db.actionEvidence.findMany({ where: { actionId: id }, orderBy: { createdAt: "asc" } }),
    db.actionReinspection.findMany({ where: { actionId: id }, include: { campaign: { select: { id: true, code: true } } }, orderBy: [{ inspectedOn: "asc" }, { createdAt: "asc" }] }),
  ]);
  const names = await userNames([a.createdById, a.validatedById, a.validationRequestedById, ...evidences.map((e) => e.createdById), ...reinspections.map((r) => r.createdById)]);
  return {
    ...serAction(a, names), projectId: a.plan.projectId,
    evidences: evidences.map((e) => ({
      id: e.id, description: e.description, fileName: e.fileName, mimeType: e.mimeType, sizeBytes: e.sizeBytes, hasFile: !!e.storageKey, status: e.status,
      by: names.get(e.createdById) ?? null, at: ts(e.createdAt),
    })),
    reinspections: reinspections.map((r) => ({ id: r.id, inspectedOn: day(r.inspectedOn), result: r.result, notes: r.notes, campaign: r.campaign, by: names.get(r.createdById) ?? null, at: ts(r.createdAt) })),
  };
}

export async function createAction(ctx: Ctx, planId: string, raw: unknown) {
  requireWrite(ctx);
  const plan = await loadPlan(ctx, planId);
  if (plan.status !== "ACTIVE") throw conflict("INACTIVE", "Plano desativado.");
  const v = actionSchema.parse(raw);
  if (!v.requiresValidation && !isAdmin(ctx)) throw forbidden("Só o administrador cria ação sem validação técnica.");
  await loadProjectOccurrence(db, ctx, plan.projectId, v.occurrenceId);
  if (v.recommendationId) {
    const r = await db.technicalRecommendation.findFirst({ where: { id: v.recommendationId, organizationId: ctx.organizationId, occurrenceId: v.occurrenceId, status: "ACTIVE" } });
    if (!r) throw invalid("A recomendação deve ser da ocorrência escolhida.", { recommendationId: "Recomendação de outra ocorrência." });
  }
  await checkResponsible(db, ctx, v.responsibleId);
  return db.$transaction(async (tx) => {
    const a = await tx.actionItem.create({ data: { organizationId: ctx.organizationId, planId, ...v, dueDate: toDate(v.dueDate), createdById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "action_item", a.id, "CREATE", { planId, ...v });
    return { id: a.id, publicCode: a.publicCode };
  });
}

/** RF-127/128/130: responsável, prazo e justificativa; mudança de prazo ou responsável fica no histórico com o motivo. */
export async function updateAction(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadAction(ctx, id);
  ensureOpen(cur);
  const { changeReason, ...v } = actionUpdateSchema.parse(raw);
  if (v.requiresValidation !== cur.requiresValidation) {
    if (!isAdmin(ctx)) throw forbidden("Só o administrador muda a exigência de validação técnica.");
    if (!v.requiresValidation && cur.validationStatus !== "NOT_REQUESTED") throw conflict("VALIDATION_REQUESTED", "A validação já foi pedida: a exigência não pode ser retirada.");
  }
  const dueChanged = day(cur.dueDate) !== v.dueDate; const respChanged = cur.responsibleId !== v.responsibleId;
  if ((dueChanged || respChanged) && !changeReason) throw invalid("Informe o motivo da mudança de prazo ou de responsável.", { changeReason: "Informe o motivo." });
  await checkResponsible(db, ctx, v.responsibleId);
  return db.$transaction(async (tx) => {
    const u = await tx.actionItem.update({ where: { id }, data: { ...v, dueDate: toDate(v.dueDate), updatedById: ctx.userId } });
    await audit(tx, ctx, "action_item", id, "UPDATE", { ...diff(cur, u), ...(changeReason ? { reason: changeReason } : {}) });
    return { id };
  });
}

/**
 * RF-131/RF-135: transições de situação.
 * PENDENTE ⇄ EM ANDAMENTO; qualquer aberta → BLOQUEADA (com motivo); CONCLUÍDA exige ao menos uma evidência
 * e, se a ação exige validação, a aprovação técnica registrada.
 */
export async function setActionStatus(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadAction(ctx, id);
  ensureOpen(cur);
  const v = actionStatusSchema.parse(raw);
  if (v.status === cur.executionStatus) throw conflict("SAME_STATUS", "A ação já está nessa situação.");
  const data: Prisma.ActionItemUpdateInput = { executionStatus: v.status, updatedById: ctx.userId };
  if (v.status === "BLOCKED") {
    if (!v.reason) throw invalid("Informe o motivo do bloqueio.", { reason: "Informe o motivo." });
    data.blockedReason = v.reason;
  } else data.blockedReason = null;
  if (v.status === "IN_PROGRESS" && !cur.startedAt) data.startedAt = new Date();
  if (v.status === "PENDING" && cur.validationStatus === "REQUESTED") throw conflict("VALIDATION_REQUESTED", "A validação foi pedida: aguarde a análise do revisor.");
  if (v.status === "DONE") {
    const ev = await db.actionEvidence.count({ where: { actionId: id, status: "ACTIVE" } });
    if (!ev) throw conflict("NO_EVIDENCE", "Encerramento bloqueado: anexe ao menos uma evidência da execução.");
    if (cur.requiresValidation && cur.validationStatus !== "APPROVED")
      throw conflict("NOT_APPROVED", "Encerramento bloqueado: esta ação exige validação técnica aprovada antes de ser concluída.");
    data.completedAt = new Date();
    data.completionNote = v.reason;
  }
  return db.$transaction(async (tx) => {
    const u = await tx.actionItem.update({ where: { id }, data });
    await audit(tx, ctx, "action_item", id, v.status === "DONE" ? "CLOSE" : "STATUS", { executionStatus: { from: cur.executionStatus, to: u.executionStatus }, ...(v.reason ? { reason: v.reason } : {}) });
    return { id, executionStatus: u.executionStatus };
  });
}

// ═════════════ Evidências e validação (RF-132, RF-133) ═════════════

export async function addEvidence(ctx: Ctx, actionId: string, rawDescription: unknown, file: { name: string; type: string; data: Buffer } | null) {
  requireWrite(ctx);
  const a = await loadAction(ctx, actionId);
  ensureOpen(a);
  const description = optText(2000).parse(rawDescription ?? null);
  if (!description) throw invalid("Descreva a evidência.", { description: "Campo obrigatório." });
  let fileData: Pick<Prisma.ActionEvidenceUncheckedCreateInput, "fileName" | "mimeType" | "sizeBytes" | "sha256" | "storageKey"> = {};
  if (file) {
    const { mime } = validateUpload(file.name, file.type, file.data);
    const key = await saveFile(ctx.organizationId, `actions/${actionId}`, file.data);
    fileData = { fileName: safeFileName(file.name), mimeType: mime, sizeBytes: file.data.length, sha256: crypto.createHash("sha256").update(file.data).digest("hex"), storageKey: key };
  }
  return db.$transaction(async (tx) => {
    const e = await tx.actionEvidence.create({ data: { organizationId: ctx.organizationId, actionId, description, ...fileData, createdById: ctx.userId } });
    await audit(tx, ctx, "action_item", actionId, "EVIDENCE_ADD", { evidenceId: e.id, description, fileName: fileData.fileName ?? null });
    return { id: e.id };
  });
}

export async function setEvidenceStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  ensureUuid(id, "Evidência");
  const e = await db.actionEvidence.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!e) throw notFound("Evidência");
  const a = await loadAction(ctx, e.actionId);
  ensureOpen(a);
  if (status === "INACTIVE" && a.validationStatus === "REQUESTED") throw conflict("VALIDATION_REQUESTED", "A validação foi pedida com esta evidência: aguarde a análise.");
  return db.$transaction(async (tx) => {
    await tx.actionEvidence.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "action_item", e.actionId, status === "ACTIVE" ? "EVIDENCE_RESTORE" : "EVIDENCE_REMOVE", { evidenceId: id });
    return { id };
  });
}

export async function getEvidenceFile(ctx: Ctx, id: string) {
  ensureUuid(id, "Evidência");
  const e = await db.actionEvidence.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!e || !e.storageKey) throw notFound("Arquivo");
  return { data: await readFile(e.storageKey), mimeType: e.mimeType!, fileName: e.fileName! };
}

/** Pede a validação técnica: a ação precisa estar em andamento e ter evidência. */
export async function requestValidation(ctx: Ctx, id: string) {
  requireWrite(ctx);
  const a = await loadAction(ctx, id);
  ensureOpen(a);
  if (!a.requiresValidation) throw conflict("NOT_REQUIRED", "Esta ação não exige validação técnica.");
  if (a.validationStatus === "REQUESTED") throw conflict("VALIDATION_REQUESTED", "A validação já foi pedida.");
  if (a.validationStatus === "APPROVED") throw conflict("APPROVED", "A execução já foi aprovada.");
  if (a.executionStatus !== "IN_PROGRESS") throw conflict("NOT_IN_PROGRESS", "Só uma ação em andamento pode ir para validação.");
  const ev = await db.actionEvidence.count({ where: { actionId: id, status: "ACTIVE" } });
  if (!ev) throw conflict("NO_EVIDENCE", "Anexe ao menos uma evidência da execução antes de pedir a validação.");
  return db.$transaction(async (tx) => {
    await tx.actionItem.update({ where: { id }, data: { validationStatus: "REQUESTED", validationRequestedAt: new Date(), validationRequestedById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "action_item", id, "VALIDATION_REQUEST", { validationStatus: { from: a.validationStatus, to: "REQUESTED" } });
    await notify(tx, ctx.organizationId, await reviewersFor(ctx.organizationId, a.plan.projectId, [ctx.userId]), { kind: "VALIDATION", title: `Execução da ação ${a.publicCode} aguarda validação`, link: `/empreendimentos/${a.plan.projectId}/acoes/${id}` });
    return { id };
  });
}

/** RF-133: aprovação técnica (ou devolução com motivo) por revisor técnico. */
export async function reviewAction(ctx: Ctx, id: string, raw: unknown) {
  if (!(await isReviewer(ctx))) throw forbidden("Só um profissional autorizado (revisor técnico) valida a execução.");
  const a = await loadAction(ctx, id);
  ensureOpen(a);
  if (a.validationStatus !== "REQUESTED") throw conflict("NOT_REQUESTED", "A validação não foi pedida para esta ação.");
  const v = actionReviewSchema.parse(raw);
  if (v.decision === "REJECT" && !v.note) throw invalid("Informe o que precisa ser corrigido.", { note: "Informe o motivo da devolução." });
  return db.$transaction(async (tx) => {
    await tx.actionItem.update({
      where: { id },
      data: { validationStatus: v.decision === "APPROVE" ? "APPROVED" : "REJECTED", validatedById: ctx.userId, validatedAt: new Date(), validationNote: v.note, updatedById: ctx.userId },
    });
    await audit(tx, ctx, "action_item", id, v.decision === "APPROVE" ? "APPROVE" : "RETURN", { note: v.note });
    return { id };
  });
}

// ═════════════ Reinspeção (RF-134) ═════════════

export async function addReinspection(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const a = await loadAction(ctx, id);
  if (a.status !== "ACTIVE") throw conflict("INACTIVE", "Ação desativada.");
  if (a.executionStatus !== "DONE" && a.validationStatus === "NOT_REQUESTED")
    throw conflict("NOT_EXECUTED", "A reinspeção registra a verificação depois da intervenção: peça a validação ou conclua a ação antes.");
  const v = reinspectionSchema.parse(raw);
  await checkCampaign(db, ctx, a.plan.projectId, v.campaignId);
  return db.$transaction(async (tx) => {
    const r = await tx.actionReinspection.create({ data: { organizationId: ctx.organizationId, actionId: id, ...v, inspectedOn: toDate(v.inspectedOn), createdById: ctx.userId } });
    await audit(tx, ctx, "action_item", id, "REINSPECTION", { reinspectionId: r.id, ...v });
    return { id: r.id };
  });
}

export async function setActionRecordStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadAction(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.actionItem.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "action_item", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

// ═════════════ Histórico (RF-136) ═════════════

const HISTORY_LABELS: Record<string, string> = {
  CREATE: "Criada", UPDATE: "Alterada", STATUS: "Situação alterada", CLOSE: "Encerrada", EVIDENCE_ADD: "Evidência anexada", EVIDENCE_REMOVE: "Evidência ocultada",
  EVIDENCE_RESTORE: "Evidência restaurada", VALIDATION_REQUEST: "Validação pedida", APPROVE: "Execução aprovada", RETURN: "Execução devolvida", REINSPECTION: "Reinspeção registrada",
  DEACTIVATE: "Desativada", REACTIVATE: "Reativada",
};

export async function actionHistory(ctx: Ctx, id: string) {
  await loadAction(ctx, id);
  const rows = await db.auditLog.findMany({ where: { organizationId: ctx.organizationId, entityType: "action_item", entityId: id }, orderBy: { createdAt: "desc" }, take: 300 });
  const names = await userNames(rows.map((r) => r.userId));
  return rows.map((r) => ({ id: r.id, at: ts(r.createdAt), by: r.userId ? names.get(r.userId) ?? null : null, action: HISTORY_LABELS[r.action] ?? r.action, changes: r.changes }));
}

/** Ações ligadas a uma ocorrência (mostradas na ficha da ocorrência). */
export async function actionsOfOccurrence(ctx: Ctx, occurrenceId: string) {
  ensureUuid(occurrenceId, "Ocorrência");
  const rows = await db.actionItem.findMany({ where: { organizationId: ctx.organizationId, occurrenceId, status: "ACTIVE" }, include: actionInclude, orderBy: { seq: "asc" } });
  return serActions(rows);
}
