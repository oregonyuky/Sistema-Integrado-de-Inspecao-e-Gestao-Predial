import type { InspectionCampaign, Instrument, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { canWrite, isAdmin, requireAdmin, requireWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { campaignSchema, campaignStatusSchema, instrumentQuery, instrumentSchema, recordsQuery, toDate } from "../validation";
import { day, ts } from "../serializers";
import { todayISO } from "@/lib/dates";
import { isAnswered, type Coverage } from "@/lib/field";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { loadGeometry, type Geometry } from "./field-geometry";

/**
 * MOD-04 — RF-032 campanha (ordem de inspeção) · RF-033 roteiro · RF-043 instrumentos ·
 * RF-045/RF-046/RF-051 resumo de cobertura e limitações · RF-052/RF-053 autoria e horários.
 * Os registros de campo em si chegam pelo aplicativo (services/field-sync.ts).
 */

export const num = (v: { toString(): string } | null | undefined) => (v === null || v === undefined ? null : Number(v.toString()));

export async function userNames(ids: (string | null | undefined)[]) {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  if (!uniq.length) return new Map<string, string>();
  const rows = await db.user.findMany({ where: { id: { in: uniq } }, select: { id: true, name: true } });
  return new Map(rows.map((u) => [u.id, u.name]));
}

/** RF-009 (mínimo): usuários ativos da organização, para compor a equipe. */
export async function listUsers(ctx: Ctx) {
  const rows = await db.user.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE" }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } });
  return rows;
}

// ═════════════ RF-043: instrumentos ═════════════

const serInstrument = (i: Instrument, today = todayISO()) => {
  const due = i.calibrationDueOn ? day(i.calibrationDueOn) : null;
  return {
    id: i.id, code: i.code, name: i.name, manufacturer: i.manufacturer, model: i.model, serialNumber: i.serialNumber,
    calibratedOn: i.calibratedOn ? day(i.calibratedOn) : null, calibrationDueOn: due, certificateRef: i.certificateRef, notes: i.notes, status: i.status,
    calibrationExpired: !!due && due < today,
  };
};

export async function listInstruments(ctx: Ctx, raw: unknown) {
  const q = instrumentQuery.parse(raw ?? {});
  const where: Prisma.InstrumentWhereInput = { organizationId: ctx.organizationId };
  if (q.status !== "ALL") where.status = q.status ?? "ACTIVE";
  if (q.q) where.OR = [{ name: { contains: q.q, mode: "insensitive" } }, { code: { contains: q.q, mode: "insensitive" } }, { serialNumber: { contains: q.q, mode: "insensitive" } }];
  const rows = await db.instrument.findMany({ where, orderBy: [{ code: "asc" }] });
  const today = todayISO();
  return rows.map((r) => serInstrument(r, today));
}

async function loadInstrument(ctx: Ctx, id: string) {
  ensureUuid(id, "Instrumento");
  const i = await db.instrument.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!i) throw notFound("Instrumento");
  return i;
}

const instrumentData = (v: ReturnType<typeof instrumentSchema.parse>) => ({
  code: v.code, name: v.name, manufacturer: v.manufacturer, model: v.model, serialNumber: v.serialNumber,
  calibratedOn: v.calibratedOn ? toDate(v.calibratedOn) : null, calibrationDueOn: v.calibrationDueOn ? toDate(v.calibrationDueOn) : null,
  certificateRef: v.certificateRef, notes: v.notes,
});

async function assertInstrumentCode(ctx: Ctx, code: string, exceptId?: string) {
  const dup = await db.instrument.findFirst({ where: { organizationId: ctx.organizationId, code, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  if (dup) throw conflict("DUPLICATE", "Já existe um instrumento com este código.", { fields: { code: "Código já usado." } });
}

export async function createInstrument(ctx: Ctx, raw: unknown) {
  requireWrite(ctx);
  const v = instrumentSchema.parse(raw);
  await assertInstrumentCode(ctx, v.code);
  return db.$transaction(async (tx) => {
    const i = await tx.instrument.create({ data: { organizationId: ctx.organizationId, ...instrumentData(v) } });
    await audit(tx, ctx, "instrument", i.id, "CREATE", instrumentData(v));
    return serInstrument(i);
  });
}

export async function updateInstrument(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadInstrument(ctx, id);
  const v = instrumentSchema.parse(raw);
  await assertInstrumentCode(ctx, v.code, id);
  return db.$transaction(async (tx) => {
    const i = await tx.instrument.update({ where: { id }, data: instrumentData(v) });
    await audit(tx, ctx, "instrument", id, "UPDATE", { before: serInstrument(cur), after: serInstrument(i) });
    return serInstrument(i);
  });
}

export async function setInstrumentStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadInstrument(ctx, id);
  return db.$transaction(async (tx) => {
    const i = await tx.instrument.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "instrument", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serInstrument(i);
  });
}

// ═════════════ RF-032: campanhas ═════════════

export async function loadCampaign(ctx: Ctx, id: string, tx: Tx | typeof db = db) {
  ensureUuid(id, "Campanha");
  const c = await tx.inspectionCampaign.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!c || (ctx.projectScope && !ctx.projectScope.includes(c.projectId))) throw notFound("Campanha");
  return c;
}

/** Registrar em campo: perfil de edição e participação na equipe (o administrador pode sempre). */
export async function requireFieldWriter(ctx: Ctx, c: InspectionCampaign) {
  if (!canWrite(ctx)) throw forbidden("Seu perfil permite apenas consulta.");
  if (isAdmin(ctx)) return;
  const m = await db.campaignMember.findUnique({ where: { campaignId_userId: { campaignId: c.id, userId: ctx.userId } } });
  if (!m) throw forbidden("Só a equipe da campanha pode registrar dados de campo.");
}

export const isOpenCampaign = (c: InspectionCampaign) => c.campaignStatus === "PLANNED" || c.campaignStatus === "IN_PROGRESS";

const serCampaign = (c: InspectionCampaign) => ({
  id: c.id, projectId: c.projectId, code: c.code, title: c.title, scopeDescription: c.scopeDescription,
  plannedStart: day(c.plannedStart), plannedEnd: day(c.plannedEnd), campaignStatus: c.campaignStatus,
  startedAt: c.startedAt ? ts(c.startedAt) : null, finishedAt: c.finishedAt ? ts(c.finishedAt) : null, cancelReason: c.cancelReason, notes: c.notes,
  routeGeneratedAt: c.routeGeneratedAt ? ts(c.routeGeneratedAt) : null, createdAt: ts(c.createdAt), updatedAt: ts(c.updatedAt),
});

export async function listCampaigns(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.inspectionCampaign.findMany({
    where: { projectId, organizationId: ctx.organizationId },
    orderBy: [{ plannedStart: "desc" }, { code: "desc" }],
    include: { members: { include: { user: { select: { id: true, name: true } } } } },
  });
  const counts = await db.inspectionRecord.groupBy({ by: ["campaignId", "coverage"], where: { campaignId: { in: rows.map((r) => r.id) }, inScope: true }, _count: true });
  return rows.map((c) => {
    const mine = counts.filter((k) => k.campaignId === c.id);
    const total = mine.reduce((s, k) => s + k._count, 0);
    const done = mine.filter((k) => k.coverage !== "PENDING").reduce((s, k) => s + k._count, 0);
    return {
      ...serCampaign(c), total, done, isMember: c.members.some((m) => m.userId === ctx.userId),
      members: c.members.map((m) => ({ userId: m.userId, name: m.user.name, role: m.role })),
    };
  });
}

/** Usuários da equipe, áreas e sistemas do escopo: confere organização, empreendimento e sistemas selecionados. */
async function checkScope(ctx: Ctx, projectId: string, v: ReturnType<typeof campaignSchema.parse>) {
  const org = ctx.organizationId;
  const users = await db.user.findMany({ where: { id: { in: v.members.map((m) => m.userId) }, organizationId: org, status: "ACTIVE" }, select: { id: true } });
  if (users.length !== v.members.length) throw invalid("Há usuário inexistente ou inativo na equipe.", { members: "Usuário inválido." });
  const bIds = v.scopeAreas.map((a) => a.buildingId).filter((x): x is string => !!x);
  const lIds = v.scopeAreas.map((a) => a.locationId).filter((x): x is string => !!x);
  const [bs, ls] = await Promise.all([
    db.building.count({ where: { id: { in: bIds }, projectId, organizationId: org } }),
    db.location.count({ where: { id: { in: lIds }, projectId, organizationId: org } }),
  ]);
  if (bs !== new Set(bIds).size || ls !== new Set(lIds).size) throw invalid("Área do escopo inexistente ou de outro empreendimento.", { scopeAreas: "Área inválida." });
  const ps = await db.projectSystem.findMany({ where: { projectId, organizationId: org, status: "ACTIVE", systemId: { in: v.scopeSystemIds } }, select: { systemId: true } });
  if (ps.length !== new Set(v.scopeSystemIds).size)
    throw invalid("Só podem entrar no escopo os sistemas selecionados no empreendimento (aba Sistemas).", { scopeSystemIds: "Sistema não selecionado no empreendimento." });
}

async function writeScope(tx: Tx, ctx: Ctx, campaignId: string, v: ReturnType<typeof campaignSchema.parse>) {
  const org = ctx.organizationId;
  await tx.campaignMember.deleteMany({ where: { campaignId } });
  await tx.campaignScopeArea.deleteMany({ where: { campaignId } });
  await tx.campaignScopeSystem.deleteMany({ where: { campaignId } });
  await tx.campaignMember.createMany({ data: v.members.map((m) => ({ organizationId: org, campaignId, userId: m.userId, role: m.role })) });
  const seen = new Set<string>();
  const areas = v.scopeAreas.filter((a) => { const k = a.buildingId ?? a.locationId!; if (seen.has(k)) return false; seen.add(k); return true; });
  if (areas.length) await tx.campaignScopeArea.createMany({ data: areas.map((a) => ({ organizationId: org, campaignId, buildingId: a.buildingId, locationId: a.locationId })) });
  await tx.campaignScopeSystem.createMany({ data: [...new Set(v.scopeSystemIds)].map((systemId) => ({ organizationId: org, campaignId, systemId })) });
}

export async function createCampaign(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  await loadActiveProject(db, ctx, projectId);
  const v = campaignSchema.parse(raw);
  await checkScope(ctx, projectId, v);
  return db.$transaction(async (tx) => {
    const n = await tx.inspectionCampaign.count({ where: { projectId } });
    const c = await tx.inspectionCampaign.create({
      data: {
        organizationId: ctx.organizationId, projectId, code: `CAMP-${String(n + 1).padStart(3, "0")}`, title: v.title, scopeDescription: v.scopeDescription,
        plannedStart: toDate(v.plannedStart), plannedEnd: toDate(v.plannedEnd), notes: v.notes, createdById: ctx.userId, updatedById: ctx.userId,
      },
    });
    await writeScope(tx, ctx, c.id, v);
    await audit(tx, ctx, "inspection_campaign", c.id, "CREATE", { ...v });
    return serCampaign(c);
  });
}

export async function updateCampaign(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadCampaign(ctx, id);
  if (!isOpenCampaign(cur)) throw conflict("CLOSED", "Campanha concluída ou cancelada não pode ser alterada.");
  const v = campaignSchema.parse(raw);
  await checkScope(ctx, cur.projectId, v);
  return db.$transaction(async (tx) => {
    const c = await tx.inspectionCampaign.update({
      where: { id },
      data: { title: v.title, scopeDescription: v.scopeDescription, plannedStart: toDate(v.plannedStart), plannedEnd: toDate(v.plannedEnd), notes: v.notes, updatedById: ctx.userId },
    });
    await writeScope(tx, ctx, id, v);
    await audit(tx, ctx, "inspection_campaign", id, "UPDATE", { ...v });
    return serCampaign(c);
  });
}

export async function setCampaignStatus(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const c = await loadCampaign(ctx, id);
  const v = campaignStatusSchema.parse(raw);
  const now = new Date();
  let data: Prisma.InspectionCampaignUpdateInput;
  switch (v.action) {
    case "start":
      if (c.campaignStatus !== "PLANNED") throw conflict("STATUS", "Só uma campanha planejada pode ser iniciada.");
      data = { campaignStatus: "IN_PROGRESS", startedAt: now };
      break;
    case "complete":
      if (!isOpenCampaign(c)) throw conflict("STATUS", "A campanha já está encerrada.");
      data = { campaignStatus: "COMPLETED", finishedAt: now, startedAt: c.startedAt ?? now };
      break;
    case "cancel":
      if (!isOpenCampaign(c)) throw conflict("STATUS", "A campanha já está encerrada.");
      if (!v.reason) throw invalid("Informe o motivo do cancelamento.", { reason: "Obrigatório." });
      data = { campaignStatus: "CANCELLED", finishedAt: now, cancelReason: v.reason };
      break;
    case "reopen":
      requireAdmin(ctx);
      if (c.campaignStatus !== "COMPLETED") throw conflict("STATUS", "Só uma campanha concluída pode ser reaberta.");
      data = { campaignStatus: "IN_PROGRESS", finishedAt: null };
      break;
  }
  return db.$transaction(async (tx) => {
    const u = await tx.inspectionCampaign.update({ where: { id }, data: { ...data, updatedById: ctx.userId } });
    await audit(tx, ctx, "inspection_campaign", id, "STATUS", { action: v.action, from: c.campaignStatus, to: u.campaignStatus, reason: v.reason });
    return serCampaign(u);
  });
}

// ═════════════ RF-033: roteiro ═════════════

/** Componentes que o escopo atual seleciona, na ordem do roteiro (área › pavimento › ambiente › sistema › tipo). */
async function scopedComponents(ctx: Ctx, campaignId: string, projectId: string, geo?: Geometry) {
  const g = geo ?? (await loadGeometry(ctx, projectId));
  const [areas, systems, comps] = await Promise.all([
    db.campaignScopeArea.findMany({ where: { campaignId } }),
    db.campaignScopeSystem.findMany({ where: { campaignId } }),
    db.component.findMany({ where: { projectId, organizationId: ctx.organizationId, status: "ACTIVE" }, select: { id: true, name: true, typeId: true, locationId: true } }),
  ]);
  const sys = new Set(systems.map((s) => s.systemId));
  return comps
    .map((c) => ({ c, p: g.pathOf(c.locationId, c.typeId) }))
    .filter(({ p }) => p.system && sys.has(p.system.id))
    .filter(({ p }) => !areas.length || areas.some((a) => g.inArea(p, a)))
    .sort((a, b) => g.sortKey(a.p, a.c.name).localeCompare(g.sortKey(b.p, b.c.name), "pt-BR"))
    .map(({ c }) => c.id);
}

/** Itens sem nenhum dado de campo: podem sair do roteiro sem perder informação. */
async function untouchedRecordIds(campaignId: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await db.inspectionRecord.findMany({
    where: { id: { in: ids }, campaignId, coverage: "PENDING", condition: null, conditionNotes: null, version: 1 },
    select: { id: true, _count: { select: { answers: true, occurrences: true, measurements: true, photos: true, audios: true } } },
  });
  return new Set(rows.filter((r) => Object.values(r._count).every((n) => n === 0)).map((r) => r.id));
}

export async function routePreview(ctx: Ctx, c: InspectionCampaign, geo?: Geometry) {
  const wanted = await scopedComponents(ctx, c.id, c.projectId, geo);
  const existing = await db.inspectionRecord.findMany({ where: { campaignId: c.id }, select: { id: true, componentId: true, inScope: true } });
  const have = new Map(existing.map((r) => [r.componentId, r]));
  const want = new Set(wanted);
  return {
    wanted,
    toAdd: wanted.filter((id) => !have.get(id)?.inScope).length,
    toRemove: existing.filter((r) => r.inScope && !want.has(r.componentId)).length,
    existing, have, want,
  };
}

/** RF-033: gera ou atualiza o roteiro. Itens que saem do escopo e já têm dados ficam guardados, marcados como fora do escopo. */
export async function generateRoute(ctx: Ctx, id: string) {
  requireWrite(ctx);
  const c = await loadCampaign(ctx, id);
  if (!isOpenCampaign(c)) throw conflict("CLOSED", "Campanha concluída ou cancelada.");
  const pv = await routePreview(ctx, c);
  if (!pv.wanted.length) throw invalid("Nenhum componente ativo corresponde ao escopo (áreas e sistemas). Cadastre componentes ou ajuste o escopo.");
  const leaving = pv.existing.filter((r) => !pv.want.has(r.componentId));
  const removable = await untouchedRecordIds(c.id, leaving.map((r) => r.id));
  return db.$transaction(async (tx) => {
    let added = 0;
    for (const [i, componentId] of pv.wanted.entries()) {
      const r = pv.have.get(componentId);
      if (r) await tx.inspectionRecord.update({ where: { id: r.id }, data: { sequence: i + 1, inScope: true } });
      else {
        await tx.inspectionRecord.create({ data: { organizationId: ctx.organizationId, campaignId: c.id, componentId, sequence: i + 1, createdById: ctx.userId, updatedById: ctx.userId } });
        added++;
      }
    }
    // Itens sem dados que saíram do escopo não deixam vestígio no roteiro; os demais ficam como "fora do escopo".
    const kept = leaving.filter((r) => !removable.has(r.id));
    if (removable.size) await tx.$executeRaw`DELETE FROM "inspection_records" WHERE "id" = ANY(${[...removable]}::uuid[])`;
    for (const r of kept) await tx.inspectionRecord.update({ where: { id: r.id }, data: { inScope: false } });
    await tx.inspectionCampaign.update({ where: { id: c.id }, data: { routeGeneratedAt: new Date(), updatedById: ctx.userId } });
    await audit(tx, ctx, "inspection_campaign", c.id, "ROUTE", { total: pv.wanted.length, added, removed: removable.size, outOfScope: kept.length });
    return { total: pv.wanted.length, added, removed: removable.size, outOfScope: kept.length };
  });
}

// ═════════════ RF-051 / RF-045 / RF-046: progresso e resumo ═════════════

export async function campaignSummary(ctx: Ctx, c: InspectionCampaign, geo: Geometry) {
  const records = await db.inspectionRecord.findMany({
    where: { campaignId: c.id },
    select: {
      id: true, inScope: true, coverage: true, condition: true, coverageJustification: true, evaluatedParts: true, coverageLimitations: true, accessLimitationId: true,
      component: { select: { id: true, publicCode: true, name: true, typeId: true, locationId: true } },
      answers: { select: { value: true, notApplicable: true } },
      _count: { select: { occurrences: { where: { status: "ACTIVE" } }, photos: { where: { status: "ACTIVE" } }, measurements: { where: { status: "ACTIVE" } } } },
    },
  });
  const inScope = records.filter((r) => r.inScope);
  const byCoverage = { PENDING: 0, COMPLETE: 0, PARTIAL: 0, INACCESSIBLE: 0, NOT_APPLICABLE: 0 } as Record<Coverage, number>;
  const byCondition: Record<string, number> = { GOOD: 0, FAIR: 0, POOR: 0, CRITICAL: 0, NONE: 0 };
  let occurrences = 0, photos = 0, measurements = 0, answersNA = 0;
  for (const r of inScope) {
    byCoverage[r.coverage]++;
    byCondition[r.condition ?? "NONE"]++;
    occurrences += r._count.occurrences; photos += r._count.photos; measurements += r._count.measurements;
    answersNA += r.answers.filter((a) => a.notApplicable).length;
  }
  const label = (r: (typeof records)[number]) => {
    const p = geo.pathOf(r.component.locationId, r.component.typeId);
    return { recordId: r.id, publicCode: r.component.publicCode, name: r.component.name, where: [p.area?.name, p.floor?.name, p.room?.name].filter(Boolean).join(" › ") || "Sem local" };
  };
  const limitations = await db.accessLimitation.findMany({ where: { campaignId: c.id, status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
  const names = await userNames(limitations.map((l) => l.createdById));
  return {
    total: inScope.length, outOfScope: records.length - inScope.length, byCoverage, byCondition,
    done: inScope.length - byCoverage.PENDING,
    occurrences, photos, measurements, answersNA,
    partial: inScope.filter((r) => r.coverage === "PARTIAL").map((r) => ({ ...label(r), evaluatedParts: r.evaluatedParts, limitations: r.coverageLimitations })),
    inaccessible: inScope.filter((r) => r.coverage === "INACCESSIBLE" && !r.accessLimitationId).map((r) => ({ ...label(r), justification: r.coverageJustification })),
    notApplicable: inScope.filter((r) => r.coverage === "NOT_APPLICABLE").map((r) => ({ ...label(r), justification: r.coverageJustification })),
    accessLimitations: limitations.map((l) => ({
      id: l.id, area: geo.areaName({ buildingId: l.buildingId, locationId: l.locationId }), justification: l.justification,
      affected: records.filter((r) => r.accessLimitationId === l.id).length, createdBy: names.get(l.createdById) ?? null, createdAt: ts(l.createdAt),
      deviceCreatedAt: l.deviceCreatedAt ? ts(l.deviceCreatedAt) : null,
    })),
  };
}

export async function getCampaign(ctx: Ctx, id: string) {
  const c = await loadCampaign(ctx, id);
  const geo = await loadGeometry(ctx, c.projectId);
  const [members, areas, systems, env, conflicts, summary, pv] = await Promise.all([
    db.campaignMember.findMany({ where: { campaignId: id }, include: { user: { select: { id: true, name: true, role: true } } } }),
    db.campaignScopeArea.findMany({ where: { campaignId: id } }),
    db.campaignScopeSystem.findMany({ where: { campaignId: id }, include: { system: { select: { id: true, code: true, name: true } } } }),
    db.environmentReading.findMany({ where: { campaignId: id, status: "ACTIVE" }, orderBy: { observedAt: "asc" } }),
    db.syncConflict.count({ where: { campaignId: id, status: "OPEN" } }),
    campaignSummary(ctx, c, geo),
    routePreview(ctx, c, geo),
  ]);
  const names = await userNames([c.createdById, c.updatedById, ...env.map((e) => e.createdById)]);
  const order = { LEAD: 0, INSPECTOR: 1, ASSISTANT: 2 };
  return {
    ...serCampaign(c), createdBy: names.get(c.createdById) ?? null, updatedBy: names.get(c.updatedById) ?? null,
    members: members.sort((a, b) => order[a.role] - order[b.role] || a.user.name.localeCompare(b.user.name)).map((m) => ({ userId: m.userId, name: m.user.name, role: m.role })),
    scopeAreas: areas.map((a) => ({ buildingId: a.buildingId, locationId: a.locationId, name: geo.areaName(a) })),
    scopeSystems: systems.map((s) => s.system).sort((a, b) => a.name.localeCompare(b.name)),
    environment: env.map((e) => ({
      id: e.id, observedAt: ts(e.observedAt), weather: e.weather, temperatureC: num(e.temperatureC), humidityPct: num(e.humidityPct), recentRain: e.recentRain, notes: e.notes,
      createdBy: names.get(e.createdById) ?? null, createdAt: ts(e.createdAt),
    })),
    openConflicts: conflicts, summary, route: { toAdd: pv.toAdd, toRemove: pv.toRemove },
    isMember: members.some((m) => m.userId === ctx.userId), canField: canWrite(ctx) && (isAdmin(ctx) || members.some((m) => m.userId === ctx.userId)),
  };
}

// ═════════════ Registros (consulta na web) ═════════════

export async function listRecords(ctx: Ctx, campaignId: string, raw: unknown) {
  const c = await loadCampaign(ctx, campaignId);
  const q = recordsQuery.parse(raw ?? {});
  const where: Prisma.InspectionRecordWhereInput = { campaignId };
  if (q.scope !== "all") where.inScope = q.scope === "in";
  if (q.coverage) where.coverage = q.coverage;
  if (q.q) where.component = { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { publicCode: { contains: q.q, mode: "insensitive" } }, { tag: { contains: q.q, mode: "insensitive" } }] };
  const geo = await loadGeometry(ctx, c.projectId);
  const rows = await db.inspectionRecord.findMany({
    where, orderBy: { sequence: "asc" },
    include: {
      component: { select: { id: true, publicCode: true, name: true, typeId: true, locationId: true } },
      answers: { select: { value: true, notApplicable: true } },
      _count: { select: { occurrences: { where: { status: "ACTIVE" } }, photos: { where: { status: "ACTIVE" } }, measurements: { where: { status: "ACTIVE" } }, audios: { where: { status: "ACTIVE" } } } },
    },
  });
  const names = await userNames(rows.map((r) => r.updatedById));
  return rows.map((r) => {
    const p = geo.pathOf(r.component.locationId, r.component.typeId);
    return {
      id: r.id, sequence: r.sequence, inScope: r.inScope, coverage: r.coverage, condition: r.condition,
      component: { id: r.component.id, publicCode: r.component.publicCode, name: r.component.name },
      where: [p.area?.name, p.floor?.name, p.room?.name].filter(Boolean).join(" › ") || "Sem local", system: p.system?.name ?? null, type: p.type?.name ?? null,
      answered: r.answers.filter((a) => isAnswered(a as { value: unknown; notApplicable: boolean })).length, counts: r._count,
      touched: r.version > 1 || r.answers.length > 0, updatedBy: r.version > 1 ? names.get(r.updatedById) ?? null : null, updatedAt: ts(r.updatedAt),
    };
  });
}

export async function getRecord(ctx: Ctx, id: string) {
  ensureUuid(id, "Registro de inspeção");
  const r = await db.inspectionRecord.findFirst({
    where: { id, organizationId: ctx.organizationId },
    include: {
      campaign: true,
      component: { select: { id: true, publicCode: true, name: true, tag: true, typeId: true, locationId: true } },
      answers: { orderBy: { criterionCode: "asc" } },
      occurrences: { orderBy: { createdAt: "asc" }, include: { manifestation: { select: { id: true, code: true, name: true } } } },
      measurements: { orderBy: { measuredAt: "asc" }, include: { instrument: { select: { id: true, code: true, name: true } } } },
      photos: { orderBy: { createdAt: "asc" }, include: { annotations: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" } } } },
      audios: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!r) throw notFound("Registro de inspeção");
  const geo = await loadGeometry(ctx, r.campaign.projectId);
  const p = geo.pathOf(r.component.locationId, r.component.typeId);
  const names = await userNames([
    r.createdById, r.updatedById, ...r.answers.flatMap((a) => [a.createdById, a.updatedById]), ...r.occurrences.flatMap((o) => [o.createdById, o.updatedById]),
    ...r.measurements.flatMap((m) => [m.createdById, m.updatedById]), ...r.photos.flatMap((f) => [f.createdById, ...f.annotations.map((a) => a.createdById)]),
    ...r.audios.flatMap((a) => [a.createdById, a.updatedById, a.transcriptReviewedById]),
  ]);
  const who = (by: string, at: Date, devAt?: Date | null) => ({ by: names.get(by) ?? null, at: ts(at), deviceAt: devAt ? ts(devAt) : null });
  return {
    id: r.id, campaign: { id: r.campaign.id, code: r.campaign.code, title: r.campaign.title, projectId: r.campaign.projectId, status: r.campaign.campaignStatus },
    component: { id: r.component.id, publicCode: r.component.publicCode, name: r.component.name, tag: r.component.tag },
    path: { area: p.area?.name ?? null, floor: p.floor?.name ?? null, room: p.room?.name ?? null, system: p.system?.name ?? null, type: p.type?.name ?? null },
    inScope: r.inScope, coverage: r.coverage, coverageJustification: r.coverageJustification, evaluatedParts: r.evaluatedParts, coverageLimitations: r.coverageLimitations,
    fromAccessLimitation: !!r.accessLimitationId, condition: r.condition, conditionNotes: r.conditionNotes, version: r.version,
    created: who(r.createdById, r.createdAt), updated: who(r.updatedById, r.updatedAt, r.deviceUpdatedAt),
    answers: r.answers.map((a) => ({
      id: a.id, code: a.criterionCode, label: a.criterionLabel, own: !!a.ownCriterionId, value: a.value, notApplicable: a.notApplicable, naJustification: a.naJustification, notes: a.notes,
      created: who(a.createdById, a.createdAt), updated: who(a.updatedById, a.updatedAt, a.deviceUpdatedAt),
    })),
    occurrences: r.occurrences.map((o) => ({
      id: o.id, publicCode: o.publicCode, title: o.title, description: o.description, locationDetail: o.locationDetail, manifestation: o.manifestation, manifestationText: o.manifestationText, status: o.status,
      latitude: num(o.latitude), longitude: num(o.longitude), gpsAccuracyM: num(o.gpsAccuracyM),
      created: who(o.createdById, o.createdAt, o.deviceCreatedAt), updated: who(o.updatedById, o.updatedAt, o.deviceUpdatedAt),
    })),
    measurements: r.measurements.map((m) => ({
      id: m.id, occurrenceId: m.occurrenceId, quantity: m.quantity, value: num(m.value), unit: m.unit, method: m.method, locationDetail: m.locationDetail,
      instrument: m.instrument, measuredAt: ts(m.measuredAt), notes: m.notes, status: m.status, latitude: num(m.latitude), longitude: num(m.longitude),
      created: who(m.createdById, m.createdAt, m.deviceCreatedAt), updated: who(m.updatedById, m.updatedAt, m.deviceUpdatedAt),
    })),
    photos: r.photos.map((f) => ({
      id: f.id, occurrenceId: f.occurrenceId, caption: f.caption, fileName: f.fileName, sizeBytes: f.sizeBytes, status: f.status,
      latitude: num(f.latitude), longitude: num(f.longitude), url: `/api/field-files/photo/${f.id}`,
      annotation: f.annotations[0] ? { id: f.annotations[0].id, url: `/api/field-files/annotation/${f.annotations[0].id}`, created: who(f.annotations[0].createdById, f.annotations[0].createdAt, f.annotations[0].deviceCreatedAt) } : null,
      created: who(f.createdById, f.createdAt, f.deviceCreatedAt),
    })),
    audios: r.audios.map((a) => ({
      id: a.id, occurrenceId: a.occurrenceId, durationSec: num(a.durationSec), transcript: a.transcript, transcriptStatus: a.transcriptStatus, status: a.status,
      reviewedBy: a.transcriptReviewedById ? names.get(a.transcriptReviewedById) ?? null : null, reviewedAt: a.transcriptReviewedAt ? ts(a.transcriptReviewedAt) : null,
      url: `/api/field-files/audio/${a.id}`, created: who(a.createdById, a.createdAt, a.deviceCreatedAt), updated: who(a.updatedById, a.updatedAt),
    })),
  };
}

export async function syncLog(ctx: Ctx, campaignId: string) {
  await loadCampaign(ctx, campaignId);
  const rows = await db.syncOperation.findMany({ where: { campaignId }, orderBy: { receivedAt: "desc" }, take: 100 });
  const names = await userNames(rows.map((r) => r.userId));
  return rows.map((r) => ({ opId: r.opId, kind: r.kind, result: r.result, message: r.message, user: names.get(r.userId) ?? null, deviceAt: r.deviceAt ? ts(r.deviceAt) : null, receivedAt: ts(r.receivedAt) }));
}

/** Campanhas abertas em que o usuário pode registrar em campo (lista do app de campo). */
export async function listMyCampaigns(ctx: Ctx) {
  const where: Prisma.InspectionCampaignWhereInput = {
    organizationId: ctx.organizationId, campaignStatus: { in: ["PLANNED", "IN_PROGRESS"] }, routeGeneratedAt: { not: null },
    ...(isAdmin(ctx) ? {} : { members: { some: { userId: ctx.userId } } }),
  };
  const rows = await db.inspectionCampaign.findMany({ where, orderBy: [{ plannedStart: "asc" }], include: { project: { select: { id: true, name: true } } } });
  return rows.map((c) => ({ ...serCampaign(c), projectName: c.project.name }));
}
