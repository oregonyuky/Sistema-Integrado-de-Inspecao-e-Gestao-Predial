import type { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { canWrite, requireAdmin, requireWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import { hashPassword } from "../auth/password";
import { optText, reqText, toDate, userCreateSchema, userUpdateSchema, isoDate, optIsoDate, uuid } from "../validation";
import { day, ts } from "../serializers";
import { ensureUuid, loadProject } from "./common";
import { userNames } from "./campaigns";
import { canAccessProject, requirePermission } from "../access";
import {
  DEFAULT_MATRIX, MODULES, OPERATIONS, PROFILES, RESTRICTED_BY_DEFAULT, allows, effectivePermissions, roleFor, type Module, type Operation, type Profile,
} from "@/lib/permissions";

/**
 * MOD-14 — RF-151 a RF-159: usuários e perfis, permissões por módulo/operação/empreendimento, tarefas,
 * notificações internas, aprovação de publicação ao cliente e consulta da auditoria.
 */

// ═════════════ Usuários (RF-151, RF-152, RF-158) ═════════════

const serUser = (u: User, projects: string[] = []) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, profile: u.profile, readOnly: u.role === "VIEWER" && u.profile !== "CLIENT", status: u.status,
  technicalReviewer: u.technicalReviewer, professionalRegistry: u.professionalRegistry, allProjects: u.allProjects, projectIds: projects,
  lastLoginAt: u.lastLoginAt ? ts(u.lastLoginAt) : null, createdAt: ts(u.createdAt),
});

type UserInput = z.infer<typeof userUpdateSchema>;
function resolveProfile(v: UserInput) {
  const profile: Profile = v.profile ?? (v.role === "ADMIN" ? "ADMINISTRATOR" : "ENGINEER");
  const role = v.profile ? roleFor(profile, v.readOnly) : v.role!;
  if (!v.profile && (role === "ADMIN") !== (profile === "ADMINISTRATOR")) throw invalid("Perfil e papel incoerentes.", { profile: "Perfil incoerente." });
  const technicalReviewer = profile === "REVIEWER" ? true : profile === "CLIENT" ? false : v.technicalReviewer;
  const allProjects = profile === "ADMINISTRATOR" ? true : v.allProjects ?? !RESTRICTED_BY_DEFAULT.includes(profile);
  return { profile, role, technicalReviewer, allProjects };
}

async function checkProjects(ctx: Ctx, ids: string[]) {
  const n = await db.project.count({ where: { id: { in: ids }, organizationId: ctx.organizationId } });
  if (n !== new Set(ids).size) throw invalid("Há empreendimentos de outra organização.", { projectIds: "Empreendimento inválido." });
}

async function writeMemberships(tx: Tx, ctx: Ctx, userId: string, ids: string[]) {
  const cur = (await tx.projectMembership.findMany({ where: { userId } })).map((m) => m.projectId);
  const want = [...new Set(ids)];
  const add = want.filter((x) => !cur.includes(x)); const remove = cur.filter((x) => !want.includes(x));
  if (remove.length) await tx.projectMembership.deleteMany({ where: { userId, projectId: { in: remove } } });
  if (add.length) await tx.projectMembership.createMany({ data: add.map((projectId) => ({ organizationId: ctx.organizationId, projectId, userId, createdById: ctx.userId })) });
  return { added: add, removed: remove };
}

export async function adminListUsers(ctx: Ctx) {
  requireAdmin(ctx);
  const rows = await db.user.findMany({ where: { organizationId: ctx.organizationId }, include: { projectAccess: { select: { projectId: true } } }, orderBy: [{ status: "asc" }, { name: "asc" }] });
  return rows.map((u) => serUser(u, u.projectAccess.map((m) => m.projectId)));
}

export async function adminCreateUser(ctx: Ctx, raw: unknown) {
  requireAdmin(ctx);
  const v = userCreateSchema.parse(raw);
  if (await db.user.findUnique({ where: { email: v.email } })) throw conflict("DUPLICATE", "Já existe um usuário com este e-mail.", { fields: { email: "E-mail já cadastrado." } });
  const r = resolveProfile(v);
  const projectIds = r.allProjects ? [] : v.projectIds ?? [];
  await checkProjects(ctx, projectIds);
  const passwordHash = await hashPassword(v.password);
  return db.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { organizationId: ctx.organizationId, name: v.name, email: v.email, passwordHash, professionalRegistry: v.professionalRegistry, ...r } });
    await writeMemberships(tx, ctx, u.id, projectIds);
    await audit(tx, ctx, "user", u.id, "CREATE", { name: v.name, email: v.email, ...r, professionalRegistry: v.professionalRegistry, projectIds });
    return serUser(u, projectIds);
  });
}

