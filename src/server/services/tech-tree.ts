import type { LocationSystem } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { integratedSystemSchema, integratedSystemUpdateSchema, locationSystemSchema, locationSystemUpdateSchema } from "../validation";
import { ensureUuid, loadActiveProject, loadLocation, loadProject } from "./common";
import { loadCatalogItem } from "./catalog";

/**
 * Hierarquia NH01–NH05:
 *   NH01 edificação/bloco ou local · NH02 pavimento · NH03 sistema (por pavimento) · NH04 tipo de componente · NH05 componente.
 * Sistemas de pavimentos diferentes que formam um só sistema são reunidos em um "sistema integrado".
 */

const serLS = (s: LocationSystem) => ({
  id: s.id, projectId: s.projectId, locationId: s.locationId, systemId: s.systemId, integratedSystemId: s.integratedSystemId, notes: s.notes, status: s.status,
});

async function loadLS(ctx: Ctx, id: string) {
  ensureUuid(id, "Sistema do pavimento");
  const s = await db.locationSystem.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!s) throw notFound("Sistema do pavimento");
  return s;
}

async function loadIS(ctx: Ctx, id: string) {
  ensureUuid(id, "Sistema integrado");
  const s = await db.integratedSystem.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!s) throw notFound("Sistema integrado");
  return s;
}

/** Garante o sistema selecionado no empreendimento (RF-018), para que os componentes possam ser cadastrados. */
async function ensureProjectSystem(tx: Tx, ctx: Ctx, projectId: string, systemId: string, code: string) {
  const ps = await tx.projectSystem.findUnique({ where: { projectId_systemId: { projectId, systemId } } });
  if (ps?.status === "ACTIVE") return;
  const row = ps
    ? await tx.projectSystem.update({ where: { id: ps.id }, data: { status: "ACTIVE" } })
    : await tx.projectSystem.create({ data: { organizationId: ctx.organizationId, projectId, systemId } });
  await audit(tx, ctx, "project_system", row.id, ps ? "REACTIVATE" : "CREATE", { projectId, system: code, via: "pavimento" });
}

/** Árvore técnica do empreendimento: sistemas por pavimento, sistemas integrados, tipos e componentes. */
export async function getTechTree(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const org = ctx.organizationId;
  const [locationSystems, integrated, components, catalog] = await Promise.all([
    db.locationSystem.findMany({ where: { projectId, organizationId: org }, orderBy: { createdAt: "asc" } }),
    db.integratedSystem.findMany({ where: { projectId, organizationId: org }, orderBy: { name: "asc" } }),
    db.component.findMany({
      where: { projectId, organizationId: org },
      select: { id: true, publicCode: true, name: true, tag: true, typeId: true, locationId: true, locationSystemId: true, status: true },
      orderBy: { seq: "asc" },
    }),
    db.catalogItem.findMany({ where: { organizationId: org }, select: { id: true, parentId: true, kind: true, code: true, name: true, status: true } }),
  ]);
  return {
    locationSystems: locationSystems.map(serLS),
    integratedSystems: integrated.map((i) => ({ id: i.id, systemId: i.systemId, name: i.name, description: i.description, status: i.status })),
    components,
    catalog,
  };
}

export async function addLocationSystem(ctx: Ctx, locationId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(locationId, "Localização");
  const input = locationSystemSchema.parse(raw);
  const loc = await loadLocation(db, ctx, locationId);
  await loadActiveProject(db, ctx, loc.projectId);
  if (loc.status !== "ACTIVE") throw conflict("INACTIVE", "A localização está inativa.");
  if (loc.locationType !== "FLOOR" && loc.parentLocationId)
    throw invalid("Sistemas são cadastrados em pavimentos (NH02) ou em áreas de primeiro nível.", { locationId: "Escolha um pavimento." });
  const sys = await loadCatalogItem(db, ctx, input.systemId);
  if (sys.kind !== "SYSTEM") throw invalid("Escolha um sistema do catálogo.", { systemId: "Item não é um sistema." });
  if (sys.status !== "ACTIVE") throw conflict("INACTIVE", "Este sistema está inativo no catálogo.", { fields: { systemId: "Sistema inativo." } });
  if (input.integratedSystemId) {
    const is = await loadIS(ctx, input.integratedSystemId);
    if (is.projectId !== loc.projectId || is.systemId !== sys.id || is.status !== "ACTIVE")
      throw invalid("O sistema integrado deve ser ativo, do mesmo empreendimento e do mesmo sistema.", { integratedSystemId: "Sistema integrado incompatível." });
  }
  const existing = await db.locationSystem.findUnique({ where: { locationId_systemId: { locationId, systemId: sys.id } } });
  if (existing?.status === "ACTIVE") throw conflict("ALREADY_ADDED", "Este sistema já está cadastrado neste local.", { fields: { systemId: "Já cadastrado neste local." } });
  return db.$transaction(async (tx) => {
    await ensureProjectSystem(tx, ctx, loc.projectId, sys.id, sys.code);
    const row = existing
      ? await tx.locationSystem.update({ where: { id: existing.id }, data: { status: "ACTIVE", notes: input.notes, integratedSystemId: input.integratedSystemId } })
      : await tx.locationSystem.create({
          data: { organizationId: ctx.organizationId, projectId: loc.projectId, locationId, systemId: sys.id, integratedSystemId: input.integratedSystemId, notes: input.notes },
        });
    await audit(tx, ctx, "location_system", row.id, existing ? "REACTIVATE" : "CREATE", { locationId, location: loc.code, system: sys.code, integratedSystemId: row.integratedSystemId });
    return serLS(row);
  });
}

