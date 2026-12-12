import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { interventionQuery, interventionSchema, toDate } from "../validation";
import { day, num, ts } from "../serializers";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { ensureDefaults, loadOption } from "./options";

/**
 * Intervenções no empreendimento: manutenção, reforma, demolição, ampliação (ou tipos acrescentados pelo usuário).
 * Cada intervenção pode ter áreas por categoria (área coberta, descoberta, subsolo…) e ser vinculada aos
 * componentes (itens da parametrização) em que é realizada.
 */
const include = {
  type: true,
  location: { select: { id: true, code: true, name: true } },
  areas: { include: { category: true }, orderBy: { sortOrder: "asc" } },
  components: { include: { component: { select: { id: true, publicCode: true, name: true, status: true } } } },
} satisfies Prisma.InterventionInclude;
type Row = Prisma.InterventionGetPayload<{ include: typeof include }>;

const serialize = (i: Row) => ({
  id: i.id, projectId: i.projectId, name: i.name, description: i.description, notes: i.notes,
  type: { id: i.type.id, code: i.type.code, name: i.type.name },
  location: i.location,
  startDate: day(i.startDate), endDate: day(i.endDate), progress: i.progress, status: i.status,
  areas: i.areas.map((a) => ({ id: a.id, categoryId: a.categoryId, categoryName: a.category.name, areaM2: num(a.areaM2), description: a.description })),
  totalAreaM2: i.areas.reduce((s, a) => s + (num(a.areaM2) ?? 0), 0),
  components: i.components.map((c) => c.component),
  createdAt: ts(i.createdAt), updatedAt: ts(i.updatedAt),
});

async function load(ctx: Ctx, id: string) {
  ensureUuid(id, "Intervenção");
  const i = await db.intervention.findFirst({ where: { id, organizationId: ctx.organizationId }, include });
  if (!i) throw notFound("Intervenção");
  return i;
}

export async function listInterventions(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = interventionQuery.parse(raw ?? {});
  const where: Prisma.InterventionWhereInput = { projectId, organizationId: ctx.organizationId };
  if (q.status === "ACTIVE" || q.status === "INACTIVE") where.status = q.status;
  else if (!q.status) where.status = "ACTIVE";
  if (q.typeId) where.typeId = q.typeId;
  if (q.componentId) where.components = { some: { componentId: q.componentId } };
  const rows = await db.intervention.findMany({ where, include, orderBy: [{ startDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }] });
  return rows.map(serialize);
}

export async function getIntervention(ctx: Ctx, id: string) {
  return serialize(await load(ctx, id));
}

type Input = ReturnType<typeof interventionSchema.parse>;

async function validateRefs(ctx: Ctx, projectId: string, input: Input, before?: Row) {
  await ensureDefaults(db, ctx.organizationId, "INTERVENTION_TYPE");
  await ensureDefaults(db, ctx.organizationId, "AREA_CATEGORY");
  await loadOption(db, ctx, input.typeId, "INTERVENTION_TYPE", "typeId", input.typeId !== before?.typeId);
  for (const [i, a] of input.areas.entries()) {
    const kept = before?.areas.some((x) => x.categoryId === a.categoryId);
    await loadOption(db, ctx, a.categoryId, "AREA_CATEGORY", `areas.${i}.categoryId`, !kept);
  }
  if (input.locationId) {
    const l = await db.location.findFirst({ where: { id: input.locationId, organizationId: ctx.organizationId, projectId } });
    if (!l) throw invalid("O local deve pertencer a este empreendimento.", { locationId: "Local inválido." });
    if (l.status !== "ACTIVE" && l.id !== before?.locationId) throw conflict("INACTIVE", "O local escolhido está inativo.", { fields: { locationId: "Local inativo." } });
  }
  const ids = [...new Set(input.componentIds)];
  if (ids.length) {
    const comps = await db.component.findMany({ where: { id: { in: ids }, organizationId: ctx.organizationId, projectId }, select: { id: true, status: true } });
    if (comps.length !== ids.length) throw invalid("Algum componente informado não pertence a este empreendimento.", { componentIds: "Componente inválido." });
    const linked = new Set(before?.components.map((c) => c.componentId) ?? []);
    if (comps.some((c) => c.status !== "ACTIVE" && !linked.has(c.id)))
      throw conflict("INACTIVE", "Não é possível vincular componentes inativos.", { fields: { componentIds: "Componente inativo." } });
  }
  return ids;
}

