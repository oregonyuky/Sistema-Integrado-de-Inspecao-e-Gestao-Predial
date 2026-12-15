import type { PriorityAssessment, RiskMethodology } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { canWrite, requireAdmin, requireWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import { assessmentSchema, methodologySchema, priorityCriterionSchema, safetyCommunicationSchema, toDate } from "../validation";
import { day, ts } from "../serializers";
import { ensureUuid, loadProject } from "./common";
import { userNames } from "./campaigns";
import { notify, occurrenceProject, reviewersFor } from "./users";

/**
 * MOD-06 — RF-069 a RF-076.
 * A prioridade normativa (P1, P2, P3) é escolhida pelo profissional, consultando o critério cadastrado; o sistema
 * nunca a deduz da manifestação. A matriz de probabilidade × consequência é só auxiliar e fica separada.
 * Cada avaliação é um registro: proposta → validada (por revisor técnico, com justificativa e prazo) → substituída
 * por uma reclassificação justificada. Nada é apagado.
 */

/** Textos redigidos para o sistema (não transcritos da norma). A equipe técnica deve conferir com a ABNT NBR 16747 e ajustar. */
export const DEFAULT_CRITERIA: [level: "P1" | "P2" | "P3", title: string, description: string][] = [
  ["P1", "Prioridade 1", "Ações para irregularidades que comprometem a saúde ou a segurança dos usuários, ou que podem causar perda grave de desempenho ou de funcionalidade, com risco de evolução rápida. Tratamento imediato ou em prazo curto."],
  ["P2", "Prioridade 2", "Ações para irregularidades que afetam parcialmente o desempenho ou a funcionalidade, sem risco imediato à saúde ou à segurança, mas que tendem a se agravar se não forem tratadas. Tratamento em prazo intermediário."],
  ["P3", "Prioridade 3", "Ações para irregularidades de menor impacto, como desgaste, estética ou melhoria de desempenho, sem risco à saúde ou à segurança. Tratamento programado, dentro da manutenção."],
];
export const DEFAULT_METHODOLOGY = {
  code: "MATRIZ_3X3", name: "Matriz probabilidade × consequência 3×3 (auxiliar)",
  description: "Avaliação auxiliar: o resultado é o produto dos níveis (1 a 9). Não substitui a prioridade normativa.",
  probabilityLabel: "Probabilidade", consequenceLabel: "Consequência",
  probabilityLevels: ["Baixa", "Média", "Alta"], consequenceLevels: ["Leve", "Moderada", "Grave"],
  bands: [{ max: 2, label: "Risco baixo" }, { max: 4, label: "Risco moderado" }, { max: 9, label: "Risco alto" }],
};

export async function ensurePriorityDefaults(organizationId: string) {
  if (!(await db.priorityCriterion.count({ where: { organizationId, builtin: true } })))
    await db.priorityCriterion.createMany({ data: DEFAULT_CRITERIA.map(([level, title, description], i) => ({ organizationId, level, title, description, builtin: true, sortOrder: i })) });
  if (!(await db.riskMethodology.findUnique({ where: { organizationId_code: { organizationId, code: DEFAULT_METHODOLOGY.code } } })))
    await db.riskMethodology.create({ data: { organizationId, ...DEFAULT_METHODOLOGY, builtin: true } }).catch(() => {});
}

// ═════════════ RF-069/RF-075: critérios e metodologias ═════════════

export async function listPriorityCriteria(ctx: Ctx, all = false) {
  await ensurePriorityDefaults(ctx.organizationId);
  const rows = await db.priorityCriterion.findMany({
    where: { organizationId: ctx.organizationId, ...(all ? {} : { status: "ACTIVE" }) }, orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { title: "asc" }],
    include: { normSection: { select: { id: true, ref: true, title: true, edition: { select: { edition: true, norm: { select: { code: true } } } } } } },
  });
  return rows.map((c) => ({
    id: c.id, level: c.level, title: c.title, description: c.description, normReference: c.normReference, builtin: c.builtin, status: c.status, normSectionId: c.normSectionId,
    normSection: c.normSection ? `${c.normSection.edition.norm.code}:${c.normSection.edition.edition} — ${c.normSection.ref} ${c.normSection.title}` : null,
  }));
}

