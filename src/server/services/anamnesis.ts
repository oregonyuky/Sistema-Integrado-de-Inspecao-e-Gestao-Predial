import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { anamnesisQuery, anamnesisSchema, toDate } from "../validation";
import { day, ts } from "../serializers";
import { todayISO } from "@/lib/dates";
import { ensureUuid, loadActiveProject, loadProject } from "./common";

/**
 * RF-031 — Anamnese: histórico de uso, manutenção, reformas e relatos dos responsáveis,
 * com quem informou, a fonte e, se for o caso, o sistema ou componente a que se refere.
 * Complementa (sem duplicar) o Histórico do empreendimento (RF01) e as Intervenções.
 */
const include = {
  responsible: { select: { id: true, name: true, companyName: true } },
  system: { select: { id: true, code: true, name: true } },
  component: { select: { id: true, publicCode: true, name: true } },
} satisfies Prisma.AnamnesisEntryInclude;
type Row = Prisma.AnamnesisEntryGetPayload<{ include: typeof include }>;

const serialize = (e: Row) => ({
  id: e.id, projectId: e.projectId, category: e.category, title: e.title, description: e.description, occurredOn: day(e.occurredOn), periodText: e.periodText,
  source: e.source, informantName: e.informantName, informantRole: e.informantRole, responsible: e.responsible, system: e.system, component: e.component,
  recordedOn: day(e.recordedOn), status: e.status, createdAt: ts(e.createdAt), updatedAt: ts(e.updatedAt),
});

async function load(ctx: Ctx, id: string) {
  ensureUuid(id, "Registro de anamnese");
  const e = await db.anamnesisEntry.findFirst({ where: { id, organizationId: ctx.organizationId }, include });
  if (!e) throw notFound("Registro de anamnese");
  return e;
}

export async function listAnamnesis(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = anamnesisQuery.parse(raw ?? {});
  const rows = await db.anamnesisEntry.findMany({
    where: {
      projectId, organizationId: ctx.organizationId, ...(q.category ? { category: q.category } : {}),
      status: q.status === "ALL" ? undefined : q.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    },
    include,
    orderBy: [{ occurredOn: { sort: "desc", nulls: "last" } }, { recordedOn: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(serialize);
}

type Input = ReturnType<typeof anamnesisSchema.parse>;
async function validateRefs(ctx: Ctx, projectId: string, input: Input, before?: Row) {
  if (input.occurredOn && input.occurredOn > todayISO()) throw invalid("A data do fato não pode ser futura.", { occurredOn: "Data futura." });
  if (input.responsibleId && input.responsibleId !== before?.responsibleId) {
    const r = await db.projectResponsible.findFirst({ where: { id: input.responsibleId, organizationId: ctx.organizationId } });
    if (!r) throw invalid("Responsável inválido.", { responsibleId: "Responsável inválido." });
  }
  if (input.systemId && input.systemId !== before?.systemId) {
    const s = await db.catalogItem.findFirst({ where: { id: input.systemId, organizationId: ctx.organizationId } });
    if (!s || s.kind !== "SYSTEM") throw invalid("Escolha um sistema do catálogo.", { systemId: "Sistema inválido." });
  }
  if (input.componentId && input.componentId !== before?.componentId) {
    const c = await db.component.findFirst({ where: { id: input.componentId, organizationId: ctx.organizationId } });
    if (!c || c.projectId !== projectId) throw invalid("O componente deve ser deste empreendimento.", { componentId: "Componente inválido." });
  }
}
const dataOf = (input: Input) => ({
  category: input.category, title: input.title, description: input.description, periodText: input.periodText, source: input.source,
  informantName: input.informantName, informantRole: input.informantRole, responsibleId: input.responsibleId, systemId: input.systemId, componentId: input.componentId,
  occurredOn: input.occurredOn ? toDate(input.occurredOn) : null, recordedOn: toDate(input.recordedOn ?? todayISO()),
});

export async function createAnamnesis(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const input = anamnesisSchema.parse(raw);
  await loadActiveProject(db, ctx, projectId);
  await validateRefs(ctx, projectId, input);
  return db.$transaction(async (tx) => {
    const e = await tx.anamnesisEntry.create({ data: { ...dataOf(input), organizationId: ctx.organizationId, projectId }, include });
    await audit(tx, ctx, "anamnesis", e.id, "CREATE", { projectId, category: e.category, title: e.title });
    return serialize(e);
  });
}

export async function updateAnamnesis(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = anamnesisSchema.parse(raw);
  const before = await load(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (before.status !== "ACTIVE") throw conflict("INACTIVE", "Registro inativo. Reative-o para editar.");
  await validateRefs(ctx, before.projectId, input, before);
  return db.$transaction(async (tx) => {
    const e = await tx.anamnesisEntry.update({ where: { id }, data: dataOf(input), include });
    const prev = serialize(before); const now = serialize(e);
    const changes: Record<string, unknown> = {};
    for (const k of ["category", "title", "description", "occurredOn", "periodText", "source", "informantName", "informantRole", "recordedOn"] as const)
      if ((prev[k] ?? null) !== (now[k] ?? null)) changes[k] = { from: prev[k], to: now[k] };
    for (const k of ["responsibleId", "systemId", "componentId"] as const) if ((before[k] ?? null) !== (e[k] ?? null)) changes[k] = { from: before[k], to: e[k] };
    if (Object.keys(changes).length) await audit(tx, ctx, "anamnesis", id, "UPDATE", changes);
    return now;
  });
}

export async function setAnamnesisStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const before = await load(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  return db.$transaction(async (tx) => {
    const e = await tx.anamnesisEntry.update({ where: { id }, data: { status }, include });
    await audit(tx, ctx, "anamnesis", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serialize(e);
  });
}
