import crypto from "node:crypto";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import {
  optText, proposalSelectSchema, renovationAcceptSchema, renovationBudgetSchema, renovationDocumentSchema, renovationPhaseSchema, renovationProgressSchema,
  renovationProposalSchema, renovationResponsibleSchema, renovationSchema, renovationStageSchema, toDate,
} from "../validation";
import { day, num, ts } from "../serializers";
import { readFile, safeFileName, saveFile, validateUpload } from "../storage";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { userNames } from "./campaigns";

/**
 * MOD-10 — RF-115 a RF-124: plano de reforma.
 * Fases: planejamento → contratação → execução → entregue (só com aceite) ou cancelada (com motivo).
 * O avanço físico é a média das etapas ponderada pelo peso; cada apontamento é guardado com evidências.
 */

const today = () => new Date().toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function loadRenovation(ctx: Ctx, id: string) {
  ensureUuid(id, "Reforma");
  const r = await db.renovation.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r) throw notFound("Reforma");
  return r;
}
function ensureOpen(r: { phase: string; status: string }) {
  if (r.status !== "ACTIVE") throw conflict("INACTIVE", "Reforma desativada.");
  if (r.phase === "DELIVERED" || r.phase === "CANCELLED") throw conflict("CLOSED", "Reforma entregue ou cancelada não pode ser alterada.");
}
async function openRenovation(ctx: Ctx, id: string) { const r = await loadRenovation(ctx, id); ensureOpen(r); return r; }

/** Avanço físico ponderado (0 a 100). */
export function physicalProgress(stages: { weight: number; progressPct: number }[]) {
  const w = stages.reduce((n, s) => n + s.weight, 0);
  return w ? round2(stages.reduce((n, s) => n + s.weight * s.progressPct, 0) / w) : 0;
}

async function checkRecommendations(ctx: Ctx, projectId: string, ids: string[]) {
  const n = await db.technicalRecommendation.count({ where: { id: { in: ids }, organizationId: ctx.organizationId, occurrence: { record: { campaign: { projectId } } } } });
  if (n !== new Set(ids).size) throw invalid("Há recomendações de outro empreendimento.", { recommendationIds: "Recomendação inválida." });
}
async function checkDocument(ctx: Ctx, projectId: string, id: string | null, field = "documentId") {
  if (!id) return;
  const d = await db.document.findFirst({ where: { id, organizationId: ctx.organizationId, projectId } });
  if (!d) throw invalid("Documento de outro empreendimento.", { [field]: "Documento inválido." });
}

// ═════════════ Reforma (RF-115 a RF-117) ═════════════

export async function listRenovations(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.renovation.findMany({
    where: { organizationId: ctx.organizationId, projectId },
    include: { stages: { select: { weight: true, progressPct: true, plannedStart: true, plannedEnd: true } }, budgetItems: { select: { estimatedCost: true, contractedCost: true } }, _count: { select: { recommendations: true } } },
    orderBy: { seq: "desc" },
  });
  return rows.map((r) => ({
    id: r.id, publicCode: r.publicCode, title: r.title, phase: r.phase, status: r.status, recommendations: r._count.recommendations,
    progress: physicalProgress(r.stages.map((s) => ({ weight: Number(s.weight), progressPct: s.progressPct }))),
    start: r.stages.length ? day(new Date(Math.min(...r.stages.map((s) => s.plannedStart.getTime())))) : null,
    end: r.stages.length ? day(new Date(Math.max(...r.stages.map((s) => s.plannedEnd.getTime())))) : null,
    estimated: round2(r.budgetItems.reduce((n, b) => n + (num(b.estimatedCost) ?? 0), 0)), contracted: round2(r.budgetItems.reduce((n, b) => n + (num(b.contractedCost) ?? 0), 0)),
  }));
}