export async function savePriorityCriterion(ctx: Ctx, id: string | null, raw: unknown) {
  requireAdmin(ctx);
  const v = priorityCriterionSchema.parse(raw);
  if (v.normSectionId && !(await db.normSection.findFirst({ where: { id: v.normSectionId, organizationId: ctx.organizationId } }))) throw invalid("Seção de norma inexistente.", { normSectionId: "Inválida." });
  return db.$transaction(async (tx) => {
    if (!id) {
      const c = await tx.priorityCriterion.create({ data: { organizationId: ctx.organizationId, ...v } });
      await audit(tx, ctx, "priority_criterion", c.id, "CREATE", v);
      return { id: c.id };
    }
    ensureUuid(id, "Critério");
    const cur = await tx.priorityCriterion.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!cur) throw notFound("Critério");
    if (cur.level !== v.level && (await tx.priorityAssessment.count({ where: { criterionId: id } }))) throw conflict("IN_USE", "O critério já foi usado em avaliações: o nível não pode mudar. Crie outro critério.");
    const u = await tx.priorityCriterion.update({ where: { id }, data: v });
    await audit(tx, ctx, "priority_criterion", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

export async function setPriorityCriterionStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireAdmin(ctx);
  ensureUuid(id, "Critério");
  const cur = await db.priorityCriterion.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!cur) throw notFound("Critério");
  return db.$transaction(async (tx) => {
    await tx.priorityCriterion.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "priority_criterion", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

const serMethod = (m: RiskMethodology) => ({
  id: m.id, code: m.code, name: m.name, description: m.description, probabilityLabel: m.probabilityLabel, consequenceLabel: m.consequenceLabel,
  probabilityLevels: m.probabilityLevels, consequenceLevels: m.consequenceLevels, bands: m.bands as { max: number; label: string }[], builtin: m.builtin, status: m.status,
});

export async function listMethodologies(ctx: Ctx, all = false) {
  await ensurePriorityDefaults(ctx.organizationId);
  const rows = await db.riskMethodology.findMany({ where: { organizationId: ctx.organizationId, ...(all ? {} : { status: "ACTIVE" }) }, orderBy: [{ builtin: "desc" }, { name: "asc" }] });
  return rows.map(serMethod);
}

/** RF-075: metodologia configurável. Se já foi usada, as avaliações antigas guardam o resultado calculado e não mudam. */
export async function saveMethodology(ctx: Ctx, id: string | null, raw: unknown) {
  requireAdmin(ctx);
  const v = methodologySchema.parse(raw);
  const bands = [...v.bands].sort((a, b) => a.max - b.max);
  const dup = await db.riskMethodology.findFirst({ where: { organizationId: ctx.organizationId, code: v.code, ...(id ? { id: { not: id } } : {}) } });
  if (dup) throw conflict("DUPLICATE", "Já existe uma metodologia com este código.", { fields: { code: "Código já usado." } });
  return db.$transaction(async (tx) => {
    if (!id) {
      const m = await tx.riskMethodology.create({ data: { organizationId: ctx.organizationId, ...v, bands } });
      await audit(tx, ctx, "risk_methodology", m.id, "CREATE", { ...v, bands });
      return serMethod(m);
    }
    ensureUuid(id, "Metodologia");
    const cur = await tx.riskMethodology.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!cur) throw notFound("Metodologia");
    const m = await tx.riskMethodology.update({ where: { id }, data: { ...v, bands } });
    await audit(tx, ctx, "risk_methodology", id, "UPDATE", diff(serMethod(cur), serMethod(m)));
    return serMethod(m);
  });
}

export async function setMethodologyStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireAdmin(ctx);
  ensureUuid(id, "Metodologia");
  if (!(await db.riskMethodology.findFirst({ where: { id, organizationId: ctx.organizationId } }))) throw notFound("Metodologia");
  return db.$transaction(async (tx) => {
    await tx.riskMethodology.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "risk_methodology", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

export function scoreOf(m: { probabilityLevels: string[]; consequenceLevels: string[]; bands: unknown }, p: number, c: number) {
  if (p < 1 || c < 1 || p > m.probabilityLevels.length || c > m.consequenceLevels.length) throw invalid("Nível fora da escala da metodologia.", { probabilityLevel: "Fora da escala." });
  const score = p * c;
  const band = (m.bands as { max: number; label: string }[]).slice().sort((a, b) => a.max - b.max).find((b) => score <= b.max);
  return { score, band: band?.label ?? null };
}

// ═════════════ RF-069 a RF-074, RF-076: avaliações ═════════════

async function loadOcc(ctx: Ctx, id: string) {
  ensureUuid(id, "Ocorrência");
  const o = await db.fieldOccurrence.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!o) throw notFound("Ocorrência");
  return o;
}
async function loadAssessment(ctx: Ctx, id: string) {
  ensureUuid(id, "Avaliação");
  const a = await db.priorityAssessment.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!a) throw notFound("Avaliação de prioridade");
  return a;
}

async function assessmentData(ctx: Ctx, v: ReturnType<typeof assessmentSchema.parse>) {
  if (v.criterionId) {
    const k = await db.priorityCriterion.findFirst({ where: { id: v.criterionId, organizationId: ctx.organizationId } });
    if (!k) throw invalid("Critério inexistente.", { criterionId: "Inválido." });
    if (k.level !== v.priority) throw invalid(`O critério escolhido é de ${k.level}, mas a prioridade atribuída é ${v.priority}.`, { criterionId: "Critério de outro nível." });
  }
  let matrix: { methodologyId: string | null; probabilityLevel: number | null; consequenceLevel: number | null; riskScore: number | null; riskBand: string | null } =
    { methodologyId: null, probabilityLevel: null, consequenceLevel: null, riskScore: null, riskBand: null };
  if (v.methodologyId) {
    const m = await db.riskMethodology.findFirst({ where: { id: v.methodologyId, organizationId: ctx.organizationId } });
    if (!m) throw invalid("Metodologia inexistente.", { methodologyId: "Inválida." });
    const r = scoreOf(m, v.probabilityLevel!, v.consequenceLevel!);
    matrix = { methodologyId: m.id, probabilityLevel: v.probabilityLevel, consequenceLevel: v.consequenceLevel, riskScore: r.score, riskBand: r.band };
  }
  return {
    priority: v.priority, criterionId: v.criterionId, justification: v.justification, treatmentDeadline: v.treatmentDeadline ? toDate(v.treatmentDeadline) : null,
    deadlineNote: v.deadlineNote, immediateRisk: v.immediateRisk, immediateMeasures: v.immediateRisk ? v.immediateMeasures : null, reclassificationReason: v.reclassificationReason, ...matrix,
  };
}

/** Proposta de prioridade (ou de reclassificação, se já houver uma validada). */
export async function createAssessment(ctx: Ctx, occurrenceId: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, occurrenceId);
  if (o.status !== "ACTIVE") throw conflict("INACTIVE", "Ocorrência removida.");
  const v = assessmentSchema.parse(raw);
  const existing = await db.priorityAssessment.findMany({ where: { occurrenceId }, orderBy: { revision: "desc" } });
  if (existing.some((a) => a.assessmentStatus === "PROPOSED")) throw conflict("OPEN", "Já existe uma proposta de prioridade aguardando validação. Edite-a ou descarte-a.");
  const data = await assessmentData(ctx, v);
  return db.$transaction(async (tx) => {
    const a = await tx.priorityAssessment.create({ data: { organizationId: ctx.organizationId, occurrenceId, revision: (existing[0]?.revision ?? 0) + 1, ...data, createdById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "priority_assessment", a.id, "CREATE", { occurrenceId, revision: a.revision, ...v });
    const op = await occurrenceProject(occurrenceId);
    if (op) await notify(tx, ctx.organizationId, await reviewersFor(ctx.organizationId, op.projectId, [ctx.userId]), { kind: "VALIDATION", title: `Prioridade ${v.priority} proposta para ${op.code} aguarda validação`, link: `/empreendimentos/${op.projectId}/ocorrencias/${occurrenceId}` });
    return { id: a.id, revision: a.revision };
  });
}

export async function updateAssessment(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const a = await loadAssessment(ctx, id);
  if (a.assessmentStatus !== "PROPOSED") throw conflict("LOCKED", "Só uma proposta pode ser editada. Para mudar uma prioridade validada, registre uma reclassificação.");
  const data = await assessmentData(ctx, assessmentSchema.parse(raw));
  return db.$transaction(async (tx) => {
    const u = await tx.priorityAssessment.update({ where: { id }, data: { ...data, updatedById: ctx.userId } });
    await audit(tx, ctx, "priority_assessment", id, "UPDATE", diff(a, u));
    return { id };
  });
}

/** RF-070/RF-074: validação bloqueada sem justificativa, sem prazo ou, na reclassificação, sem o motivo. */
export async function validateAssessment(ctx: Ctx, id: string) {
  const a = await loadAssessment(ctx, id);
  const me = await db.user.findUnique({ where: { id: ctx.userId } });
  if (!canWrite(ctx) || !me?.technicalReviewer) throw forbidden("Só um profissional autorizado (revisor técnico) valida a prioridade.");
  if (a.assessmentStatus !== "PROPOSED") throw conflict("STATUS", "Esta avaliação não está aguardando validação.");
  const prev = await db.priorityAssessment.findFirst({ where: { occurrenceId: a.occurrenceId, assessmentStatus: "VALIDATED" } });
  const p: Record<string, string> = {};
  if (!a.justification?.trim()) p.justification = "Informe a justificativa técnica da prioridade.";
  if (!a.treatmentDeadline) p.treatmentDeadline = "Informe o prazo de tratamento.";
  if (prev && !a.reclassificationReason?.trim()) p.reclassificationReason = "Explique por que a prioridade está sendo alterada.";
  if (Object.keys(p).length) throw invalid(`Validação bloqueada: ${Object.values(p).join(" ")}`, p);
  return db.$transaction(async (tx) => {
    const now = new Date();
    if (prev) await tx.priorityAssessment.update({ where: { id: prev.id }, data: { assessmentStatus: "SUPERSEDED", supersededAt: now } });
    await tx.priorityAssessment.update({ where: { id }, data: { assessmentStatus: "VALIDATED", validatedById: ctx.userId, validatedAt: now } });
    await tx.fieldOccurrence.update({ where: { id: a.occurrenceId }, data: { currentPriority: a.priority, priorityDeadline: a.treatmentDeadline, immediateRisk: a.immediateRisk } });
    await audit(tx, ctx, "priority_assessment", id, prev ? "RECLASSIFY" : "VALIDATE", {
      occurrenceId: a.occurrenceId, from: prev?.priority ?? null, to: a.priority, justification: a.justification, reason: a.reclassificationReason, deadline: day(a.treatmentDeadline), immediateRisk: a.immediateRisk,
    });
    return { id, assessmentStatus: "VALIDATED" };
  });
}

export async function discardAssessment(ctx: Ctx, id: string) {
  requireWrite(ctx);
  const a = await loadAssessment(ctx, id);
  if (a.assessmentStatus !== "PROPOSED") throw conflict("STATUS", "Só uma proposta pode ser descartada.");
  return db.$transaction(async (tx) => {
    await tx.priorityAssessment.update({ where: { id }, data: { assessmentStatus: "DISCARDED", updatedById: ctx.userId } });
    await audit(tx, ctx, "priority_assessment", id, "DISCARD");
    return { id };
  });
}

export async function assessmentsOf(occurrenceId: string) {
  const rows = await db.priorityAssessment.findMany({
    where: { occurrenceId }, orderBy: { revision: "desc" },
    include: { criterion: { select: { id: true, level: true, title: true, description: true, normReference: true } }, methodology: { select: { id: true, name: true, probabilityLabel: true, consequenceLabel: true, probabilityLevels: true, consequenceLevels: true } } },
  });
  const names = await userNames(rows.flatMap((r) => [r.createdById, r.validatedById, r.updatedById]));
  return rows.map((a: PriorityAssessment & { criterion: { id: string; level: string; title: string; description: string; normReference: string | null } | null; methodology: { id: string; name: string; probabilityLabel: string; consequenceLabel: string; probabilityLevels: string[]; consequenceLevels: string[] } | null }) => ({
    id: a.id, revision: a.revision, priority: a.priority, criterion: a.criterion, justification: a.justification, treatmentDeadline: day(a.treatmentDeadline), deadlineNote: a.deadlineNote,
    immediateRisk: a.immediateRisk, immediateMeasures: a.immediateMeasures, reclassificationReason: a.reclassificationReason,
    matrix: a.methodology ? {
      methodology: a.methodology.name, methodologyId: a.methodology.id, probability: `${a.methodology.probabilityLabel}: ${a.methodology.probabilityLevels[a.probabilityLevel! - 1] ?? a.probabilityLevel}`,
      consequence: `${a.methodology.consequenceLabel}: ${a.methodology.consequenceLevels[a.consequenceLevel! - 1] ?? a.consequenceLevel}`, probabilityLevel: a.probabilityLevel, consequenceLevel: a.consequenceLevel, score: a.riskScore, band: a.riskBand,
    } : null,
    assessmentStatus: a.assessmentStatus, createdBy: names.get(a.createdById) ?? null, createdAt: ts(a.createdAt), updatedBy: names.get(a.updatedById) ?? null, updatedAt: ts(a.updatedAt),
    validatedBy: a.validatedById ? names.get(a.validatedById) ?? null : null, validatedAt: a.validatedAt ? ts(a.validatedAt) : null, supersededAt: a.supersededAt ? ts(a.supersededAt) : null,
  }));
}

// ═════════════ RF-072: risco à segurança ═════════════

export async function addSafetyCommunication(ctx: Ctx, occurrenceId: string, raw: unknown) {
  requireWrite(ctx);
  await loadOcc(ctx, occurrenceId);
  const v = safetyCommunicationSchema.parse(raw);
  if (Date.parse(v.communicatedAt) > Date.now() + 5 * 60_000) throw invalid("A data da comunicação não pode ser futura.", { communicatedAt: "Data futura." });
  return db.$transaction(async (tx: Tx) => {
    const c = await tx.safetyCommunication.create({ data: { organizationId: ctx.organizationId, occurrenceId, ...v, communicatedAt: new Date(v.communicatedAt), createdById: ctx.userId } });
    await audit(tx, ctx, "safety_communication", c.id, "CREATE", { occurrenceId, ...v });
    return { id: c.id };
  });
}

export async function communicationsOf(occurrenceId: string) {
  const rows = await db.safetyCommunication.findMany({ where: { occurrenceId }, orderBy: { communicatedAt: "desc" } });
  const names = await userNames(rows.map((r) => r.createdById));
  return rows.map((c) => ({ id: c.id, communicatedAt: ts(c.communicatedAt), communicatedTo: c.communicatedTo, channel: c.channel, message: c.message, measuresTaken: c.measuresTaken, createdBy: names.get(c.createdById) ?? null, createdAt: ts(c.createdAt) }));
}

/** Situações marcadas como risco imediato, em destaque para quem pode agir (perfis de edição). */
export async function immediateRisks(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  if (!canWrite(ctx)) return [];
  const rows = await db.fieldOccurrence.findMany({
    where: { organizationId: ctx.organizationId, immediateRisk: true, status: "ACTIVE", record: { campaign: { projectId } } },
    include: { record: { select: { component: { select: { name: true, publicCode: true } }, campaign: { select: { code: true } } } }, safetyCommunications: { orderBy: { communicatedAt: "desc" }, take: 1 } },
    orderBy: { seq: "asc" },
  });
  return rows.map((o) => ({
    id: o.id, publicCode: o.publicCode, title: o.title, component: o.record.component, campaign: o.record.campaign.code, priority: o.currentPriority, deadline: day(o.priorityDeadline),
    lastCommunication: o.safetyCommunications[0] ? { at: ts(o.safetyCommunications[0].communicatedAt), to: o.safetyCommunications[0].communicatedTo } : null,
  }));
}
