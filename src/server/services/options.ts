import type { OptionItem, OptionList } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { optionCreateSchema, optionListSchema, optionUpdateSchema } from "../validation";
import { ensureUuid, type Db } from "./common";

/**
 * Listas personalizáveis da organização. Os itens padrão (`builtin`) vêm prontos e não mudam;
 * o usuário acrescenta os seus, que ficam disponíveis para todos os empreendimentos.
 * Os tipos padrão de área (LOCATION_TYPE) continuam sendo os valores fixos do sistema; aqui ficam só os extras.
 */
export const DEFAULT_OPTIONS: Record<OptionList, [code: string, name: string][]> = {
  LOCATION_TYPE: [],
  AREA_CATEGORY: [["AREA_COBERTA", "Área coberta"], ["AREA_DESCOBERTA", "Área descoberta"], ["SUBSOLO", "Subsolo"]],
  INTERVENTION_TYPE: [["MANUTENCAO", "Manutenção"], ["REFORMA", "Reforma"], ["DEMOLICAO", "Demolição"], ["AMPLIACAO", "Ampliação"]],
  // MOD-05 (RF-055): anomalias e falhas, na subdivisão usual da literatura de inspeção predial. A equipe técnica confere e completa.
  IRREGULARITY_TYPE: [
    ["ANOMALIA_ENDOGENA", "Anomalia endógena (construtiva)"], ["ANOMALIA_EXOGENA", "Anomalia exógena"], ["ANOMALIA_NATURAL", "Anomalia natural"],
    ["ANOMALIA_FUNCIONAL", "Anomalia funcional"], ["FALHA_USO_OPERACAO_MANUTENCAO", "Falha de uso, operação ou manutenção"],
  ],
};

export const serializeOption = (o: OptionItem) => ({ id: o.id, list: o.list, code: o.code, name: o.name, builtin: o.builtin, sortOrder: o.sortOrder, status: o.status });

/** Garante os itens padrão da organização (idempotente). */
export async function ensureDefaults(db_: Db, organizationId: string, list: OptionList) {
  const defs = DEFAULT_OPTIONS[list];
  if (!defs.length) return;
  await db_.optionItem.createMany({
    data: defs.map(([code, name], i) => ({ organizationId, list, code, name, builtin: true, sortOrder: i })),
    skipDuplicates: true,
  });
}

const slugCode = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) || "ITEM";

export async function listOptions(ctx: Ctx, rawList: unknown, q: { status?: string } = {}) {
  const list = optionListSchema.parse(rawList);
  await ensureDefaults(db, ctx.organizationId, list);
  const rows = await db.optionItem.findMany({
    where: { organizationId: ctx.organizationId, list, ...(q.status === "ACTIVE" || q.status === "INACTIVE" ? { status: q.status } : {}) },
    orderBy: [{ builtin: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(serializeOption);
}

export async function loadOption(db_: Db, ctx: Ctx, id: string, list: OptionList, field: string, mustBeActive = true) {
  ensureUuid(id, "Item");
  const o = await db_.optionItem.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!o || o.list !== list) throw invalid("Opção inválida.", { [field]: "Opção inválida." });
  if (mustBeActive && o.status !== "ACTIVE") throw conflict("INACTIVE", "A opção escolhida está inativa.", { fields: { [field]: "Opção inativa." } });
  return o;
}

export async function createOption(ctx: Ctx, rawList: unknown, raw: unknown) {
  requireWrite(ctx);
  const list = optionListSchema.parse(rawList);
  const input = optionCreateSchema.parse(raw);
  await ensureDefaults(db, ctx.organizationId, list);
  const sameName = await db.optionItem.findFirst({ where: { organizationId: ctx.organizationId, list, name: { equals: input.name, mode: "insensitive" } } });
  if (sameName) {
    if (sameName.status === "INACTIVE")
      throw conflict("DUPLICATE_NAME", "Já existe um item inativo com este nome. Reative-o em vez de criar outro.", { fields: { name: "Nome já cadastrado (inativo)." } });
    throw conflict("DUPLICATE_NAME", "Já existe um item com este nome.", { fields: { name: "Nome já cadastrado." } });
  }
  let code = input.code ?? slugCode(input.name);
  if (!input.code) {
    for (let i = 2; await db.optionItem.findUnique({ where: { organizationId_list_code: { organizationId: ctx.organizationId, list, code } } }); i++) code = `${slugCode(input.name)}_${i}`;
  } else if (await db.optionItem.findUnique({ where: { organizationId_list_code: { organizationId: ctx.organizationId, list, code } } })) {
    throw conflict("DUPLICATE_CODE", "Já existe um item com este código.", { fields: { code: "Código já utilizado." } });
  }
  return db.$transaction(async (tx) => {
    const max = await tx.optionItem.aggregate({ where: { organizationId: ctx.organizationId, list }, _max: { sortOrder: true } });
    const o = await tx.optionItem.create({ data: { organizationId: ctx.organizationId, list, code, name: input.name, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
    await audit(tx, ctx, "option_item", o.id, "CREATE", { list, code, name: o.name });
    return serializeOption(o);
  });
}

async function loadEditable(ctx: Ctx, id: string) {
  ensureUuid(id, "Item");
  const o = await db.optionItem.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!o) throw notFound("Item");
  if (o.builtin) throw conflict("BUILTIN", "Itens padrão do sistema não podem ser alterados nem desativados.");
  return o;
}

export async function updateOption(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = optionUpdateSchema.parse(raw);
  const before = await loadEditable(ctx, id);
  const dup = await db.optionItem.findFirst({ where: { organizationId: ctx.organizationId, list: before.list, id: { not: id }, name: { equals: input.name, mode: "insensitive" } } });
  if (dup) throw conflict("DUPLICATE_NAME", "Já existe um item com este nome.", { fields: { name: "Nome já cadastrado." } });
  return db.$transaction(async (tx) => {
    const o = await tx.optionItem.update({ where: { id }, data: { name: input.name } });
    if (o.name !== before.name) await audit(tx, ctx, "option_item", id, "UPDATE", { name: { from: before.name, to: o.name } });
    return serializeOption(o);
  });
}

export async function setOptionStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadEditable(ctx, id);
  return db.$transaction(async (tx) => {
    const o = await tx.optionItem.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "option_item", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serializeOption(o);
  });
}