export async function adminUpdateUser(ctx: Ctx, id: string, raw: unknown) {
  requireAdmin(ctx);
  ensureUuid(id, "Usuário");
  const cur = await db.user.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { projectAccess: true } });
  if (!cur) throw notFound("Usuário");
  const v = userUpdateSchema.parse(raw);
  const r = resolveProfile(v);
  if (id === ctx.userId && r.profile !== "ADMINISTRATOR") throw conflict("SELF", "Você não pode remover o próprio perfil de administrador.");
  const projectIds = r.allProjects ? [] : v.projectIds ?? cur.projectAccess.map((m) => m.projectId);
  await checkProjects(ctx, projectIds);
  return db.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id }, data: { name: v.name, professionalRegistry: v.professionalRegistry, ...r } });
    const m = await writeMemberships(tx, ctx, id, projectIds);
    await audit(tx, ctx, "user", id, "UPDATE", { ...diff(serUser(cur), serUser(u)), ...(m.added.length || m.removed.length ? { projectAccess: m } : {}) });
    return serUser(u, projectIds);
  });
}

export async function adminSetUserStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireAdmin(ctx);
  ensureUuid(id, "Usuário");
  if (id === ctx.userId) throw conflict("SELF", "Você não pode desativar o próprio usuário.");
  const cur = await db.user.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!cur) throw notFound("Usuário");
  return db.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "user", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serUser(u);
  });
}

// ═════════════ Matriz de permissões (RF-153) ═════════════

export async function permissionMatrix(ctx: Ctx) {
  requireAdmin(ctx);
  const overrides = await db.profilePermission.findMany({ where: { organizationId: ctx.organizationId } });
  return {
    modules: MODULES, operations: OPERATIONS, profiles: PROFILES,
    matrix: Object.fromEntries(PROFILES.map((p) => [p, effectivePermissions(p, p === "ADMINISTRATOR" ? "ADMIN" : p === "CLIENT" ? "VIEWER" : "EDITOR", overrides.filter((o) => o.profile === p))])),
    defaults: DEFAULT_MATRIX,
    overrides: overrides.map((o) => ({ profile: o.profile, module: o.module, operation: o.operation, allowed: o.allowed })),
  };
}

const permSchema = z.object({
  profile: z.enum(["ENGINEER", "INSPECTOR", "REVIEWER", "CLIENT"], { errorMap: () => ({ message: "O perfil Administrador não é configurável." }) }),
  module: z.enum(MODULES), operation: z.enum(OPERATIONS), allowed: z.boolean(),
});

/** Liga ou desliga uma operação de um módulo para um perfil. Voltar ao padrão remove o ajuste. */
export async function setPermission(ctx: Ctx, raw: unknown) {
  requireAdmin(ctx);
  const v = permSchema.parse(raw);
  if (v.profile === "CLIENT" && v.module !== "PORTAL" && v.allowed) throw invalid("O cliente acessa somente o portal.", { module: "Módulo interno." });
  const isDefault = DEFAULT_MATRIX[v.profile][v.module].includes(v.operation) === v.allowed;
  const key = { organizationId_profile_module_operation: { organizationId: ctx.organizationId, profile: v.profile, module: v.module, operation: v.operation } };
  return db.$transaction(async (tx) => {
    const before = await tx.profilePermission.findUnique({ where: key });
    if (isDefault) { if (before) await tx.profilePermission.delete({ where: key }); }
    else await tx.profilePermission.upsert({ where: key, update: { allowed: v.allowed, updatedById: ctx.userId }, create: { organizationId: ctx.organizationId, ...v, updatedById: ctx.userId } });
    await audit(tx, ctx, "profile_permission", ctx.organizationId, "UPDATE", { profile: v.profile, module: v.module, operation: v.operation, allowed: { from: before ? before.allowed : !v.allowed, to: v.allowed } });
    return { ok: true };
  });
}

// ═════════════ Notificações internas (RF-159) ═════════════

export async function notify(tx: Tx | typeof db, organizationId: string, userIds: string[], n: { kind: string; title: string; body?: string | null; link?: string | null }) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  await tx.notification.createMany({ data: ids.map((userId) => ({ organizationId, userId, kind: n.kind, title: n.title, body: n.body ?? null, link: n.link ?? null })) });
}

/** Usuários ativos que têm a permissão e enxergam o empreendimento. */
export async function usersWith(organizationId: string, module: Module, op: Operation, projectId: string | null, exclude: string[] = []) {
  const [users, overrides] = await Promise.all([
    db.user.findMany({ where: { organizationId, status: "ACTIVE", id: { notIn: exclude } }, include: { projectAccess: { select: { projectId: true } } } }),
    db.profilePermission.findMany({ where: { organizationId } }),
  ]);
  return users.filter((u) => {
    const p = effectivePermissions(u.profile, u.role, overrides.filter((o) => o.profile === u.profile), u.technicalReviewer);
    if (!allows(p, module, op)) return false;
    return !projectId || u.allProjects || u.profile === "ADMINISTRATOR" || u.projectAccess.some((m) => m.projectId === projectId);
  }).map((u) => u.id);
}