export async function createRenovation(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  await loadActiveProject(db, ctx, projectId);
  const { recommendationIds, ...v } = renovationSchema.parse(raw);
  await checkRecommendations(ctx, projectId, recommendationIds);
  return db.$transaction(async (tx) => {
    const r = await tx.renovation.create({ data: { organizationId: ctx.organizationId, projectId, ...v, createdById: ctx.userId, updatedById: ctx.userId } });
    if (recommendationIds.length) await tx.renovationRecommendation.createMany({ data: [...new Set(recommendationIds)].map((recommendationId) => ({ organizationId: ctx.organizationId, renovationId: r.id, recommendationId })) });
    await audit(tx, ctx, "renovation", r.id, "CREATE", { ...v, recommendationIds });
    return { id: r.id, publicCode: r.publicCode };
  });
}

export async function updateRenovation(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await openRenovation(ctx, id);
  const { recommendationIds, ...v } = renovationSchema.parse(raw);
  await checkRecommendations(ctx, cur.projectId, recommendationIds);
  const before = (await db.renovationRecommendation.findMany({ where: { renovationId: id } })).map((x) => x.recommendationId).sort();
  return db.$transaction(async (tx) => {
    const u = await tx.renovation.update({ where: { id }, data: { ...v, updatedById: ctx.userId } });
    await tx.renovationRecommendation.deleteMany({ where: { renovationId: id } });
    if (recommendationIds.length) await tx.renovationRecommendation.createMany({ data: [...new Set(recommendationIds)].map((recommendationId) => ({ organizationId: ctx.organizationId, renovationId: id, recommendationId })) });
    const after = [...new Set(recommendationIds)].sort();
    await audit(tx, ctx, "renovation", id, "UPDATE", { ...diff(cur, u), ...(JSON.stringify(before) !== JSON.stringify(after) ? { recommendationIds: { from: before, to: after } } : {}) });
    return { id };
  });
}

/** Mudança de fase. Para iniciar a execução: escopo, ao menos uma etapa e um responsável com ART/RRT. */
export async function setRenovationPhase(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const r = await openRenovation(ctx, id);
  const v = renovationPhaseSchema.parse(raw);
  if (v.phase === r.phase) throw conflict("SAME_PHASE", "A reforma já está nessa fase.");
  if (v.phase === "CANCELLED" && !v.reason) throw invalid("Informe o motivo do cancelamento.", { reason: "Informe o motivo." });
  if (v.phase === "IN_PROGRESS") {
    const [stages, resp] = await Promise.all([db.renovationStage.count({ where: { renovationId: id } }), db.renovationResponsible.count({ where: { renovationId: id, status: "ACTIVE" } })]);
    const missing = [!r.scope?.trim() && "o escopo", !stages && "ao menos uma etapa no cronograma", !resp && "ao menos um responsável técnico com ART/RRT"].filter(Boolean);
    if (missing.length) throw conflict("NOT_READY", `Para iniciar a execução, registre ${missing.join(", ")}.`);
  }
  return db.$transaction(async (tx) => {
    await tx.renovation.update({ where: { id }, data: { phase: v.phase, cancelReason: v.phase === "CANCELLED" ? v.reason : null, updatedById: ctx.userId } });
    await audit(tx, ctx, "renovation", id, "PHASE", { phase: { from: r.phase, to: v.phase }, ...(v.reason ? { reason: v.reason } : {}) });
    return { id, phase: v.phase };
  });
}

