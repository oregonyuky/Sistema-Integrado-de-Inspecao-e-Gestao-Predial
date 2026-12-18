import crypto from "node:crypto";
import type { CatalogTypeField, ComponentCriterion, ComponentPhoto, InspectionCriterion } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { AppError, conflict, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import { componentParamsSchema, criterionSchema, exclusionSchema, isoDate, photoCaptionSchema, reorderSchema, typeFieldSchema } from "../validation";
import { num, ts } from "../serializers";
import { readFile, safeFileName, saveFile, validateUpload } from "../storage";
import { ensureUuid, loadActiveProject } from "./common";
import { loadCatalogItem } from "./catalog";

// ═════════════ Parametrização do componente: campos técnicos por tipo (opção A) ═════════════

const serField = (f: CatalogTypeField) => ({
  id: f.id, typeId: f.typeId, code: f.code, label: f.label, kind: f.kind, unit: f.unit, options: f.options, required: f.required, sortOrder: f.sortOrder, status: f.status,
});

async function loadType(ctx: Ctx, typeId: string) {
  const t = await loadCatalogItem(db, ctx, typeId);
  if (t.kind !== "TYPE") throw invalid("Campos técnicos pertencem a tipos de componente.");
  return t;
}

async function loadField(ctx: Ctx, id: string) {
  ensureUuid(id, "Campo");
  const f = await db.catalogTypeField.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!f) throw notFound("Campo");
  return f;
}

export async function listTypeFields(ctx: Ctx, typeId: string, q: { status?: string } = {}) {
  await loadType(ctx, typeId);
  const rows = await db.catalogTypeField.findMany({
    where: { typeId, organizationId: ctx.organizationId, ...(q.status === "ACTIVE" || q.status === "INACTIVE" ? { status: q.status } : {}) },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });
  return rows.map(serField);
}

export async function createTypeField(ctx: Ctx, typeId: string, raw: unknown) {
  requireWrite(ctx);
  const input = typeFieldSchema.parse(raw);
  const t = await loadType(ctx, typeId);
  if (t.status !== "ACTIVE") throw conflict("INACTIVE", "O tipo está inativo.");
  if (await db.catalogTypeField.findUnique({ where: { typeId_code: { typeId, code: input.code } } }))
    throw conflict("DUPLICATE_CODE", "Já existe um campo com este código neste tipo.", { fields: { code: "Código já utilizado neste tipo." } });
  return db.$transaction(async (tx) => {
    const max = await tx.catalogTypeField.aggregate({ where: { typeId }, _max: { sortOrder: true } });
    const f = await tx.catalogTypeField.create({ data: { ...input, typeId, organizationId: ctx.organizationId, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
    await audit(tx, ctx, "type_field", f.id, "CREATE", { type: t.code, code: f.code, kind: f.kind });
    return serField(f);
  });
}

/** O código e o tipo de dado não mudam depois de criados, para não invalidar valores já preenchidos. */
export async function updateTypeField(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = typeFieldSchema.parse(raw);
  const before = await loadField(ctx, id);
  if (input.code !== before.code) throw invalid("O código de um campo não pode ser alterado.", { code: "Código não pode mudar." });
  if (input.kind !== before.kind) throw invalid("O tipo de dado de um campo não pode ser alterado. Desative-o e crie outro.", { kind: "Tipo de dado não pode mudar." });
  return db.$transaction(async (tx) => {
    const f = await tx.catalogTypeField.update({ where: { id }, data: { label: input.label, unit: input.unit, options: input.options, required: input.required } });
    const c = diff(before, f);
    if (c) await audit(tx, ctx, "type_field", id, "UPDATE", c);
    return serField(f);
  });
}

export async function setTypeFieldStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadField(ctx, id);
  return db.$transaction(async (tx) => {
    const f = await tx.catalogTypeField.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "type_field", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serField(f);
  });
}

export async function reorderTypeField(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const { direction } = reorderSchema.parse(raw);
  const f = await loadField(ctx, id);
  await db.$transaction(async (tx) => {
    const sib = await tx.catalogTypeField.findMany({ where: { typeId: f.typeId }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true } });
    const i = sib.findIndex((s) => s.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= sib.length) return;
    [sib[i], sib[j]] = [sib[j], sib[i]];
    for (const [k, s] of sib.entries()) await tx.catalogTypeField.update({ where: { id: s.id }, data: { sortOrder: k } });
  });
  return listTypeFields(ctx, f.typeId);
}

// ═════════════ Valores dos campos em cada componente ═════════════

async function loadComponent(ctx: Ctx, id: string) {
  ensureUuid(id, "Componente");
  const c = await db.component.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!c) throw notFound("Componente");
  return c;
}