export async function listNotifications(ctx: Ctx, onlyUnread = false) {
  const rows = await db.notification.findMany({ where: { userId: ctx.userId, organizationId: ctx.organizationId, ...(onlyUnread ? { readAt: null } : {}) }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = await db.notification.count({ where: { userId: ctx.userId, readAt: null } });
  return { unread, items: rows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, read: !!n.readAt, at: ts(n.createdAt) })) };
}

export async function markNotificationsRead(ctx: Ctx, ids: string[] | "ALL") {
  await db.notification.updateMany({ where: { userId: ctx.userId, readAt: null, ...(ids === "ALL" ? {} : { id: { in: ids } }) }, data: { readAt: new Date() } });
  return { ok: true };
}

/**
 * RF-159: pendências e prazos do usuário, calculados na hora: tarefas abertas (atrasadas ou vencendo em 7 dias),
 * validações que aguardam um revisor, publicações aguardando aprovação e ações vencidas nos empreendimentos visíveis.
 */
export async function myPending(ctx: Ctx) {
  const org = ctx.organizationId; const t = new Date().toISOString().slice(0, 10); const soon = day(new Date(Date.now() + 7 * 864e5))!;
  const scope = ctx.projectScope ? { in: ctx.projectScope } : undefined;
  const occProject = scope ? { record: { campaign: { projectId: scope } } } : {};
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { technicalReviewer: true } });
  const reviewer = !!me?.technicalReviewer && canWrite(ctx);
  const [tasks, prios, diags, acts, pubs, overdue] = await Promise.all([
    db.taskAssignment.findMany({ where: { organizationId: org, assigneeId: ctx.userId, taskStatus: "OPEN" }, include: { project: { select: { name: true } } }, orderBy: [{ dueDate: "asc" }] }),
    reviewer ? db.priorityAssessment.count({ where: { organizationId: org, assessmentStatus: "PROPOSED", occurrence: occProject } }) : 0,
    reviewer ? db.occurrenceDiagnosis.count({ where: { organizationId: org, diagnosisStatus: "IN_REVIEW", submittedById: { not: ctx.userId }, occurrence: occProject } }) : 0,
    reviewer ? db.actionItem.count({ where: { organizationId: org, status: "ACTIVE", validationStatus: "REQUESTED", plan: scope ? { projectId: scope } : {} } }) : 0,
    allows(ctx.permissions, "PORTAL", "PUBLISH") && (ctx.permissions || ctx.role === "ADMIN") ? db.publication.count({ where: { organizationId: org, state: "REQUESTED", requestedById: { not: ctx.userId }, ...(scope ? { projectId: scope } : {}) } }) : 0,
    canWrite(ctx) ? db.actionItem.count({ where: { organizationId: org, status: "ACTIVE", executionStatus: { not: "DONE" }, dueDate: { lt: toDate(t) }, plan: { status: "ACTIVE", ...(scope ? { projectId: scope } : {}) } } }) : 0,
  ]);
  const items = [
    ...tasks.map((x) => ({ kind: "TASK", title: `${x.publicCode} ${x.title}`, detail: `${x.project.name}${x.dueDate ? ` · prazo ${day(x.dueDate)}` : ""}`, due: day(x.dueDate), late: !!x.dueDate && day(x.dueDate)! < t, soon: !!x.dueDate && day(x.dueDate)! >= t && day(x.dueDate)! <= soon, link: "/tarefas" })),
    ...(prios ? [{ kind: "PRIORITY", title: `${prios} prioridade(s) aguardando validação`, detail: "Ocorrências com proposta de P1/P2/P3", due: null, late: false, soon: false, link: "/pendencias" }] : []),
    ...(diags ? [{ kind: "DIAGNOSIS", title: `${diags} diagnóstico(s) aguardando validação`, detail: "Enviados por outros profissionais", due: null, late: false, soon: false, link: "/pendencias" }] : []),
    ...(acts ? [{ kind: "ACTION_VALIDATION", title: `${acts} ação(ões) aguardando validação da execução`, detail: "Plano de ação", due: null, late: false, soon: false, link: "/pendencias" }] : []),
    ...(pubs ? [{ kind: "PUBLICATION", title: `${pubs} publicação(ões) aguardando aprovação`, detail: "Informações para o portal do cliente", due: null, late: false, soon: false, link: "/publicacoes" }] : []),
    ...(overdue ? [{ kind: "ACTION_OVERDUE", title: `${overdue} ação(ões) do plano com prazo vencido`, detail: "Nos empreendimentos que você acessa", due: null, late: true, soon: false, link: "/pendencias" }] : []),
  ];
  return { count: items.length, items };
}