export async function getRenovation(ctx: Ctx, id: string) {
  const r = await loadRenovation(ctx, id);
  const [recs, resps, docs, props, stages, budget, progress, hist] = await Promise.all([
    db.renovationRecommendation.findMany({ where: { renovationId: id }, include: { recommendation: { select: { id: true, publicCode: true, title: true, kind: true, occurrence: { select: { id: true, publicCode: true, title: true, currentPriority: true } } } } } }),
    db.renovationResponsible.findMany({ where: { renovationId: id }, include: { responsible: { select: { name: true, companyName: true, professionalRegistration: true } }, document: { select: { id: true, title: true } } }, orderBy: { createdAt: "asc" } }),
    db.renovationDocument.findMany({ where: { renovationId: id }, include: { document: { select: { id: true, title: true, documentNumber: true, documentType: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } }),
    db.renovationProposal.findMany({ where: { renovationId: id }, include: { document: { select: { id: true, title: true } } }, orderBy: { createdAt: "asc" } }),
    db.renovationStage.findMany({ where: { renovationId: id }, orderBy: [{ sortOrder: "asc" }, { plannedStart: "asc" }] }),
    db.renovationBudgetItem.findMany({ where: { renovationId: id }, orderBy: { createdAt: "asc" } }),
    db.renovationProgress.findMany({ where: { renovationId: id }, include: { evidences: { orderBy: { createdAt: "asc" } } }, orderBy: [{ reportedOn: "desc" }, { createdAt: "desc" }] }),
    db.auditLog.findMany({ where: { organizationId: ctx.organizationId, entityType: "renovation", entityId: id }, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);
  const names = await userNames([r.createdById, r.acceptanceRecordedById, ...progress.flatMap((p) => [p.createdById, ...p.evidences.map((e) => e.createdById)]), ...hist.map((h) => h.userId)]);
  const t = today();
  const st = stages.map((s) => ({
    id: s.id, name: s.name, plannedStart: day(s.plannedStart)!, plannedEnd: day(s.plannedEnd)!, weight: Number(s.weight), progressPct: s.progressPct, actualStart: day(s.actualStart), actualEnd: day(s.actualEnd), sortOrder: s.sortOrder,
    late: s.progressPct < 100 && day(s.plannedEnd)! < t,
  }));
  const activeProps = props.filter((p) => p.status === "ACTIVE");
  const minPrice = activeProps.length ? Math.min(...activeProps.map((p) => Number(p.price))) : null;
  const minDays = activeProps.length ? Math.min(...activeProps.map((p) => p.durationDays)) : null;
  const maxScore = activeProps.some((p) => p.technicalScore !== null) ? Math.max(...activeProps.map((p) => p.technicalScore ?? -1)) : null;
  return {
    id: r.id, publicCode: r.publicCode, projectId: r.projectId, title: r.title, need: r.need, scope: r.scope, limits: r.limits, memorial: r.memorial, phase: r.phase, cancelReason: r.cancelReason, status: r.status,
    acceptance: r.acceptedAt ? { acceptedAt: day(r.acceptedAt), acceptedByName: r.acceptedByName, acceptedByRole: r.acceptedByRole, notes: r.acceptanceNotes, recordedBy: r.acceptanceRecordedById ? names.get(r.acceptanceRecordedById) ?? null : null } : null,
    createdBy: names.get(r.createdById) ?? null, createdAt: ts(r.createdAt),
    recommendations: recs.map((x) => x.recommendation),
    responsibles: resps.map((x) => ({ id: x.id, responsible: x.responsible, responsibleId: x.responsibleId, role: x.role, roleDetail: x.roleDetail, documentKind: x.documentKind, documentNumber: x.documentNumber, document: x.document, status: x.status })),
    documents: docs.map((d) => ({ id: d.id, purpose: d.purpose, note: d.note, document: { id: d.document.id, title: d.document.title, number: d.document.documentNumber, type: d.document.documentType.name } })),
    proposals: props.map((p) => ({
      id: p.id, supplier: p.supplier, technicalSummary: p.technicalSummary, technicalScore: p.technicalScore, price: Number(p.price), durationDays: p.durationDays, paymentTerms: p.paymentTerms,
      warrantyMonths: p.warrantyMonths, validUntil: day(p.validUntil), document: p.document, selected: p.selected, selectionReason: p.selectionReason, status: p.status,
      best: p.status === "ACTIVE" ? { price: Number(p.price) === minPrice, duration: p.durationDays === minDays, score: maxScore !== null && p.technicalScore === maxScore } : { price: false, duration: false, score: false },
      expired: !!p.validUntil && day(p.validUntil)! < t,
    })),
    stages: st, progress: physicalProgress(st),
    budget: {
      items: budget.map((b) => ({ id: b.id, description: b.description, stageId: b.stageId, estimatedCost: num(b.estimatedCost), contractedCost: num(b.contractedCost) })),
      estimated: round2(budget.reduce((n, b) => n + (num(b.estimatedCost) ?? 0), 0)), contracted: round2(budget.reduce((n, b) => n + (num(b.contractedCost) ?? 0), 0)),
    },
    progressEntries: progress.map((p) => ({
      id: p.id, stageId: p.stageId, stage: st.find((s) => s.id === p.stageId)?.name ?? "", reportedOn: day(p.reportedOn), progressPct: p.progressPct, notes: p.notes, by: names.get(p.createdById) ?? null, at: ts(p.createdAt),
      evidences: p.evidences.map((e) => ({ id: e.id, description: e.description, fileName: e.fileName, mimeType: e.mimeType, sizeBytes: e.sizeBytes, by: names.get(e.createdById) ?? null, at: ts(e.createdAt) })),
    })),
    history: hist.map((h) => ({ id: h.id, at: ts(h.createdAt), by: h.userId ? names.get(h.userId) ?? null : null, action: h.action, changes: h.changes })),
  };
}

// ═════════════ Responsáveis e documentos (RF-118, RF-119) ═════════════

export async function addRenovationResponsible(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const r = await openRenovation(ctx, id);
  const v = renovationResponsibleSchema.parse(raw);
  const p = await db.projectResponsible.findFirst({ where: { id: v.responsibleId, organizationId: ctx.organizationId, status: "ACTIVE" } });
  if (!p) throw invalid("Responsável inexistente ou inativo.", { responsibleId: "Responsável inválido." });
  await checkDocument(ctx, r.projectId, v.documentId);
  return db.$transaction(async (tx) => {
    const x = await tx.renovationResponsible.create({ data: { organizationId: ctx.organizationId, renovationId: id, ...v, createdById: ctx.userId } });
    await audit(tx, ctx, "renovation", id, "RESPONSIBLE_ADD", { responsibleId: v.responsibleId, name: p.name, role: v.role, documentKind: v.documentKind, documentNumber: v.documentNumber });
    return { id: x.id };
  });
}

export async function setRenovationResponsibleStatus(ctx: Ctx, rid: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  ensureUuid(rid, "Responsável");
  const x = await db.renovationResponsible.findFirst({ where: { id: rid, organizationId: ctx.organizationId } });
  if (!x) throw notFound("Responsável da reforma");
  await openRenovation(ctx, x.renovationId);
  return db.$transaction(async (tx) => {
    await tx.renovationResponsible.update({ where: { id: rid }, data: { status } });
    await audit(tx, ctx, "renovation", x.renovationId, status === "ACTIVE" ? "RESPONSIBLE_RESTORE" : "RESPONSIBLE_REMOVE", { responsibleId: x.responsibleId, documentNumber: x.documentNumber });
    return { id: rid };
  });
}

export async function linkRenovationDocument(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const r = await loadRenovation(ctx, id);
  const v = renovationDocumentSchema.parse(raw);
  // Documentos de entrega podem ser ligados até o aceite; os demais só com a reforma aberta.
  ensureOpen(r);
  await checkDocument(ctx, r.projectId, v.documentId);
  if (await db.renovationDocument.findFirst({ where: { renovationId: id, documentId: v.documentId, purpose: v.purpose } })) throw conflict("DUPLICATE", "Este documento já está ligado com essa finalidade.");
  return db.$transaction(async (tx) => {
    const x = await tx.renovationDocument.create({ data: { organizationId: ctx.organizationId, renovationId: id, ...v, createdById: ctx.userId } });
    await audit(tx, ctx, "renovation", id, "DOCUMENT_LINK", v);
    return { id: x.id };
  });
}

export async function unlinkRenovationDocument(ctx: Ctx, linkId: string) {
  requireWrite(ctx);
  ensureUuid(linkId, "Vínculo");
  const x = await db.renovationDocument.findFirst({ where: { id: linkId, organizationId: ctx.organizationId } });
  if (!x) throw notFound("Vínculo");
  await openRenovation(ctx, x.renovationId);
  return db.$transaction(async (tx) => {
    await tx.renovationDocument.delete({ where: { id: linkId } });
    await audit(tx, ctx, "renovation", x.renovationId, "DOCUMENT_UNLINK", { documentId: x.documentId, purpose: x.purpose });
    return { ok: true };
  });
}

// ═════════════ Propostas (RF-120) ═════════════

export async function saveProposal(ctx: Ctx, id: string, proposalId: string | null, raw: unknown) {
  requireWrite(ctx);
  const r = await openRenovation(ctx, id);
  const v = renovationProposalSchema.parse(raw);
  await checkDocument(ctx, r.projectId, v.documentId);
  const data = { ...v, price: v.price!, validUntil: v.validUntil ? toDate(v.validUntil) : null };
  return db.$transaction(async (tx) => {
    if (proposalId) {
      ensureUuid(proposalId, "Proposta");
      const cur = await tx.renovationProposal.findFirst({ where: { id: proposalId, renovationId: id } });
      if (!cur) throw notFound("Proposta");
      const u = await tx.renovationProposal.update({ where: { id: proposalId }, data });
      await audit(tx, ctx, "renovation", id, "PROPOSAL_UPDATE", { proposalId, supplier: v.supplier, ...diff(cur, u) });
      return { id: proposalId };
    }
    const p = await tx.renovationProposal.create({ data: { organizationId: ctx.organizationId, renovationId: id, ...data, createdById: ctx.userId } });
    await audit(tx, ctx, "renovation", id, "PROPOSAL_ADD", { proposalId: p.id, supplier: v.supplier, price: v.price, durationDays: v.durationDays });
    return { id: p.id };
  });
}

export async function selectProposal(ctx: Ctx, proposalId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(proposalId, "Proposta");
  const p = await db.renovationProposal.findFirst({ where: { id: proposalId, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Proposta");
  await openRenovation(ctx, p.renovationId);
  if (p.status !== "ACTIVE") throw conflict("INACTIVE", "Proposta desativada.");
  const v = proposalSelectSchema.parse(raw);
  return db.$transaction(async (tx) => {
    await tx.renovationProposal.updateMany({ where: { renovationId: p.renovationId, selected: true }, data: { selected: false, selectionReason: null } });
    await tx.renovationProposal.update({ where: { id: proposalId }, data: { selected: true, selectionReason: v.selectionReason } });
    await audit(tx, ctx, "renovation", p.renovationId, "PROPOSAL_SELECT", { proposalId, supplier: p.supplier, reason: v.selectionReason });
    return { id: proposalId };
  });
}

export async function setProposalStatus(ctx: Ctx, proposalId: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  ensureUuid(proposalId, "Proposta");
  const p = await db.renovationProposal.findFirst({ where: { id: proposalId, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Proposta");
  await openRenovation(ctx, p.renovationId);
  if (status === "INACTIVE" && p.selected) throw conflict("SELECTED", "A proposta escolhida não pode ser desativada; escolha outra antes.");
  return db.$transaction(async (tx) => {
    await tx.renovationProposal.update({ where: { id: proposalId }, data: { status } });
    await audit(tx, ctx, "renovation", p.renovationId, status === "ACTIVE" ? "PROPOSAL_RESTORE" : "PROPOSAL_REMOVE", { proposalId, supplier: p.supplier });
    return { id: proposalId };
  });
}

// ═════════════ Cronograma e orçamento (RF-121, RF-122) ═════════════

export async function saveStage(ctx: Ctx, id: string, stageId: string | null, raw: unknown) {
  requireWrite(ctx);
  await openRenovation(ctx, id);
  const v = renovationStageSchema.parse(raw);
  const data = { name: v.name, plannedStart: toDate(v.plannedStart), plannedEnd: toDate(v.plannedEnd), weight: v.weight, sortOrder: v.sortOrder };
  return db.$transaction(async (tx) => {
    if (stageId) {
      ensureUuid(stageId, "Etapa");
      const cur = await tx.renovationStage.findFirst({ where: { id: stageId, renovationId: id } });
      if (!cur) throw notFound("Etapa");
      const u = await tx.renovationStage.update({ where: { id: stageId }, data });
      await audit(tx, ctx, "renovation", id, "STAGE_UPDATE", { stageId, name: v.name, ...diff(cur, u) });
      return { id: stageId };
    }
    const s = await tx.renovationStage.create({ data: { organizationId: ctx.organizationId, renovationId: id, ...data } });
    await audit(tx, ctx, "renovation", id, "STAGE_ADD", { stageId: s.id, ...v });
    return { id: s.id };
  });
}

export async function deleteStage(ctx: Ctx, stageId: string) {
  requireWrite(ctx);
  ensureUuid(stageId, "Etapa");
  const s = await db.renovationStage.findFirst({ where: { id: stageId, organizationId: ctx.organizationId }, include: { _count: { select: { progress: true, budgetItems: true } } } });
  if (!s) throw notFound("Etapa");
  await openRenovation(ctx, s.renovationId);
  if (s._count.progress) throw conflict("HAS_PROGRESS", "A etapa já tem apontamentos de avanço e não pode ser excluída.");
  if (s._count.budgetItems) throw conflict("HAS_BUDGET", "Há itens de orçamento ligados a esta etapa.");
  return db.$transaction(async (tx) => {
    await tx.renovationStage.delete({ where: { id: stageId } });
    await audit(tx, ctx, "renovation", s.renovationId, "STAGE_REMOVE", { stageId, name: s.name });
    return { ok: true };
  });
}

export async function saveBudgetItem(ctx: Ctx, id: string, itemId: string | null, raw: unknown) {
  requireWrite(ctx);
  await openRenovation(ctx, id);
  const v = renovationBudgetSchema.parse(raw);
  if (v.stageId && !(await db.renovationStage.findFirst({ where: { id: v.stageId, renovationId: id } }))) throw invalid("Etapa de outra reforma.", { stageId: "Etapa inválida." });
  return db.$transaction(async (tx) => {
    if (itemId) {
      ensureUuid(itemId, "Item");
      const cur = await tx.renovationBudgetItem.findFirst({ where: { id: itemId, renovationId: id } });
      if (!cur) throw notFound("Item do orçamento");
      const u = await tx.renovationBudgetItem.update({ where: { id: itemId }, data: v });
      await audit(tx, ctx, "renovation", id, "BUDGET_UPDATE", { itemId, description: v.description, ...diff(cur, u) });
      return { id: itemId };
    }
    const b = await tx.renovationBudgetItem.create({ data: { organizationId: ctx.organizationId, renovationId: id, ...v } });
    await audit(tx, ctx, "renovation", id, "BUDGET_ADD", { itemId: b.id, ...v });
    return { id: b.id };
  });
}

export async function deleteBudgetItem(ctx: Ctx, itemId: string) {
  requireWrite(ctx);
  ensureUuid(itemId, "Item");
  const b = await db.renovationBudgetItem.findFirst({ where: { id: itemId, organizationId: ctx.organizationId } });
  if (!b) throw notFound("Item do orçamento");
  await openRenovation(ctx, b.renovationId);
  return db.$transaction(async (tx) => {
    await tx.renovationBudgetItem.delete({ where: { id: itemId } });
    await audit(tx, ctx, "renovation", b.renovationId, "BUDGET_REMOVE", { itemId, description: b.description, estimatedCost: num(b.estimatedCost), contractedCost: num(b.contractedCost) });
    return { ok: true };
  });
}

// ═════════════ Execução (RF-123) ═════════════

export async function addProgress(ctx: Ctx, stageId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(stageId, "Etapa");
  const s = await db.renovationStage.findFirst({ where: { id: stageId, organizationId: ctx.organizationId } });
  if (!s) throw notFound("Etapa");
  const r = await openRenovation(ctx, s.renovationId);
  if (r.phase !== "IN_PROGRESS") throw conflict("NOT_IN_PROGRESS", "Apontamentos de avanço só com a reforma em execução.");
  const v = renovationProgressSchema.parse(raw);
  if (v.reportedOn > today()) throw invalid("A data do apontamento não pode ser futura.", { reportedOn: "Data futura." });
  return db.$transaction(async (tx) => {
    const p = await tx.renovationProgress.create({ data: { organizationId: ctx.organizationId, renovationId: r.id, stageId, reportedOn: toDate(v.reportedOn), progressPct: v.progressPct, notes: v.notes, createdById: ctx.userId } });
    const actualStart = s.actualStart ?? toDate(v.reportedOn);
    await tx.renovationStage.update({ where: { id: stageId }, data: { progressPct: v.progressPct, actualStart, actualEnd: v.progressPct === 100 ? toDate(v.reportedOn) : null } });
    await audit(tx, ctx, "renovation", r.id, "PROGRESS", { stageId, stage: s.name, progressPct: { from: s.progressPct, to: v.progressPct }, reportedOn: v.reportedOn, notes: v.notes });
    return { id: p.id };
  });
}

export async function addProgressEvidence(ctx: Ctx, progressId: string, rawDescription: unknown, file: { name: string; type: string; data: Buffer } | null) {
  requireWrite(ctx);
  ensureUuid(progressId, "Apontamento");
  const p = await db.renovationProgress.findFirst({ where: { id: progressId, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Apontamento");
  await openRenovation(ctx, p.renovationId);
  const description = optText(2000).parse(rawDescription ?? null);
  if (!description) throw invalid("Descreva a evidência.", { description: "Campo obrigatório." });
  if (!file) throw invalid("Selecione o arquivo da evidência.", { file: "Selecione um arquivo." });
  const { mime } = validateUpload(file.name, file.type, file.data);
  const key = await saveFile(ctx.organizationId, `renovations/${p.renovationId}`, file.data);
  return db.$transaction(async (tx) => {
    const e = await tx.renovationEvidence.create({ data: { organizationId: ctx.organizationId, progressId, description, fileName: safeFileName(file.name), mimeType: mime, sizeBytes: file.data.length, sha256: crypto.createHash("sha256").update(file.data).digest("hex"), storageKey: key, createdById: ctx.userId } });
    await audit(tx, ctx, "renovation", p.renovationId, "EVIDENCE_ADD", { progressId, evidenceId: e.id, description, fileName: e.fileName });
    return { id: e.id };
  });
}

export async function getRenovationEvidenceFile(ctx: Ctx, id: string) {
  ensureUuid(id, "Evidência");
  const e = await db.renovationEvidence.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!e) throw notFound("Arquivo");
  return { data: await readFile(e.storageKey), mimeType: e.mimeType, fileName: e.fileName };
}

// ═════════════ Entrega e aceite (RF-124) ═════════════

export async function acceptRenovation(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const r = await openRenovation(ctx, id);
  if (r.phase !== "IN_PROGRESS") throw conflict("NOT_IN_PROGRESS", "Só uma reforma em execução pode ser entregue.");
  const v = renovationAcceptSchema.parse(raw);
  if (v.acceptedAt > today()) throw invalid("A data do aceite não pode ser futura.", { acceptedAt: "Data futura." });
  const [stages, delivery] = await Promise.all([
    db.renovationStage.findMany({ where: { renovationId: id }, select: { name: true, progressPct: true } }),
    db.renovationDocument.count({ where: { renovationId: id, purpose: "DELIVERY" } }),
  ]);
  const open = stages.filter((s) => s.progressPct < 100).map((s) => s.name);
  const problems = [open.length && `etapas sem 100% de avanço (${open.join(", ")})`, !delivery && "nenhum documento de entrega ligado (as built, manuais, garantias, termos)"].filter(Boolean);
  if (problems.length) throw conflict("NOT_READY", `Aceite bloqueado: ${problems.join("; ")}.`);
  return db.$transaction(async (tx) => {
    await tx.renovation.update({ where: { id }, data: { phase: "DELIVERED", acceptedAt: toDate(v.acceptedAt), acceptedByName: v.acceptedByName, acceptedByRole: v.acceptedByRole, acceptanceNotes: v.acceptanceNotes, acceptanceRecordedById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "renovation", id, "ACCEPT", { ...v, phase: { from: r.phase, to: "DELIVERED" } });
    return { id };
  });
}

export async function setRenovationStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadRenovation(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.renovation.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "renovation", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