async function loadEditableComponent(ctx: Ctx, id: string) {
  const c = await loadComponent(ctx, id);
  await loadActiveProject(db, ctx, c.projectId);
  if (c.status !== "ACTIVE") throw conflict("INACTIVE", "Componente inativo. Reative-o para editar.");
  return c;
}

function coerce(f: CatalogTypeField, v: unknown): { ok: true; value: unknown } | { ok: false; msg: string } {
  if (v === "" || v === null || v === undefined) return { ok: true, value: null };
  switch (f.kind) {
    case "TEXT":
      return typeof v === "string" && v.trim().length <= 500 ? { ok: true, value: v.trim() } : { ok: false, msg: "Texto de até 500 caracteres." };
    case "NUMBER": {
      const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
      return Number.isFinite(n) && Math.abs(n) < 1e12 ? { ok: true, value: n } : { ok: false, msg: "Informe um número válido." };
    }
    case "DATE":
      return typeof v === "string" && isoDate.safeParse(v).success ? { ok: true, value: v } : { ok: false, msg: "Data inválida." };
    case "BOOLEAN":
      if (typeof v === "boolean") return { ok: true, value: v };
      if (v === "true" || v === "false") return { ok: true, value: v === "true" };
      return { ok: false, msg: "Informe sim ou não." };
    case "SELECT":
      return typeof v === "string" && f.options.includes(v) ? { ok: true, value: v } : { ok: false, msg: "Escolha uma das opções." };
  }
}

/**
 * Valores iniciais dos campos técnicos, informados no cadastro do componente.
 * Valida cada valor como na ficha, mas aceita obrigatórios em branco: o componente nasce
 * com a pendência, e ela aparece na ficha como já acontece hoje.
 */
export async function initialParams(ctx: Ctx, typeId: string, params: Record<string, unknown> | undefined) {
  if (!params || !Object.keys(params).length) return {};
  const fields = await db.catalogTypeField.findMany({ where: { typeId, organizationId: ctx.organizationId, status: "ACTIVE" } });
  const out: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const r = coerce(f, params[f.code]);
    if (!r.ok) errors[`params.${f.code}`] = r.msg;
    else if (r.value !== null) out[f.code] = r.value;
  }
  const unknown = Object.keys(params).filter((k) => !fields.some((f) => f.code === k));
  if (unknown.length) errors[`params.${unknown[0]}`] = "Campo não existe ou está inativo para este tipo.";
  if (Object.keys(errors).length) throw invalid("Revise os campos técnicos.", errors);
  return out;
}

/** Valida e grava os valores. Valores de campos desativados são preservados (não são apagados). */
export async function updateComponentParams(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const { params } = componentParamsSchema.parse(raw);
  const c = await loadEditableComponent(ctx, id);
  const fields = await db.catalogTypeField.findMany({ where: { typeId: c.typeId, organizationId: ctx.organizationId, status: "ACTIVE" } });
  const before = (c.params ?? {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...before };
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const r = coerce(f, params[f.code]);
    if (!r.ok) { errors[`params.${f.code}`] = r.msg; continue; }
    if (r.value === null) {
      if (f.required) errors[`params.${f.code}`] = "Campo obrigatório.";
      delete next[f.code];
    } else next[f.code] = r.value;
  }
  const unknown = Object.keys(params).filter((k) => !fields.some((f) => f.code === k));
  if (unknown.length) errors[`params.${unknown[0]}`] = "Campo não existe ou está inativo para este tipo.";
  if (Object.keys(errors).length) throw invalid("Revise os campos técnicos.", errors);
  const changes: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(next)]))
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(next[k] ?? null)) changes[k] = { from: before[k] ?? null, to: next[k] ?? null };
  if (Object.keys(changes).length)
    await db.$transaction(async (tx) => {
      await tx.component.update({ where: { id }, data: { params: next as never } });
      await audit(tx, ctx, "component", id, "PARAMS", changes);
    });
  return { params: next };
}

// ═════════════ Parametrização da inspeção: critérios herdados + próprios ═════════════