// ═════════════ Tarefas (RF-154) ═════════════

const taskSchema = z.object({
  projectId: uuid, campaignId: z.string().uuid().nullish().or(z.literal("")).transform((v) => (v ? v : null)), assigneeId: uuid,
  kind: z.enum(["INSPECTION", "ANALYSIS", "REVIEW", "OTHER"], { errorMap: () => ({ message: "Selecione o tipo." }) }),
  title: reqText(200), description: optText(4000), dueDate: optIsoDate,
});
const KIND_PERMISSION: Record<string, [Module, Operation] | null> = { INSPECTION: ["CAMPO", "EDIT"], ANALYSIS: ["ANALISE", "EDIT"], REVIEW: ["ANALISE", "VALIDATE"], OTHER: null };
export const taskKindLabels = { INSPECTION: "Inspeção em campo", ANALYSIS: "Análise técnica", REVIEW: "Revisão / validação", OTHER: "Outra" } as const;

const serTask = (x: Prisma.TaskAssignmentGetPayload<{ include: { project: { select: { id: true; name: true } }; campaign: { select: { id: true; code: true } } } }>, names: Map<string, string>) => {
  const t = new Date().toISOString().slice(0, 10);
  return {
    id: x.id, publicCode: x.publicCode, kind: x.kind, title: x.title, description: x.description, project: x.project, campaign: x.campaign, assigneeId: x.assigneeId,
    assignee: names.get(x.assigneeId) ?? null, dueDate: day(x.dueDate), status: x.taskStatus, overdue: x.taskStatus === "OPEN" && !!x.dueDate && day(x.dueDate)! < t,
    completionNote: x.completionNote, completedAt: x.completedAt ? ts(x.completedAt) : null, createdBy: names.get(x.createdById) ?? null, createdAt: ts(x.createdAt),
  };
};

export async function listTasks(ctx: Ctx, raw: unknown) {
  const q = z.object({ scope: z.enum(["MINE", "CREATED", "ALL"]).catch("MINE"), status: z.enum(["OPEN", "DONE", "CANCELLED", "ANY"]).catch("OPEN"), projectId: uuid.optional().catch(undefined) }).parse(raw ?? {});
  if (q.scope === "ALL" && !canWrite(ctx)) throw forbidden("Somente perfis de edição veem as tarefas de todos.");
  const rows = await db.taskAssignment.findMany({
    where: {
      organizationId: ctx.organizationId, ...(q.status === "ANY" ? {} : { taskStatus: q.status }), ...(q.projectId ? { projectId: q.projectId } : {}),
      ...(q.scope === "MINE" ? { assigneeId: ctx.userId } : q.scope === "CREATED" ? { createdById: ctx.userId } : {}),
      ...(ctx.projectScope ? { projectId: { in: q.projectId ? ctx.projectScope.filter((p) => p === q.projectId) : ctx.projectScope } } : {}),
    },
    include: { project: { select: { id: true, name: true } }, campaign: { select: { id: true, code: true } } }, orderBy: [{ taskStatus: "asc" }, { dueDate: "asc" }, { seq: "asc" }],
  });
  const names = await userNames(rows.flatMap((x) => [x.assigneeId, x.createdById]));
  return rows.map((x) => serTask(x, names));
}

/** Pessoas que podem receber tarefa no empreendimento (com acesso e com a permissão do tipo de tarefa). */
export async function assignableUsers(ctx: Ctx, projectId: string, kind: string) {
  requireWrite(ctx);
  await loadProject(db, ctx, projectId);
  const perm = KIND_PERMISSION[kind] ?? null;
  const ids = perm ? await usersWith(ctx.organizationId, perm[0], perm[1], projectId) : await usersWith(ctx.organizationId, "TAREFAS", "VIEW", projectId);
  const users = await db.user.findMany({ where: { id: { in: ids }, profile: { not: "CLIENT" } }, select: { id: true, name: true, profile: true }, orderBy: { name: "asc" } });
  return users;
}