const dataOf = (input: Input) => ({
  typeId: input.typeId, name: input.name, description: input.description, notes: input.notes, progress: input.progress,
  locationId: input.locationId, startDate: input.startDate ? toDate(input.startDate) : null, endDate: input.endDate ? toDate(input.endDate) : null,
});

async function writeChildren(tx: Prisma.TransactionClient, ctx: Ctx, interventionId: string, input: Input, componentIds: string[]) {
  await tx.interventionArea.deleteMany({ where: { interventionId } });
  await tx.interventionComponent.deleteMany({ where: { interventionId } });
  if (input.areas.length)
    await tx.interventionArea.createMany({
      data: input.areas.map((a, i) => ({ organizationId: ctx.organizationId, interventionId, categoryId: a.categoryId, areaM2: a.areaM2, description: a.description, sortOrder: i })),
    });
  if (componentIds.length)
    await tx.interventionComponent.createMany({ data: componentIds.map((componentId) => ({ organizationId: ctx.organizationId, interventionId, componentId })) });
}

export async function createIntervention(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const input = interventionSchema.parse(raw);
  await loadActiveProject(db, ctx, projectId);
  const componentIds = await validateRefs(ctx, projectId, input);
  const id = await db.$transaction(async (tx) => {
    const i = await tx.intervention.create({ data: { ...dataOf(input), organizationId: ctx.organizationId, projectId } });
    await writeChildren(tx, ctx, i.id, input, componentIds);
    await audit(tx, ctx, "intervention", i.id, "CREATE", { projectId, name: i.name, typeId: i.typeId, areas: input.areas.length, components: componentIds });
    return i.id;
  });
  return getIntervention(ctx, id);
}

export async function updateIntervention(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = interventionSchema.parse(raw);
  const before = await load(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (before.status !== "ACTIVE") throw conflict("INACTIVE", "Intervenção inativa. Reative-a para editar.");
  const componentIds = await validateRefs(ctx, before.projectId, input, before);
  await db.$transaction(async (tx) => {
    await tx.intervention.update({ where: { id }, data: dataOf(input) });
    await writeChildren(tx, ctx, id, input, componentIds);
    const prev = serialize(before);
    const changes: Record<string, unknown> = {};
    for (const k of ["name", "description", "notes", "progress", "startDate", "endDate"] as const) {
      const now = k === "startDate" || k === "endDate" ? input[k] : input[k];
      if ((prev[k] ?? null) !== (now ?? null)) changes[k] = { from: prev[k], to: now };
    }
    if (before.typeId !== input.typeId) changes.typeId = { from: before.typeId, to: input.typeId };
    if ((before.locationId ?? null) !== input.locationId) changes.locationId = { from: before.locationId, to: input.locationId };
    const areaSig = (a: { categoryId: string; areaM2: number | null }[]) => a.map((x) => `${x.categoryId}:${x.areaM2 ?? ""}`).sort().join("|");
    if (areaSig(prev.areas) !== areaSig(input.areas)) changes.areas = { from: prev.areas.length, to: input.areas.length };
    const compSig = (a: string[]) => [...a].sort().join("|");
    if (compSig(prev.components.map((c) => c.id)) !== compSig(componentIds)) changes.components = { from: prev.components.map((c) => c.id), to: componentIds };
    if (Object.keys(changes).length) await audit(tx, ctx, "intervention", id, "UPDATE", changes as never);
  });
  return getIntervention(ctx, id);
}

export async function setInterventionStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const before = await load(ctx, id);
  if (status === "ACTIVE") await loadActiveProject(db, ctx, before.projectId);
  if (before.status !== status)
    await db.$transaction(async (tx) => {
      await tx.intervention.update({ where: { id }, data: { status } });
      await audit(tx, ctx, "intervention", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    });
  return getIntervention(ctx, id);
}