const serOwn = (k: ComponentCriterion) => ({
  id: k.id, componentId: k.componentId, code: k.code, label: k.label, description: k.description, responseType: k.responseType, required: k.required,
  unit: k.unit, minValue: num(k.minValue), maxValue: num(k.maxValue), options: k.options, sortOrder: k.sortOrder, status: k.status,
});
const serInherited = (k: InspectionCriterion, excluded: { reason: string | null } | undefined) => ({
  id: k.id, code: k.code, label: k.label, description: k.description, responseType: k.responseType, required: k.required,
  unit: k.unit, minValue: num(k.minValue), maxValue: num(k.maxValue), options: k.options, excluded: !!excluded, exclusionReason: excluded?.reason ?? null,
});

/** Formulário de inspeção do componente: critérios do tipo (com os dispensados marcados) + critérios próprios. */
export async function componentInspectionForm(ctx: Ctx, componentId: string) {
  const c = await loadComponent(ctx, componentId);
  const [inherited, exclusions, own] = await Promise.all([
    db.inspectionCriterion.findMany({ where: { typeId: c.typeId, organizationId: ctx.organizationId, status: "ACTIVE" }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] }),
    db.componentCriterionExclusion.findMany({ where: { componentId, organizationId: ctx.organizationId } }),
    db.componentCriterion.findMany({ where: { componentId, organizationId: ctx.organizationId }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] }),
  ]);
  const ex = new Map(exclusions.map((e) => [e.criterionId, e]));
  return { inherited: inherited.map((k) => serInherited(k, ex.get(k.id))), own: own.map(serOwn) };
}

async function loadOwn(ctx: Ctx, id: string) {
  ensureUuid(id, "Critério");
  const k = await db.componentCriterion.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!k) throw notFound("Critério");
  return k;
}