export async function createTask(ctx: Ctx, raw: unknown) {
  requireWrite(ctx);
  const v = taskSchema.parse(raw);
  await loadProject(db, ctx, v.projectId);
  if (v.campaignId && !(await db.inspectionCampaign.findFirst({ where: { id: v.campaignId, organizationId: ctx.organizationId, projectId: v.projectId } }))) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
  const allowed = await assignableUsers(ctx, v.projectId, v.kind);
  if (!allowed.some((u) => u.id === v.assigneeId)) throw invalid("Este usuário não tem acesso ao empreendimento ou permissão para este tipo de tarefa.", { assigneeId: "Usuário não autorizado." });
  return db.$transaction(async (tx) => {
    const x = await tx.taskAssignment.create({ data: { organizationId: ctx.organizationId, ...v, dueDate: v.dueDate ? toDate(v.dueDate) : null, createdById: ctx.userId } });
    await audit(tx, ctx, "task", x.id, "CREATE", v);
    await notify(tx, ctx.organizationId, [v.assigneeId], { kind: "TASK", title: `Nova tarefa: ${v.title}`, body: v.dueDate ? `Prazo: ${v.dueDate.split("-").reverse().join("/")}` : null, link: "/tarefas" });
    return { id: x.id, publicCode: x.publicCode };
  });
}

export async function setTaskStatus(ctx: Ctx, id: string, raw: unknown) {
  ensureUuid(id, "Tarefa");
  const x = await db.taskAssignment.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!x || !canAccessProject(ctx, x.projectId)) throw notFound("Tarefa");
  const v = z.object({ status: z.enum(["OPEN", "DONE", "CANCELLED"]), note: optText(2000) }).parse(raw);
  const mine = x.assigneeId === ctx.userId;
  if (v.status === "CANCELLED" && x.createdById !== ctx.userId && ctx.role !== "ADMIN") throw forbidden("Só quem criou a tarefa (ou o administrador) pode cancelá-la.");
  if (v.status !== "CANCELLED" && !mine && x.createdById !== ctx.userId && ctx.role !== "ADMIN") throw forbidden("Só o responsável ou quem criou a tarefa pode alterá-la.");
  if (v.status === x.taskStatus) throw conflict("SAME", "A tarefa já está nessa situação.");
  return db.$transaction(async (tx) => {
    await tx.taskAssignment.update({ where: { id }, data: { taskStatus: v.status, completionNote: v.note, completedAt: v.status === "OPEN" ? null : new Date() } });
    await audit(tx, ctx, "task", id, "STATUS", { taskStatus: { from: x.taskStatus, to: v.status }, note: v.note });
    if (!mine) await notify(tx, ctx.organizationId, [x.assigneeId], { kind: "TASK", title: `Tarefa ${x.publicCode} ${v.status === "CANCELLED" ? "cancelada" : v.status === "DONE" ? "concluída" : "reaberta"}`, link: "/tarefas" });
    else if (x.createdById !== ctx.userId) await notify(tx, ctx.organizationId, [x.createdById], { kind: "TASK", title: `Tarefa ${x.publicCode} ${v.status === "DONE" ? "concluída" : "reaberta"} pelo responsável`, body: v.note, link: "/tarefas" });
    return { id };
  });
}

// ═════════════ Publicação ao cliente (RF-157) ═════════════

const pubEntity = z.enum(["OCCURRENCE", "PHOTO", "ACTION", "REPORT_REVISION"]);
export const publicationEntityLabels = { OCCURRENCE: "Ocorrência", PHOTO: "Foto", ACTION: "Ação do plano", REPORT_REVISION: "Laudo emitido" } as const;

/** Empreendimento e descrição da entidade; laudo só emitido, foto só ligada a ocorrência ativa. */
async function entityInfo(ctx: Ctx, type: z.infer<typeof pubEntity>, id: string) {
  const org = ctx.organizationId;
  if (type === "OCCURRENCE") {
    const o = await db.fieldOccurrence.findFirst({ where: { id, organizationId: org }, include: { record: { select: { campaign: { select: { projectId: true } } } } } });
    if (!o || o.status !== "ACTIVE") throw notFound("Ocorrência");
    return { projectId: o.record.campaign.projectId, label: `${o.publicCode} ${o.title}`, link: `/empreendimentos/${o.record.campaign.projectId}/ocorrencias/${o.id}` };
  }
  if (type === "PHOTO") {
    const p = await db.fieldPhoto.findFirst({ where: { id, organizationId: org }, include: { occurrence: { select: { id: true, publicCode: true } }, record: { select: { campaign: { select: { projectId: true } } } } } });
    if (!p || p.status !== "ACTIVE") throw notFound("Foto");
    if (!p.occurrence) throw invalid("Só fotos ligadas a uma ocorrência podem ser publicadas.");
    return { projectId: p.record.campaign.projectId, label: `Foto de ${p.occurrence.publicCode}${p.caption ? ` — ${p.caption}` : ""}`, link: `/empreendimentos/${p.record.campaign.projectId}/ocorrencias/${p.occurrence.id}` };
  }
  if (type === "ACTION") {
    const a = await db.actionItem.findFirst({ where: { id, organizationId: org }, include: { plan: { select: { projectId: true } } } });
    if (!a || a.status !== "ACTIVE") throw notFound("Ação");
    return { projectId: a.plan.projectId, label: `${a.publicCode} ${a.title}`, link: `/empreendimentos/${a.plan.projectId}/acoes/${a.id}` };
  }
  const r = await db.reportRevision.findFirst({ where: { id, organizationId: org }, include: { report: true } });
  if (!r) throw notFound("Revisão do laudo");
  if (r.state !== "ISSUED") throw invalid("Só a revisão emitida e vigente do laudo pode ser publicada.");
  return { projectId: r.report.projectId, label: `${r.report.publicCode} rev. ${r.revision}`, link: `/empreendimentos/${r.report.projectId}/laudos/${r.report.id}` };
}

