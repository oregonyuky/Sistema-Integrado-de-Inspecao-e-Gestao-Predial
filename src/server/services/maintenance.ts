import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import {
  calendarQuery, maintenanceActivitySchema, maintenanceExecutionSchema, maintenancePlanSchema, maintenanceRevisionSchema, optText, toDate, voidSchema,
} from "../validation";
import { day, num, ts } from "../serializers";
import { readFile, safeFileName, saveFile, validateUpload } from "../storage";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { userNames } from "./campaigns";
import { addMonths, dueDates, frequencyText, isDueDate, stateOf, type CalendarState, type FrequencyUnit } from "@/lib/maintenance";

/**
 * MOD-09 — RF-103 a RF-114: plano de manutenção predial.
 * As atividades são editáveis; o calendário é calculado a partir da periodicidade; cada execução é registrada contra
 * uma data prevista da série, com evidências. "Publicar revisão" congela a lista de atividades (versão do plano).
 */

const today = () => new Date().toISOString().slice(0, 10);

async function loadPlan(ctx: Ctx, id: string, tx: Tx | typeof db = db) {
  ensureUuid(id, "Plano");
  const p = await tx.maintenancePlan.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Plano de manutenção");
  return p;
}
async function loadActivity(ctx: Ctx, id: string) {
  ensureUuid(id, "Atividade");
  const a = await db.maintenanceActivity.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { plan: true } });
  if (!a) throw notFound("Atividade");
  return a;
}
const ensureActivePlan = (p: { status: string }) => { if (p.status !== "ACTIVE") throw conflict("INACTIVE", "Plano desativado."); };

// ═════════════ Serialização ═════════════

const activityInclude = {
  system: { select: { id: true, name: true } },
  component: { select: { id: true, publicCode: true, name: true, typeId: true } },
  responsible: { select: { id: true, name: true, companyName: true } },
  documents: { include: { document: { select: { id: true, title: true, documentNumber: true, documentType: { select: { name: true } } } } } },
  norms: { include: { normSection: { select: { id: true, ref: true, title: true, edition: { select: { edition: true, norm: { select: { code: true } } } } } } } },
} satisfies Prisma.MaintenanceActivityInclude;
type ActivityRow = Prisma.MaintenanceActivityGetPayload<{ include: typeof activityInclude }>;

const normLabel = (n: ActivityRow["norms"][number]["normSection"]) => `${n.edition.norm.code}:${n.edition.edition} — ${n.ref} ${n.title}`;
function serActivity(a: ActivityRow) {
  return {
    id: a.id, publicCode: a.publicCode, title: a.title, maintenanceType: a.maintenanceType,
    target: a.systemId ? "SYSTEM" as const : "COMPONENT" as const, system: a.system, component: a.component,
    frequencyUnit: a.frequencyUnit, frequencyValue: a.frequencyValue, frequency: frequencyText(a.frequencyUnit as FrequencyUnit, a.frequencyValue), periodicityBasis: a.periodicityBasis,
    firstDueDate: day(a.firstDueDate)!, procedure: a.procedure, verification: a.verification, responsible: a.responsible, referenceNotes: a.referenceNotes,
    documents: a.documents.map((d) => ({ id: d.document.id, title: d.document.title, number: d.document.documentNumber, type: d.document.documentType.name })),
    norms: a.norms.map((n) => ({ id: n.normSection.id, label: normLabel(n.normSection) })),
    materials: a.materials, equipment: a.equipment, labor: a.labor, estimatedCost: num(a.estimatedCost), costBasis: a.costBasis, status: a.status, updatedAt: ts(a.updatedAt),
  };
}
type SerActivity = ReturnType<typeof serActivity>;

/** Conteúdo comparável da atividade (para a versão publicada e para saber se há alterações não publicadas). */
/** JSON com chaves ordenadas: o jsonb do PostgreSQL não preserva a ordem das chaves. */
const stable = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(stable).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(v ?? null);
const versionable = (a: SerActivity) => {
  const { updatedAt: _u, ...rest } = a;
  return rest;
};

// ═════════════ Planos ═════════════