export async function createOwnCriterion(ctx: Ctx, componentId: string, raw: unknown) {
  requireWrite(ctx);
  const input = criterionSchema.parse(raw);
  const c = await loadEditableComponent(ctx, componentId);
  if (await db.componentCriterion.findUnique({ where: { componentId_code: { componentId, code: input.code } } }))
    throw conflict("DUPLICATE_CODE", "Já existe um critério com este código neste componente.", { fields: { code: "Código já utilizado." } });
  if (await db.inspectionCriterion.findFirst({ where: { typeId: c.typeId, code: input.code } }))
    throw conflict("DUPLICATE_CODE", "O tipo deste componente já tem um critério com este código.", { fields: { code: "Código já usado pelo tipo." } });
  return db.$transaction(async (tx) => {
    const max = await tx.componentCriterion.aggregate({ where: { componentId }, _max: { sortOrder: true } });
    const k = await tx.componentCriterion.create({ data: { ...input, componentId, organizationId: ctx.organizationId, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
    await audit(tx, ctx, "component", componentId, "CRITERION_ADD", { criterionId: k.id, code: k.code });
    return serOwn(k);
  });
}

export async function updateOwnCriterion(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = criterionSchema.parse(raw);
  const before = await loadOwn(ctx, id);
  await loadEditableComponent(ctx, before.componentId);
  if (input.code !== before.code && (await db.componentCriterion.findUnique({ where: { componentId_code: { componentId: before.componentId, code: input.code } } })))
    throw conflict("DUPLICATE_CODE", "Já existe um critério com este código neste componente.", { fields: { code: "Código já utilizado." } });
  return db.$transaction(async (tx) => {
    const k = await tx.componentCriterion.update({ where: { id }, data: input });
    const ch = diff({ ...before, minValue: num(before.minValue), maxValue: num(before.maxValue) }, { ...k, minValue: num(k.minValue), maxValue: num(k.maxValue) });
    if (ch) await audit(tx, ctx, "component", before.componentId, "CRITERION_UPDATE", { criterionId: id, ...ch });
    return serOwn(k);
  });
}

export async function setOwnCriterionStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const before = await loadOwn(ctx, id);
  await loadEditableComponent(ctx, before.componentId);
  return db.$transaction(async (tx) => {
    const k = await tx.componentCriterion.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "component", before.componentId, status === "ACTIVE" ? "CRITERION_REACTIVATE" : "CRITERION_DEACTIVATE", { criterionId: id });
    return serOwn(k);
  });
}

/** Dispensa, para este componente, um critério herdado do tipo. */
export async function excludeCriterion(ctx: Ctx, componentId: string, criterionId: string, raw: unknown) {
  requireWrite(ctx);
  const { reason } = exclusionSchema.parse(raw ?? {});
  const c = await loadEditableComponent(ctx, componentId);
  ensureUuid(criterionId, "Critério");
  const k = await db.inspectionCriterion.findFirst({ where: { id: criterionId, organizationId: ctx.organizationId } });
  if (!k || k.typeId !== c.typeId) throw notFound("Critério");
  if (await db.componentCriterionExclusion.findUnique({ where: { componentId_criterionId: { componentId, criterionId } } }))
    throw conflict("ALREADY_EXCLUDED", "Este critério já está dispensado para o componente.");
  await db.$transaction(async (tx) => {
    await tx.componentCriterionExclusion.create({ data: { organizationId: ctx.organizationId, componentId, criterionId, reason } });
    await audit(tx, ctx, "component", componentId, "CRITERION_EXCLUDE", { criterionId, code: k.code, reason });
  });
  return componentInspectionForm(ctx, componentId);
}

export async function includeCriterion(ctx: Ctx, componentId: string, criterionId: string) {
  requireWrite(ctx);
  await loadEditableComponent(ctx, componentId);
  ensureUuid(criterionId, "Critério");
  const e = await db.componentCriterionExclusion.findUnique({ where: { componentId_criterionId: { componentId, criterionId } } });
  if (!e || e.organizationId !== ctx.organizationId) throw notFound("Dispensa");
  await db.$transaction(async (tx) => {
    await tx.componentCriterionExclusion.delete({ where: { id: e.id } });
    await audit(tx, ctx, "component", componentId, "CRITERION_INCLUDE", { criterionId });
  });
  return componentInspectionForm(ctx, componentId);
}

// ═════════════ Fotos de identificação do componente ═════════════

const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"];
const serPhoto = (p: ComponentPhoto) => ({ id: p.id, fileName: p.fileName, mimeType: p.mimeType, sizeBytes: p.sizeBytes, caption: p.caption, status: p.status, createdAt: ts(p.createdAt), url: `/api/component-photos/${p.id}` });

export async function listPhotos(ctx: Ctx, componentId: string, includeInactive = false) {
  await loadComponent(ctx, componentId);
  const rows = await db.componentPhoto.findMany({
    where: { componentId, organizationId: ctx.organizationId, ...(includeInactive ? {} : { status: "ACTIVE" }) },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(serPhoto);
}

export async function addPhoto(ctx: Ctx, componentId: string, file: { name: string; type: string; data: Buffer }, rawCaption: unknown) {
  requireWrite(ctx);
  const caption = photoCaptionSchema.parse(rawCaption ?? null);
  await loadEditableComponent(ctx, componentId);
  const { mime } = validateUpload(file.name, file.type, file.data);
  if (!IMAGE_MIMES.includes(mime)) throw new AppError(422, "VALIDATION", "Envie uma imagem PNG, JPG ou WEBP.");
  const key = await saveFile(ctx.organizationId, `components/${componentId}`, file.data);
  const p = await db.$transaction(async (tx) => {
    const created = await tx.componentPhoto.create({
      data: {
        organizationId: ctx.organizationId, componentId, fileName: safeFileName(file.name), mimeType: mime, sizeBytes: file.data.length,
        sha256: crypto.createHash("sha256").update(file.data).digest("hex"), storageKey: key, caption, uploadedByUserId: ctx.userId,
      },
    });
    await audit(tx, ctx, "component", componentId, "PHOTO_ADD", { photoId: created.id, fileName: created.fileName });
    return created;
  });
  return serPhoto(p);
}

export async function getPhotoFile(ctx: Ctx, id: string) {
  ensureUuid(id, "Foto");
  const p = await db.componentPhoto.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Foto");
  return { data: await readFile(p.storageKey), mimeType: p.mimeType, fileName: p.fileName };
}

/** Remover a foto apenas a oculta (o arquivo e o registro continuam guardados). */
export async function setPhotoStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  ensureUuid(id, "Foto");
  const p = await db.componentPhoto.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!p) throw notFound("Foto");
  await loadEditableComponent(ctx, p.componentId);
  const row = await db.$transaction(async (tx) => {
    const r = await tx.componentPhoto.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "component", p.componentId, status === "ACTIVE" ? "PHOTO_RESTORE" : "PHOTO_REMOVE", { photoId: id });
    return r;
  });
  return serPhoto(row);
}