export async function publicationState(ctx: Ctx, type: string, id: string) {
  const t = pubEntity.parse(type); ensureUuid(id);
  const rows = await db.publication.findMany({ where: { organizationId: ctx.organizationId, entityType: t, entityId: id }, orderBy: { requestedAt: "desc" } });
  if (rows[0] && !canAccessProject(ctx, rows[0].projectId)) throw notFound("Registro");
  const names = await userNames(rows.flatMap((r) => [r.requestedById, r.decidedById, r.withdrawnById]));
  return rows.map((r) => serPub(r, names));
}

const serPub = (r: Prisma.PublicationGetPayload<object>, names: Map<string, string>) => ({
  id: r.id, projectId: r.projectId, entityType: r.entityType, entityId: r.entityId, state: r.state, requestNote: r.requestNote, requestedBy: names.get(r.requestedById) ?? null, requestedById: r.requestedById,
  requestedAt: ts(r.requestedAt), decidedBy: r.decidedById ? names.get(r.decidedById) ?? null : null, decidedAt: r.decidedAt ? ts(r.decidedAt) : null, decisionNote: r.decisionNote,
  withdrawnBy: r.withdrawnById ? names.get(r.withdrawnById) ?? null : null, withdrawnAt: r.withdrawnAt ? ts(r.withdrawnAt) : null, withdrawReason: r.withdrawReason,
});

export async function requestPublication(ctx: Ctx, raw: unknown) {
  requireWrite(ctx);
  const v = z.object({ entityType: pubEntity, entityId: uuid, note: optText(2000) }).parse(raw);
  const info = await entityInfo(ctx, v.entityType, v.entityId);
  await loadProject(db, ctx, info.projectId);
  const cur = await db.publication.findFirst({ where: { entityType: v.entityType, entityId: v.entityId, state: { in: ["REQUESTED", "PUBLISHED"] } } });
  if (cur) throw conflict(cur.state === "PUBLISHED" ? "PUBLISHED" : "REQUESTED", cur.state === "PUBLISHED" ? "Já está publicado." : "A publicação já foi solicitada.");
  const approvers = await usersWith(ctx.organizationId, "PORTAL", "PUBLISH", info.projectId, [ctx.userId]);
  return db.$transaction(async (tx) => {
    const p = await tx.publication.create({ data: { organizationId: ctx.organizationId, projectId: info.projectId, entityType: v.entityType, entityId: v.entityId, requestNote: v.note, requestedById: ctx.userId } });
    await audit(tx, ctx, "publication", p.id, "REQUEST", { entityType: v.entityType, entityId: v.entityId, label: info.label, note: v.note });
    await notify(tx, ctx.organizationId, approvers, { kind: "PUBLICATION", title: `Publicação aguardando aprovação: ${info.label}`, body: v.note, link: "/publicacoes" });
    return { id: p.id };
  });
}

/**
 * Aprovação ou recusa por quem tem permissão de publicar. Quem pediu não aprova o próprio pedido,
 * salvo o administrador (fica registrado).
 */