export async function listMaintenancePlans(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.maintenancePlan.findMany({
    where: { organizationId: ctx.organizationId, projectId },
    include: { _count: { select: { activities: { where: { status: "ACTIVE" } } } }, revisions: { select: { version: true, createdAt: true }, orderBy: { version: "desc" }, take: 1 } },
    orderBy: { seq: "desc" },
  });
  const out = [];
  for (const p of rows) {
    const cal = await calendarOf(ctx, p, {});
    out.push({
      id: p.id, publicCode: p.publicCode, title: p.title, startDate: day(p.startDate), horizonMonths: p.horizonMonths, status: p.status,
      activities: p._count.activities, version: p.revisions[0]?.version ?? null, publishedAt: p.revisions[0] ? ts(p.revisions[0].createdAt) : null, summary: cal.summary,
    });
  }
  return out;
}

export async function createMaintenancePlan(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  await loadActiveProject(db, ctx, projectId);
  const v = maintenancePlanSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const p = await tx.maintenancePlan.create({ data: { organizationId: ctx.organizationId, projectId, ...v, startDate: toDate(v.startDate), createdById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "maintenance_plan", p.id, "CREATE", v);
    return { id: p.id, publicCode: p.publicCode };
  });
}

export async function updateMaintenancePlan(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadPlan(ctx, id); ensureActivePlan(cur);
  const v = maintenancePlanSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const u = await tx.maintenancePlan.update({ where: { id }, data: { ...v, startDate: toDate(v.startDate), updatedById: ctx.userId } });
    await audit(tx, ctx, "maintenance_plan", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

export async function setMaintenancePlanStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadPlan(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.maintenancePlan.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "maintenance_plan", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

export async function getMaintenancePlan(ctx: Ctx, id: string) {
  const p = await loadPlan(ctx, id);
  const [acts, revs] = await Promise.all([
    db.maintenanceActivity.findMany({ where: { planId: id }, include: activityInclude, orderBy: { seq: "asc" } }),
    db.maintenancePlanRevision.findMany({ where: { planId: id }, orderBy: { version: "desc" }, include: { campaign: { select: { code: true } }, intervention: { select: { name: true } } } }),
  ]);
  const activities = acts.map(serActivity);
  const names = await userNames([p.createdById, ...revs.map((r) => r.createdById)]);
  const published = revs[0] ? ((revs[0].snapshot as { activities: SerActivity[] }).activities ?? []) : null;
  const current = activities.filter((a) => a.status === "ACTIVE").map(versionable);
  const unpublished = published === null ? current.length > 0 : stable(current) !== stable(published);
  return {
    id: p.id, publicCode: p.publicCode, projectId: p.projectId, title: p.title, description: p.description, startDate: day(p.startDate), horizonMonths: p.horizonMonths,
    endDate: addMonths(day(p.startDate)!, p.horizonMonths), status: p.status, createdBy: names.get(p.createdById) ?? null, createdAt: ts(p.createdAt),
    activities, unpublishedChanges: unpublished,
    revisions: revs.map((r) => ({ id: r.id, version: r.version, source: r.source, campaign: r.campaign, intervention: r.intervention, reason: r.reason, sha256: r.snapshotSha256, by: names.get(r.createdById) ?? null, at: ts(r.createdAt) })),
  };
}

// ═════════════ Atividades (RF-103 a RF-110) ═════════════

/** Sistemas, componentes, responsáveis, documentos e normas que podem ser usados nas atividades do plano. */
export async function maintenanceOptions(ctx: Ctx, planId: string) {
  const p = await loadPlan(ctx, planId);
  const org = ctx.organizationId;
  const [systems, components, documents, norms, campaigns, interventions] = await Promise.all([
    db.projectSystem.findMany({ where: { organizationId: org, projectId: p.projectId, status: "ACTIVE" }, include: { system: { select: { id: true, name: true } } } }),
    db.component.findMany({ where: { organizationId: org, projectId: p.projectId, status: "ACTIVE" }, select: { id: true, publicCode: true, name: true }, orderBy: { name: "asc" } }),
    db.document.findMany({ where: { organizationId: org, projectId: p.projectId, status: "ACTIVE" }, select: { id: true, title: true, documentType: { select: { name: true, category: true } } }, orderBy: { title: "asc" } }),
    db.normSection.findMany({ where: { organizationId: org, status: "ACTIVE" }, select: { id: true, ref: true, title: true, edition: { select: { edition: true, norm: { select: { code: true } } } } }, orderBy: [{ ref: "asc" }], take: 500 }),
    db.inspectionCampaign.findMany({ where: { organizationId: org, projectId: p.projectId }, select: { id: true, code: true, title: true }, orderBy: { code: "asc" } }),
    db.intervention.findMany({ where: { organizationId: org, projectId: p.projectId }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    systems: systems.map((s) => s.system).sort((a, b) => a.name.localeCompare(b.name)), components,
    documents: documents.map((d) => ({ id: d.id, title: d.title, type: d.documentType.name, category: d.documentType.category })),
    norms: norms.map((n) => ({ id: n.id, label: `${n.edition.norm.code}:${n.edition.edition} — ${n.ref} ${n.title}` })), campaigns, interventions,
  };
}

async function checkActivityRefs(ctx: Ctx, projectId: string, v: ReturnType<typeof maintenanceActivitySchema.parse>) {
  const org = ctx.organizationId;
  if (v.target === "SYSTEM") {
    const s = await db.projectSystem.findFirst({ where: { organizationId: org, projectId, systemId: v.systemId!, status: "ACTIVE" } });
    if (!s) throw invalid("O sistema precisa estar selecionado no empreendimento.", { systemId: "Sistema não selecionado no empreendimento." });
  } else {
    const c = await db.component.findFirst({ where: { id: v.componentId!, organizationId: org, projectId, status: "ACTIVE" } });
    if (!c) throw invalid("Componente inexistente ou de outro empreendimento.", { componentId: "Componente inválido." });
  }
  const r = await db.projectResponsible.findFirst({ where: { id: v.responsibleId, organizationId: org, status: "ACTIVE" } });
  if (!r) throw invalid("Responsável inexistente ou inativo.", { responsibleId: "Responsável inválido." });
  const docs = await db.document.count({ where: { id: { in: v.documentIds }, organizationId: org, projectId } });
  if (docs !== new Set(v.documentIds).size) throw invalid("Há documentos de outro empreendimento.", { documentIds: "Documento inválido." });
  const ns = await db.normSection.count({ where: { id: { in: v.normSectionIds }, organizationId: org } });
  if (ns !== new Set(v.normSectionIds).size) throw invalid("Há seções de norma inválidas.", { normSectionIds: "Seção inválida." });
}

const activityData = (v: ReturnType<typeof maintenanceActivitySchema.parse>) => ({
  systemId: v.target === "SYSTEM" ? v.systemId : null, componentId: v.target === "COMPONENT" ? v.componentId : null, title: v.title, maintenanceType: v.maintenanceType,
  frequencyUnit: v.frequencyUnit, frequencyValue: v.frequencyUnit === "ONCE" ? null : v.frequencyValue, periodicityBasis: v.periodicityBasis, firstDueDate: toDate(v.firstDueDate),
  procedure: v.procedure, verification: v.verification, responsibleId: v.responsibleId, referenceNotes: v.referenceNotes, materials: v.materials, equipment: v.equipment,
  labor: v.labor, estimatedCost: v.estimatedCost, costBasis: v.costBasis,
});

async function writeLinks(tx: Tx, ctx: Ctx, activityId: string, v: ReturnType<typeof maintenanceActivitySchema.parse>) {
  await tx.maintenanceActivityDocument.deleteMany({ where: { activityId } });
  await tx.maintenanceActivityNorm.deleteMany({ where: { activityId } });
  const docIds = [...new Set(v.documentIds)]; const normIds = [...new Set(v.normSectionIds)];
  if (docIds.length) await tx.maintenanceActivityDocument.createMany({ data: docIds.map((documentId) => ({ organizationId: ctx.organizationId, activityId, documentId })) });
  if (normIds.length) await tx.maintenanceActivityNorm.createMany({ data: normIds.map((normSectionId) => ({ organizationId: ctx.organizationId, activityId, normSectionId })) });
}

export async function createActivity(ctx: Ctx, planId: string, raw: unknown) {
  requireWrite(ctx);
  const p = await loadPlan(ctx, planId); ensureActivePlan(p);
  const v = maintenanceActivitySchema.parse(raw);
  await checkActivityRefs(ctx, p.projectId, v);
  return db.$transaction(async (tx) => {
    const a = await tx.maintenanceActivity.create({ data: { organizationId: ctx.organizationId, planId, ...activityData(v), createdById: ctx.userId, updatedById: ctx.userId } });
    await writeLinks(tx, ctx, a.id, v);
    await audit(tx, ctx, "maintenance_activity", a.id, "CREATE", { planId, ...v });
    return { id: a.id, publicCode: a.publicCode };
  });
}

export async function updateActivity(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadActivity(ctx, id); ensureActivePlan(cur.plan);
  if (cur.status !== "ACTIVE") throw conflict("INACTIVE", "Atividade desativada.");
  const v = maintenanceActivitySchema.parse(raw);
  await checkActivityRefs(ctx, cur.plan.projectId, v);
  const before = await db.maintenanceActivity.findUniqueOrThrow({ where: { id }, include: { documents: true, norms: true } });
  return db.$transaction(async (tx) => {
    const u = await tx.maintenanceActivity.update({ where: { id }, data: { ...activityData(v), updatedById: ctx.userId } });
    await writeLinks(tx, ctx, id, v);
    const links: Record<string, unknown> = {};
    const bd = before.documents.map((d) => d.documentId).sort(); const bn = before.norms.map((n) => n.normSectionId).sort();
    if (JSON.stringify(bd) !== JSON.stringify([...new Set(v.documentIds)].sort())) links.documentIds = { from: bd, to: v.documentIds };
    if (JSON.stringify(bn) !== JSON.stringify([...new Set(v.normSectionIds)].sort())) links.normSectionIds = { from: bn, to: v.normSectionIds };
    await audit(tx, ctx, "maintenance_activity", id, "UPDATE", { ...diff(cur, u), ...links });
    return { id };
  });
}

export async function setActivityStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const a = await loadActivity(ctx, id); ensureActivePlan(a.plan);
  return db.$transaction(async (tx) => {
    await tx.maintenanceActivity.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "maintenance_activity", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

// ═════════════ Calendário e controle (RF-111, RF-113) ═════════════

type PlanRow = Awaited<ReturnType<typeof loadPlan>>;
/** O que o calendário precisa de cada atividade (vale para a atividade atual e para a da versão publicada). */
type CalActivity = {
  id: string; publicCode: string; title: string; maintenanceType: string; target: string; responsible: string;
  firstDueDate: string; frequencyUnit: string; frequencyValue: number | null; estimatedCost: number | null;
};
async function calendarOf(ctx: Ctx, p: PlanRow, raw: unknown) {
  const acts = await db.maintenanceActivity.findMany({ where: { planId: p.id, status: "ACTIVE" }, include: { system: { select: { name: true } }, component: { select: { publicCode: true, name: true } }, responsible: { select: { name: true } } }, orderBy: { seq: "asc" } });
  return buildCalendar(day(p.startDate)!, p.horizonMonths, acts.map((a) => ({
    id: a.id, publicCode: a.publicCode, title: a.title, maintenanceType: a.maintenanceType,
    target: a.system ? a.system.name : `${a.component!.publicCode} ${a.component!.name}`, responsible: a.responsible.name,
    firstDueDate: day(a.firstDueDate)!, frequencyUnit: a.frequencyUnit, frequencyValue: a.frequencyValue, estimatedCost: num(a.estimatedCost),
  })), raw);
}
async function buildCalendar(start: string, horizonMonths: number, acts: CalActivity[], raw: unknown) {
  const q = calendarQuery.parse(raw ?? {});
  const from = q.from ?? start; const to = q.to ?? addMonths(start, horizonMonths);
  const t = today();
  const execs = await db.maintenanceExecution.findMany({ where: { activityId: { in: acts.map((a) => a.id) }, status: "ACTIVE" }, include: { _count: { select: { evidences: true } } } });
  const execBy = new Map(execs.map((e) => [`${e.activityId}|${day(e.dueDate)}`, e]));
  const items: {
    activityId: string; activityCode: string; title: string; maintenanceType: string; target: string; responsible: string; dueDate: string; state: CalendarState;
    execution: { id: string; executedOn: string; executedBy: string; evidences: number; actualCost: number | null } | null; estimatedCost: number | null;
  }[] = [];
  for (const a of acts) {
    // Ocorrências atrasadas antes da janela também contam: o controle começa na data de início do plano.
    const lower = from < start ? from : start;
    for (const d of dueDates(a.firstDueDate, a.frequencyUnit as FrequencyUnit, a.frequencyValue, lower, to)) {
      const e = execBy.get(`${a.id}|${d}`);
      const state = stateOf(d, !!e, t);
      if (d < from && state !== "OVERDUE") continue;
      items.push({
        activityId: a.id, activityCode: a.publicCode, title: a.title, maintenanceType: a.maintenanceType,
        target: a.target, responsible: a.responsible, dueDate: d, state,
        execution: e ? { id: e.id, executedOn: day(e.executedOn)!, executedBy: e.executedBy, evidences: e._count.evidences, actualCost: num(e.actualCost) } : null, estimatedCost: a.estimatedCost,
      });
    }
  }
  items.sort((x, y) => x.dueDate.localeCompare(y.dueDate) || x.activityCode.localeCompare(y.activityCode));
  const count = (s: CalendarState) => items.filter((i) => i.state === s).length;
  const summary = {
    from, to, total: items.length, PLANNED: count("PLANNED"), PENDING: count("PENDING"), OVERDUE: count("OVERDUE"), DONE: count("DONE"),
    estimatedCost: Math.round(items.reduce((n, i) => n + (i.estimatedCost ?? 0), 0) * 100) / 100,
    actualCost: Math.round(items.reduce((n, i) => n + (i.execution?.actualCost ?? 0), 0) * 100) / 100,
  };
  return { summary, items: q.state ? items.filter((i) => i.state === q.state) : items };
}

/**
 * Versão publicada do plano (a mais recente), para o portal do cliente e para o programa "publicado".
 * As atividades vêm da cópia congelada; as execuções registradas contra elas são as reais.
 */
export type PublishedActivity = SerActivity;
export async function publishedPlan(ctx: Ctx, planId: string) {
  const p = await loadPlan(ctx, planId);
  const r = await db.maintenancePlanRevision.findFirst({ where: { planId, organizationId: ctx.organizationId }, orderBy: { version: "desc" } });
  if (!r || p.status !== "ACTIVE") return null;
  const snap = r.snapshot as { plan: { publicCode: string; title: string; description: string | null; startDate: string; horizonMonths: number }; activities: SerActivity[] };
  const activities = (snap.activities ?? []).map((a) => ({ ...a, status: "ACTIVE" as const }));
  return {
    plan: p, revision: { id: r.id, version: r.version, source: r.source, reason: r.reason, at: ts(r.createdAt) },
    title: snap.plan.title, description: snap.plan.description, startDate: snap.plan.startDate, horizonMonths: snap.plan.horizonMonths,
    endDate: addMonths(snap.plan.startDate, snap.plan.horizonMonths), activities,
    calendar: (raw: unknown) => buildCalendar(snap.plan.startDate, snap.plan.horizonMonths, activities.map((a) => ({
      id: a.id, publicCode: a.publicCode, title: a.title, maintenanceType: a.maintenanceType,
      target: a.system ? a.system.name : a.component ? `${a.component.publicCode} ${a.component.name}` : "—", responsible: a.responsible?.name ?? "—",
      firstDueDate: a.firstDueDate, frequencyUnit: a.frequencyUnit, frequencyValue: a.frequencyValue, estimatedCost: a.estimatedCost,
    })), raw),
  };
}

export async function maintenanceCalendar(ctx: Ctx, planId: string, raw: unknown) {
  return calendarOf(ctx, await loadPlan(ctx, planId), raw);
}

// ═════════════ Execuções e evidências (RF-112) ═════════════

export async function recordExecution(ctx: Ctx, activityId: string, raw: unknown) {
  requireWrite(ctx);
  const a = await loadActivity(ctx, activityId); ensureActivePlan(a.plan);
  if (a.status !== "ACTIVE") throw conflict("INACTIVE", "Atividade desativada.");
  const v = maintenanceExecutionSchema.parse(raw);
  if (!isDueDate(day(a.firstDueDate)!, a.frequencyUnit as FrequencyUnit, a.frequencyValue, v.dueDate))
    throw invalid("A data prevista não faz parte do calendário desta atividade.", { dueDate: "Data fora da periodicidade." });
  if (v.executedOn > today()) throw invalid("A data de execução não pode ser futura.", { executedOn: "Data futura." });
  const dup = await db.maintenanceExecution.findFirst({ where: { activityId, dueDate: toDate(v.dueDate), status: "ACTIVE" } });
  if (dup) throw conflict("ALREADY_DONE", "Esta data prevista já tem execução registrada.");
  return db.$transaction(async (tx) => {
    const e = await tx.maintenanceExecution.create({ data: { organizationId: ctx.organizationId, activityId, ...v, dueDate: toDate(v.dueDate), executedOn: toDate(v.executedOn), createdById: ctx.userId } });
    await audit(tx, ctx, "maintenance_activity", activityId, "EXECUTION", { executionId: e.id, ...v });
    return { id: e.id };
  });
}

export async function voidExecution(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(id, "Execução");
  const e = await db.maintenanceExecution.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!e) throw notFound("Execução");
  if (e.status !== "ACTIVE") throw conflict("VOID", "Execução já anulada.");
  const v = voidSchema.parse(raw);
  return db.$transaction(async (tx) => {
    await tx.maintenanceExecution.update({ where: { id }, data: { status: "INACTIVE", voidReason: v.reason } });
    await audit(tx, ctx, "maintenance_activity", e.activityId, "EXECUTION_VOID", { executionId: id, reason: v.reason });
    return { id };
  });
}

export async function getActivity(ctx: Ctx, id: string) {
  await loadActivity(ctx, id);
  const a = await db.maintenanceActivity.findUniqueOrThrow({ where: { id }, include: activityInclude });
  const execs = await db.maintenanceExecution.findMany({ where: { activityId: id }, include: { evidences: { orderBy: { createdAt: "asc" } } }, orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }] });
  const hist = await db.auditLog.findMany({ where: { organizationId: ctx.organizationId, entityType: "maintenance_activity", entityId: id }, orderBy: { createdAt: "desc" }, take: 200 });
  const names = await userNames([...execs.flatMap((e) => [e.createdById, ...e.evidences.map((v) => v.createdById)]), ...hist.map((h) => h.userId)]);
  return {
    ...serActivity(a), planId: a.planId,
    executions: execs.map((e) => ({
      id: e.id, dueDate: day(e.dueDate), executedOn: day(e.executedOn), executedBy: e.executedBy, notes: e.notes, actualCost: num(e.actualCost), status: e.status, voidReason: e.voidReason,
      by: names.get(e.createdById) ?? null, at: ts(e.createdAt),
      evidences: e.evidences.map((v) => ({ id: v.id, description: v.description, fileName: v.fileName, mimeType: v.mimeType, sizeBytes: v.sizeBytes, hasFile: !!v.storageKey, by: names.get(v.createdById) ?? null, at: ts(v.createdAt) })),
    })),
    history: hist.map((h) => ({ id: h.id, at: ts(h.createdAt), by: h.userId ? names.get(h.userId) ?? null : null, action: h.action, changes: h.changes })),
  };
}

export async function addMaintenanceEvidence(ctx: Ctx, executionId: string, rawDescription: unknown, file: { name: string; type: string; data: Buffer } | null) {
  requireWrite(ctx);
  ensureUuid(executionId, "Execução");
  const e = await db.maintenanceExecution.findFirst({ where: { id: executionId, organizationId: ctx.organizationId } });
  if (!e) throw notFound("Execução");
  if (e.status !== "ACTIVE") throw conflict("VOID", "Execução anulada.");
  const description = optText(2000).parse(rawDescription ?? null);
  if (!description) throw invalid("Descreva a evidência.", { description: "Campo obrigatório." });
  let f: Pick<Prisma.MaintenanceEvidenceUncheckedCreateInput, "fileName" | "mimeType" | "sizeBytes" | "sha256" | "storageKey"> = {};
  if (file) {
    const { mime } = validateUpload(file.name, file.type, file.data);
    const key = await saveFile(ctx.organizationId, `maintenance/${executionId}`, file.data);
    f = { fileName: safeFileName(file.name), mimeType: mime, sizeBytes: file.data.length, sha256: crypto.createHash("sha256").update(file.data).digest("hex"), storageKey: key };
  }
  return db.$transaction(async (tx) => {
    const ev = await tx.maintenanceEvidence.create({ data: { organizationId: ctx.organizationId, executionId, description, ...f, createdById: ctx.userId } });
    await audit(tx, ctx, "maintenance_activity", e.activityId, "EVIDENCE_ADD", { executionId, evidenceId: ev.id, description, fileName: f.fileName ?? null });
    return { id: ev.id };
  });
}

export async function getMaintenanceEvidenceFile(ctx: Ctx, id: string) {
  ensureUuid(id, "Evidência");
  const e = await db.maintenanceEvidence.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!e || !e.storageKey) throw notFound("Arquivo");
  return { data: await readFile(e.storageKey), mimeType: e.mimeType!, fileName: e.fileName! };
}

// ═════════════ Versões do plano (RF-114) ═════════════

export async function publishRevision(ctx: Ctx, planId: string, raw: unknown) {
  requireWrite(ctx);
  const p = await loadPlan(ctx, planId); ensureActivePlan(p);
  const v = maintenanceRevisionSchema.parse(raw);
  const org = ctx.organizationId;
  if (v.source === "INSPECTION" && !v.campaignId) throw invalid("Indique a campanha de inspeção que motivou a revisão.", { campaignId: "Selecione a campanha." });
  if (v.source === "INTERVENTION" && !v.interventionId) throw invalid("Indique a intervenção que motivou a revisão.", { interventionId: "Selecione a intervenção." });
  if (v.campaignId && !(await db.inspectionCampaign.findFirst({ where: { id: v.campaignId, organizationId: org, projectId: p.projectId } }))) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
  if (v.interventionId && !(await db.intervention.findFirst({ where: { id: v.interventionId, organizationId: org, projectId: p.projectId } }))) throw invalid("Intervenção de outro empreendimento.", { interventionId: "Intervenção inválida." });
  const cur = await getMaintenancePlan(ctx, planId);
  const active = cur.activities.filter((a) => a.status === "ACTIVE");
  if (!active.length) throw conflict("EMPTY", "Cadastre ao menos uma atividade antes de publicar.");
  if (cur.revisions.length && !cur.unpublishedChanges) throw conflict("NO_CHANGES", "Não há alterações desde a última versão publicada.");
  const snapshot = { plan: { publicCode: p.publicCode, title: p.title, description: p.description, startDate: day(p.startDate), horizonMonths: p.horizonMonths }, activities: active.map(versionable) };
  const json = JSON.stringify(snapshot);
  const sha = crypto.createHash("sha256").update(json).digest("hex");
  const version = (cur.revisions[0]?.version ?? 0) + 1;
  return db.$transaction(async (tx) => {
    const r = await tx.maintenancePlanRevision.create({ data: { organizationId: org, planId, version, source: v.source, campaignId: v.campaignId, interventionId: v.interventionId, reason: v.reason, snapshot: JSON.parse(json), snapshotSha256: sha, createdById: ctx.userId } });
    await audit(tx, ctx, "maintenance_plan", planId, "PUBLISH", { version, source: v.source, reason: v.reason, sha256: sha });
    return { id: r.id, version };
  });
}

/** Programa de Manutenção Predial (NBR 5674) em PDF ou DOCX, montado a partir do plano e dos registros atuais. */
export async function exportMaintenancePlan(ctx: Ctx, id: string, format: string, opts?: { published?: boolean }) {
  if (format !== "pdf" && format !== "docx") throw invalid("Formato inválido: use pdf ou docx.");
  await loadPlan(ctx, id);
  const { maintenanceProgramBlocks } = await import("../report/maintenance-doc");
  const { renderBlocksDocx, renderBlocksPdf } = await import("../report/render");
  const d = await maintenanceProgramBlocks(ctx, id, opts);
  const docOpts = {
    title: `${d.code} — Programa de Manutenção Predial`, author: d.author, subject: "Programa de manutenção predial (ABNT NBR 5674)",
    footer: `${d.code} — Programa de Manutenção — Revisão ${String(d.version).padStart(2, "0")}${d.unpublished ? " (conteúdo atual, não publicado)" : ""}`, draft: false, coverHeading: "PROGRAMA DE MANUTENÇÃO PREDIAL",
  };
  const data = format === "pdf" ? await renderBlocksPdf(d.blocks, docOpts) : await renderBlocksDocx(d.blocks, docOpts);
  const name = `${d.code}-programa-manutencao-rev${String(d.version).padStart(2, "0")}.${format}`;
  return { data, name, mime: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function getPlanRevision(ctx: Ctx, id: string) {
  ensureUuid(id, "Versão");
  const r = await db.maintenancePlanRevision.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r) throw notFound("Versão do plano");
  return { id: r.id, version: r.version, source: r.source, reason: r.reason, sha256: r.snapshotSha256, at: ts(r.createdAt), snapshot: r.snapshot as { plan: unknown; activities: SerActivity[] } };
}