export async function updateLocationSystem(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = locationSystemUpdateSchema.parse(raw);
  const before = await loadLS(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (input.integratedSystemId && input.integratedSystemId !== before.integratedSystemId) {
    const is = await loadIS(ctx, input.integratedSystemId);
    if (is.projectId !== before.projectId || is.systemId !== before.systemId || is.status !== "ACTIVE")
      throw invalid("O sistema integrado deve ser ativo, do mesmo empreendimento e do mesmo sistema.", { integratedSystemId: "Sistema integrado incompatível." });
  }
  return db.$transaction(async (tx) => {
    const row = await tx.locationSystem.update({ where: { id }, data: { integratedSystemId: input.integratedSystemId, notes: input.notes } });
    const changes: Record<string, unknown> = {};
    if (before.integratedSystemId !== row.integratedSystemId) changes.integratedSystemId = { from: before.integratedSystemId, to: row.integratedSystemId };
    if (before.notes !== row.notes) changes.notes = { from: before.notes, to: row.notes };
    if (Object.keys(changes).length) await audit(tx, ctx, "location_system", id, "UPDATE", changes);
    return serLS(row);
  });
}

export async function setLocationSystemStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const before = await loadLS(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (status === "INACTIVE") {
    const n = await db.component.count({ where: { locationSystemId: id, status: "ACTIVE" } });
    if (n) throw conflict("HAS_COMPONENTS", `Este sistema tem ${n} componente(s) ativo(s) neste local. Desative-os antes de remover o sistema.`);
  } else {
    const sys = await loadCatalogItem(db, ctx, before.systemId);
    if (sys.status !== "ACTIVE") throw conflict("INACTIVE", "Este sistema está inativo no catálogo.");
    const loc = await loadLocation(db, ctx, before.locationId);
    if (loc.status !== "ACTIVE") throw conflict("INACTIVE", "A localização está inativa.");
  }
  if (before.status === status) return serLS(before);
  return db.$transaction(async (tx) => {
    if (status === "ACTIVE") {
      const sys = await tx.catalogItem.findUniqueOrThrow({ where: { id: before.systemId } });
      await ensureProjectSystem(tx, ctx, before.projectId, sys.id, sys.code);
    }
    const row = await tx.locationSystem.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "location_system", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serLS(row);
  });
}

// ───────── sistemas integrados ─────────

export async function createIntegratedSystem(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const input = integratedSystemSchema.parse(raw);
  await loadActiveProject(db, ctx, projectId);
  const sys = await loadCatalogItem(db, ctx, input.systemId);
  if (sys.kind !== "SYSTEM") throw invalid("Escolha um sistema do catálogo.", { systemId: "Item não é um sistema." });
  if (await db.integratedSystem.findFirst({ where: { projectId, name: { equals: input.name, mode: "insensitive" } } }))
    throw conflict("DUPLICATE_NAME", "Já existe um sistema integrado com este nome neste empreendimento.", { fields: { name: "Nome já utilizado." } });
  const members = [...new Set(input.memberIds)];
  if (members.length) {
    const rows = await db.locationSystem.findMany({ where: { id: { in: members }, organizationId: ctx.organizationId, projectId, systemId: sys.id, status: "ACTIVE" } });
    if (rows.length !== members.length) throw invalid("Algum sistema de pavimento informado é incompatível.", { memberIds: "Escolha sistemas ativos do mesmo tipo." });
  }
  return db.$transaction(async (tx) => {
    const is = await tx.integratedSystem.create({ data: { organizationId: ctx.organizationId, projectId, systemId: sys.id, name: input.name, description: input.description } });
    if (members.length) await tx.locationSystem.updateMany({ where: { id: { in: members } }, data: { integratedSystemId: is.id } });
    await audit(tx, ctx, "integrated_system", is.id, "CREATE", { projectId, system: sys.code, name: is.name, members });
    return { id: is.id, systemId: is.systemId, name: is.name, description: is.description, status: is.status };
  });
}

export async function updateIntegratedSystem(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = integratedSystemUpdateSchema.parse(raw);
  const before = await loadIS(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (await db.integratedSystem.findFirst({ where: { projectId: before.projectId, id: { not: id }, name: { equals: input.name, mode: "insensitive" } } }))
    throw conflict("DUPLICATE_NAME", "Já existe um sistema integrado com este nome neste empreendimento.", { fields: { name: "Nome já utilizado." } });
  return db.$transaction(async (tx) => {
    const is = await tx.integratedSystem.update({ where: { id }, data: input });
    const changes: Record<string, unknown> = {};
    if (before.name !== is.name) changes.name = { from: before.name, to: is.name };
    if (before.description !== is.description) changes.description = { from: before.description, to: is.description };
    if (Object.keys(changes).length) await audit(tx, ctx, "integrated_system", id, "UPDATE", changes);
    return { id: is.id, systemId: is.systemId, name: is.name, description: is.description, status: is.status };
  });
}

/** Desativar mantém os vínculos (histórico); só impede novos vínculos. */
export async function setIntegratedSystemStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const before = await loadIS(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (before.status === status) return { id, status };
  await db.$transaction(async (tx) => {
    await tx.integratedSystem.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "integrated_system", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
  });
  return { id, status };
}