export async function decidePublication(ctx: Ctx, id: string, decision: "approve" | "reject", raw: unknown) {
  ensureUuid(id, "Publicação");
  if (ctx.permissions) requirePermission(ctx, "PORTAL", "PUBLISH");
  else if (ctx.role !== "ADMIN") {
    const me = await db.user.findUnique({ where: { id: ctx.userId } });
    if (!me || !allows(effectivePermissions(me.profile, me.role, [], me.technicalReviewer), "PORTAL", "PUBLISH")) throw forbidden("Seu perfil não permite publicar.");
  }
  const p = await db.publication.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!p || !canAccessProject(ctx, p.projectId)) throw notFound("Publicação");
  if (p.state !== "REQUESTED") throw conflict("DECIDED", "Esta solicitação já foi decidida.");
  if (p.requestedById === ctx.userId && ctx.role !== "ADMIN") throw forbidden("Quem solicitou a publicação não pode aprová-la.");
  const v = z.object({ note: optText(2000) }).parse(raw ?? {});
  if (decision === "reject" && !v.note) throw invalid("Informe o motivo da recusa.", { note: "Informe o motivo." });
  if (decision === "approve") await entityInfo(ctx, p.entityType, p.entityId); // ainda publicável
  return db.$transaction(async (tx) => {
    await tx.publication.update({ where: { id }, data: { state: decision === "approve" ? "PUBLISHED" : "REJECTED", decidedById: ctx.userId, decidedAt: new Date(), decisionNote: v.note } });
    await audit(tx, ctx, "publication", id, decision === "approve" ? "PUBLISH" : "REJECT", { note: v.note, selfApproved: p.requestedById === ctx.userId });
    await notify(tx, ctx.organizationId, [p.requestedById].filter((x) => x !== ctx.userId), { kind: "PUBLICATION", title: decision === "approve" ? "Publicação aprovada" : "Publicação recusada", body: v.note, link: "/publicacoes" });
    // RF-147: alerta autorizado aos clientes do empreendimento quando algo novo é publicado.
    if (decision === "approve") {
      const clients = (await tx.user.findMany({ where: { organizationId: ctx.organizationId, profile: "CLIENT", status: "ACTIVE", projectAccess: { some: { projectId: p.projectId } } }, select: { id: true } })).map((u) => u.id);
      const what = { OCCURRENCE: "Nova ocorrência publicada", PHOTO: "Nova foto publicada", ACTION: "Ação publicada no plano", REPORT_REVISION: "Laudo publicado" }[p.entityType];
      await notify(tx, ctx.organizationId, clients, { kind: "PORTAL_UPDATE", title: what, link: `/portal/${p.projectId}` });
    }
    return { id };
  });
}

export async function withdrawPublication(ctx: Ctx, id: string, raw: unknown) {
  ensureUuid(id, "Publicação");
  requireWrite(ctx);
  const p = await db.publication.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!p || !canAccessProject(ctx, p.projectId)) throw notFound("Publicação");
  if (p.state !== "PUBLISHED" && p.state !== "REQUESTED") throw conflict("CLOSED", "Nada a retirar.");
  const v = z.object({ reason: reqText(2000) }).parse(raw ?? {});
  return db.$transaction(async (tx) => {
    await tx.publication.update({ where: { id }, data: { state: "WITHDRAWN", withdrawnById: ctx.userId, withdrawnAt: new Date(), withdrawReason: v.reason, ...(p.state === "REQUESTED" ? { decidedById: ctx.userId, decidedAt: new Date() } : {}) } });
    await audit(tx, ctx, "publication", id, "WITHDRAW", { reason: v.reason, from: p.state });
    return { id };
  });
}

export async function listPublications(ctx: Ctx, raw: unknown) {
  const q = z.object({ state: z.enum(["REQUESTED", "PUBLISHED", "REJECTED", "WITHDRAWN", "ANY"]).catch("REQUESTED"), projectId: uuid.optional().catch(undefined) }).parse(raw ?? {});
  const rows = await db.publication.findMany({
    where: { organizationId: ctx.organizationId, ...(q.state === "ANY" ? {} : { state: q.state }), ...(q.projectId ? { projectId: q.projectId } : {}), ...(ctx.projectScope ? { projectId: { in: ctx.projectScope } } : {}) },
    include: { project: { select: { name: true } } }, orderBy: { requestedAt: "desc" }, take: 300,
  });
  const names = await userNames(rows.flatMap((r) => [r.requestedById, r.decidedById, r.withdrawnById]));
  const out = [];
  for (const r of rows) {
    const info = await entityInfo(ctx, r.entityType, r.entityId).catch(() => null);
    out.push({ ...serPub(r, names), project: r.project.name, label: info?.label ?? "(registro indisponível)", link: info?.link ?? null });
  }
  return out;
}

/** Ids publicados (usado pelo portal do cliente). */
export async function publishedIds(organizationId: string, projectId: string, type: z.infer<typeof pubEntity>) {
  const rows = await db.publication.findMany({ where: { organizationId, projectId, entityType: type, state: "PUBLISHED" }, select: { entityId: true } });
  return new Set(rows.map((r) => r.entityId));
}

// ═════════════ Auditoria e responsabilidades (RF-155, RF-156) ═════════════

const ENTITY_LABEL: Record<string, string> = {
  user: "Usuário", profile_permission: "Permissões", task: "Tarefa", publication: "Publicação", client: "Cliente", project: "Empreendimento", field_occurrence: "Ocorrência",
  occurrence_diagnosis: "Diagnóstico", priority_assessment: "Prioridade", technical_recommendation: "Recomendação", action_item: "Ação", action_plan: "Plano de ação",
  report: "Laudo", report_revision: "Revisão de laudo", report_template: "Modelo de laudo", maintenance_plan: "Plano de manutenção", maintenance_activity: "Atividade de manutenção",
  renovation: "Reforma", campaign: "Campanha", document: "Documento", component: "Componente",
};
const VALIDATION_ACTIONS = ["VALIDATE", "APPROVE", "RETURN", "ISSUE", "PUBLISH", "REJECT", "ACCEPT", "CLOSE", "SUPERSEDE", "RECLASSIFY"];

export async function auditLog(ctx: Ctx, raw: unknown) {
  requireAdmin(ctx);
  const q = z.object({
    userId: uuid.optional().catch(undefined), entityType: z.string().max(60).optional().catch(undefined), entityId: uuid.optional().catch(undefined),
    from: isoDate.optional().catch(undefined), to: isoDate.optional().catch(undefined), validations: z.literal("1").optional().catch(undefined), page: z.coerce.number().int().min(1).max(1000).catch(1),
  }).parse(raw ?? {});
  const where: Prisma.AuditLogWhereInput = {
    organizationId: ctx.organizationId, ...(q.userId ? { userId: q.userId } : {}), ...(q.entityType ? { entityType: q.entityType } : {}), ...(q.entityId ? { entityId: q.entityId } : {}),
    ...(q.validations ? { action: { in: VALIDATION_ACTIONS } } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from + "T00:00:00Z") } : {}), ...(q.to ? { lt: new Date(new Date(q.to + "T00:00:00Z").getTime() + 864e5) } : {}) } } : {}),
  };
  const [total, rows] = await Promise.all([db.auditLog.count({ where }), db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * 50, take: 50 })]);
  const names = await userNames(rows.map((r) => r.userId));
  const types = await db.auditLog.findMany({ where: { organizationId: ctx.organizationId }, distinct: ["entityType"], select: { entityType: true } });
  return {
    total, page: q.page, pageSize: 50,
    entityTypes: types.map((t) => ({ value: t.entityType, label: ENTITY_LABEL[t.entityType] ?? t.entityType })).sort((a, b) => a.label.localeCompare(b.label)),
    items: rows.map((r) => ({ id: r.id, at: ts(r.createdAt), userId: r.userId, user: r.userId ? names.get(r.userId) ?? null : null, entityType: r.entityType, entity: ENTITY_LABEL[r.entityType] ?? r.entityType, entityId: r.entityId, action: r.action, changes: r.changes, validation: VALIDATION_ACTIONS.includes(r.action) })),
  };
}

/** Profissionais autorizados (revisores técnicos) que enxergam o empreendimento — destinatários de pedidos de validação. */
export async function reviewersFor(organizationId: string, projectId: string, exclude: string[] = []) {
  const rows = await db.user.findMany({
    where: { organizationId, status: "ACTIVE", technicalReviewer: true, id: { notIn: exclude }, OR: [{ allProjects: true }, { profile: "ADMINISTRATOR" }, { projectAccess: { some: { projectId } } }] },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function occurrenceProject(occurrenceId: string) {
  const o = await db.fieldOccurrence.findUnique({ where: { id: occurrenceId }, select: { publicCode: true, record: { select: { campaign: { select: { projectId: true } } } } } });
  return o ? { projectId: o.record.campaign.projectId, code: o.publicCode } : null;
}

/** Itens que aguardam validação de um profissional autorizado (para a fila do revisor). */
export async function validationQueue(ctx: Ctx) {
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { technicalReviewer: true } });
  if (!me?.technicalReviewer || !canWrite(ctx)) return { occurrences: [] };
  const scope = ctx.projectScope ? { record: { campaign: { projectId: { in: ctx.projectScope } } } } : {};
  const sel = { id: true, publicCode: true, title: true, record: { select: { campaign: { select: { projectId: true } } } } } as const;
  const [p, d, a] = await Promise.all([
    db.fieldOccurrence.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", priorityAssessments: { some: { assessmentStatus: "PROPOSED" } }, ...scope }, select: sel, take: 100 }),
    db.fieldOccurrence.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", diagnoses: { some: { diagnosisStatus: "IN_REVIEW", submittedById: { not: ctx.userId } } }, ...scope }, select: sel, take: 100 }),
    db.actionItem.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", validationStatus: "REQUESTED", ...(ctx.projectScope ? { plan: { projectId: { in: ctx.projectScope } } } : {}) }, select: { id: true, publicCode: true, title: true, plan: { select: { projectId: true } } }, take: 100 }),
  ]);
  return {
    occurrences: [
      ...p.map((o) => ({ id: o.id, publicCode: o.publicCode, title: o.title, projectId: o.record.campaign.projectId, what: "prioridade proposta" })),
      ...d.map((o) => ({ id: o.id, publicCode: o.publicCode, title: o.title, projectId: o.record.campaign.projectId, what: "diagnóstico em validação" })),
    ],
    actions: a.map((x) => ({ id: x.id, publicCode: x.publicCode, title: x.title, projectId: x.plan.projectId })),
  };
}
