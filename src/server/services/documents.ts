import crypto from "node:crypto";
import type { DocumentCategory, Prisma } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { AppError, conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import {
  analysisSchema, analysisVoidSchema, documentLinkSchema, documentMetaSchema, documentQuery, documentTypeSchema, requirementSchema,
  requirementStatusSchema, toDate,
} from "../validation";
import { day, ts } from "../serializers";
import { readFile, safeFileName, saveFile, validateUpload } from "../storage";
import { todayISO } from "@/lib/dates";
import { ensureUuid, loadActiveProject, loadProject, type Db } from "./common";

/**
 * MOD-03 — Gestão documental.
 * RF-023 checklist · RF-024 upload · RF-025 recebimento · RF-026 classificação · RF-027 análise
 * RF-028 validade · RF-029 vínculo com sistemas/componentes · RF-030 versões preservadas.
 */

export type UploadedFile = { name: string; type: string; data: Buffer };
/** Documentos aceitos: PDF, imagens e planilhas (e documentos de texto já aceitos nos anexos). */
const DOC_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".xlsx", ".xls", ".csv", ".docx", ".txt"];
const EXPIRING_DAYS = 30;

// ═════════════ RF-026: tipos de documento (classificação) ═════════════

/** Tipos prontos (o usuário pode acrescentar outros). [código, nome, classe, exige validade, entra no checklist padrão] */
export const DEFAULT_DOCUMENT_TYPES: [string, string, DocumentCategory, boolean, boolean][] = [
  ["PROJ_ARQ", "Projeto arquitetônico", "PROJECT", false, true],
  ["PROJ_EST", "Projeto estrutural", "PROJECT", false, true],
  ["PROJ_ELE", "Projeto de instalações elétricas", "PROJECT", false, true],
  ["PROJ_HID", "Projeto de instalações hidrossanitárias", "PROJECT", false, true],
  ["PROJ_INC", "Projeto de prevenção e combate a incêndio", "PROJECT", false, true],
  ["MANUAL_USO", "Manual de uso, operação e manutenção", "MANUAL", false, true],
  ["MANUAL_EQUIP", "Manual de equipamento", "MANUAL", false, false],
  ["LAUDO", "Laudo técnico", "REPORT", false, false],
  ["LAUDO_SPDA", "Laudo de SPDA", "REPORT", true, true],
  ["ART", "ART — Anotação de Responsabilidade Técnica", "ART", false, false],
  ["RRT", "RRT — Registro de Responsabilidade Técnica", "RRT", false, false],
  ["CERT_BOMBEIROS", "Certificado do Corpo de Bombeiros (AVCB/CLCB)", "CERTIFICATE", true, true],
  ["HABITESE", "Habite-se", "CERTIFICATE", false, true],
  ["CERT_ELEVADOR", "Certificado de inspeção de elevadores", "CERTIFICATE", true, false],
  ["REG_MANUT", "Registros de manutenção (ordens de serviço, relatórios)", "OTHER", false, true],
];

export async function ensureDocumentTypes(db_: Db, organizationId: string) {
  await db_.documentType.createMany({
    data: DEFAULT_DOCUMENT_TYPES.map(([code, name, category, requiresExpiry, inDefaultChecklist], i) => ({
      organizationId, code, name, category, requiresExpiry, inDefaultChecklist, builtin: true, sortOrder: i,
    })),
    skipDuplicates: true,
  });
}

type DocTypeRow = Prisma.DocumentTypeGetPayload<object>;
const serType = (t: DocTypeRow) => ({
  id: t.id, code: t.code, name: t.name, category: t.category, description: t.description, requiresExpiry: t.requiresExpiry,
  inDefaultChecklist: t.inDefaultChecklist, builtin: t.builtin, status: t.status,
});
const slugCode = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) || "DOC";

export async function listDocumentTypes(ctx: Ctx, q: { status?: string; category?: string } = {}) {
  await ensureDocumentTypes(db, ctx.organizationId);
  const rows = await db.documentType.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(q.status === "ACTIVE" || q.status === "INACTIVE" ? { status: q.status } : {}),
      ...(q.category ? { category: q.category as DocumentCategory } : {}),
    },
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(serType);
}

async function loadType(ctx: Ctx, id: string, field = "documentTypeId", mustBeActive = true) {
  ensureUuid(id, "Tipo de documento");
  const t = await db.documentType.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!t) throw invalid("Tipo de documento inválido.", { [field]: "Tipo inválido." });
  if (mustBeActive && t.status !== "ACTIVE") throw conflict("INACTIVE", "O tipo de documento está inativo.", { fields: { [field]: "Tipo inativo." } });
  return t;
}

export async function createDocumentType(ctx: Ctx, raw: unknown) {
  requireWrite(ctx);
  const input = documentTypeSchema.parse(raw);
  await ensureDocumentTypes(db, ctx.organizationId);
  if (await db.documentType.findFirst({ where: { organizationId: ctx.organizationId, name: { equals: input.name, mode: "insensitive" } } }))
    throw conflict("DUPLICATE_NAME", "Já existe um tipo de documento com este nome.", { fields: { name: "Nome já cadastrado." } });
  let code = input.code ?? slugCode(input.name);
  if (input.code && (await db.documentType.findUnique({ where: { organizationId_code: { organizationId: ctx.organizationId, code } } })))
    throw conflict("DUPLICATE_CODE", "Código já utilizado.", { fields: { code: "Código já utilizado." } });
  for (let i = 2; !input.code && (await db.documentType.findUnique({ where: { organizationId_code: { organizationId: ctx.organizationId, code } } })); i++) code = `${slugCode(input.name)}_${i}`;
  return db.$transaction(async (tx) => {
    const max = await tx.documentType.aggregate({ where: { organizationId: ctx.organizationId }, _max: { sortOrder: true } });
    const t = await tx.documentType.create({
      data: { ...input, code, organizationId: ctx.organizationId, sortOrder: (max._max.sortOrder ?? -1) + 1 },
    });
    await audit(tx, ctx, "document_type", t.id, "CREATE", { code, name: t.name, category: t.category });
    return serType(t);
  });
}

/** Tipos padrão também podem ser ajustados (nome, validade, checklist); o código não muda. */
export async function updateDocumentType(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = documentTypeSchema.parse(raw);
  const before = await loadType(ctx, id, "id", false);
  if (await db.documentType.findFirst({ where: { organizationId: ctx.organizationId, id: { not: id }, name: { equals: input.name, mode: "insensitive" } } }))
    throw conflict("DUPLICATE_NAME", "Já existe um tipo de documento com este nome.", { fields: { name: "Nome já cadastrado." } });
  if (input.code && input.code !== before.code) throw invalid("O código de um tipo não pode ser alterado.", { code: "Código não pode mudar." });
  return db.$transaction(async (tx) => {
    const { code: _c, ...data } = input;
    const t = await tx.documentType.update({ where: { id }, data });
    const changes: Record<string, unknown> = {};
    for (const k of ["name", "category", "description", "requiresExpiry", "inDefaultChecklist"] as const)
      if (before[k] !== t[k]) changes[k] = { from: before[k], to: t[k] };
    if (Object.keys(changes).length) await audit(tx, ctx, "document_type", id, "UPDATE", changes);
    return serType(t);
  });
}

export async function setDocumentTypeStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadType(ctx, id, "id", false);
  return db.$transaction(async (tx) => {
    const t = await tx.documentType.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "document_type", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serType(t);
  });
}

// ═════════════ RF-028: validade ═════════════

export type Validity = { state: "VALID" | "EXPIRING" | "EXPIRED" | "MISSING" | "NONE"; daysLeft: number | null };
export function validityOf(expiryDate: Date | null, requiresExpiry: boolean, today = todayISO()): Validity {
  if (!expiryDate) return { state: requiresExpiry ? "MISSING" : "NONE", daysLeft: null };
  const days = Math.round((expiryDate.getTime() - toDate(today).getTime()) / 86_400_000);
  return { state: days < 0 ? "EXPIRED" : days <= EXPIRING_DAYS ? "EXPIRING" : "VALID", daysLeft: days };
}

// ═════════════ RF-023/025: checklist documental e recebimento ═════════════

const reqInclude = {
  documentType: true,
  documents: { where: { status: "ACTIVE" }, select: { id: true, title: true } },
} satisfies Prisma.DocumentRequirementInclude;
type ReqRow = Prisma.DocumentRequirementGetPayload<{ include: typeof reqInclude }>;
const serReq = (r: ReqRow) => ({
  id: r.id, projectId: r.projectId, title: r.title, description: r.description, mandatory: r.mandatory, notes: r.notes,
  documentType: { id: r.documentType.id, name: r.documentType.name, category: r.documentType.category },
  requestStatus: r.requestStatus, requestedAt: day(r.requestedAt), requestedFrom: r.requestedFrom, dueDate: day(r.dueDate),
  receivedAt: day(r.receivedAt), unavailableReason: r.unavailableReason, status: r.status,
  documents: r.documents, overdue: r.requestStatus === "REQUESTED" && !!r.dueDate && day(r.dueDate)! < todayISO(),
});

async function loadReq(ctx: Ctx, id: string) {
  ensureUuid(id, "Item do checklist");
  const r = await db.documentRequirement.findFirst({ where: { id, organizationId: ctx.organizationId }, include: reqInclude });
  if (!r) throw notFound("Item do checklist");
  return r;
}

export async function listRequirements(ctx: Ctx, projectId: string, q: { status?: string } = {}) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.documentRequirement.findMany({
    where: { projectId, organizationId: ctx.organizationId, status: q.status === "ALL" ? undefined : q.status === "INACTIVE" ? "INACTIVE" : "ACTIVE" },
    include: reqInclude,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const items = rows.map(serReq);
  const active = items.filter((i) => i.status === "ACTIVE");
  const count = (s: string) => active.filter((i) => i.requestStatus === s).length;
  return {
    items,
    summary: { total: active.length, PENDING: count("PENDING"), REQUESTED: count("REQUESTED"), RECEIVED: count("RECEIVED"), UNAVAILABLE: count("UNAVAILABLE"), overdue: active.filter((i) => i.overdue).length },
  };
}

export async function createRequirement(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const input = requirementSchema.parse(raw);
  await loadActiveProject(db, ctx, projectId);
  const t = await loadType(ctx, input.documentTypeId);
  const title = input.title ?? t.name;
  if (await db.documentRequirement.findFirst({ where: { projectId, status: "ACTIVE", title: { equals: title, mode: "insensitive" } } }))
    throw conflict("DUPLICATE", "Este documento já está no checklist.", { fields: { title: "Já existe no checklist." } });
  return db.$transaction(async (tx) => {
    const max = await tx.documentRequirement.aggregate({ where: { projectId }, _max: { sortOrder: true } });
    const r = await tx.documentRequirement.create({
      data: {
        organizationId: ctx.organizationId, projectId, documentTypeId: t.id, title, description: input.description, mandatory: input.mandatory,
        dueDate: input.dueDate ? toDate(input.dueDate) : null, notes: input.notes, sortOrder: (max._max.sortOrder ?? -1) + 1,
      },
      include: reqInclude,
    });
    await audit(tx, ctx, "document_requirement", r.id, "CREATE", { projectId, title, type: t.code });
    return serReq(r);
  });
}

/** Acrescenta ao checklist os tipos marcados como "checklist padrão" que ainda não estão nele. */
export async function applyDefaultChecklist(ctx: Ctx, projectId: string) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  await loadActiveProject(db, ctx, projectId);
  await ensureDocumentTypes(db, ctx.organizationId);
  const types = await db.documentType.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", inDefaultChecklist: true }, orderBy: [{ category: "asc" }, { sortOrder: "asc" }] });
  const existing = await db.documentRequirement.findMany({ where: { projectId, status: "ACTIVE" }, select: { documentTypeId: true } });
  const have = new Set(existing.map((e) => e.documentTypeId));
  const missing = types.filter((t) => !have.has(t.id));
  await db.$transaction(async (tx) => {
    const max = await tx.documentRequirement.aggregate({ where: { projectId }, _max: { sortOrder: true } });
    let order = (max._max.sortOrder ?? -1) + 1;
    for (const t of missing) {
      const r = await tx.documentRequirement.create({ data: { organizationId: ctx.organizationId, projectId, documentTypeId: t.id, title: t.name, sortOrder: order++ } });
      await audit(tx, ctx, "document_requirement", r.id, "CREATE", { projectId, title: t.name, type: t.code, via: "checklist padrão" });
    }
  });
  return { added: missing.length, ...(await listRequirements(ctx, projectId)) };
}

export async function updateRequirement(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = requirementSchema.parse(raw);
  const before = await loadReq(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (before.status !== "ACTIVE") throw conflict("INACTIVE", "Item inativo. Reative-o para editar.");
  const t = input.documentTypeId === before.documentTypeId ? before.documentType : await loadType(ctx, input.documentTypeId);
  const title = input.title ?? t.name;
  if (await db.documentRequirement.findFirst({ where: { projectId: before.projectId, status: "ACTIVE", id: { not: id }, title: { equals: title, mode: "insensitive" } } }))
    throw conflict("DUPLICATE", "Este documento já está no checklist.", { fields: { title: "Já existe no checklist." } });
  return db.$transaction(async (tx) => {
    const r = await tx.documentRequirement.update({
      where: { id },
      data: { documentTypeId: t.id, title, description: input.description, mandatory: input.mandatory, dueDate: input.dueDate ? toDate(input.dueDate) : null, notes: input.notes },
      include: reqInclude,
    });
    const changes: Record<string, unknown> = {};
    if (before.title !== r.title) changes.title = { from: before.title, to: r.title };
    if (before.documentTypeId !== r.documentTypeId) changes.documentTypeId = { from: before.documentTypeId, to: r.documentTypeId };
    if (before.mandatory !== r.mandatory) changes.mandatory = { from: before.mandatory, to: r.mandatory };
    if (day(before.dueDate) !== day(r.dueDate)) changes.dueDate = { from: day(before.dueDate), to: day(r.dueDate) };
    if ((before.description ?? null) !== (r.description ?? null)) changes.description = { from: before.description, to: r.description };
    if ((before.notes ?? null) !== (r.notes ?? null)) changes.notes = { from: before.notes, to: r.notes };
    if (Object.keys(changes).length) await audit(tx, ctx, "document_requirement", id, "UPDATE", changes);
    return serReq(r);
  });
}

/** RF-025: registra a situação (pendente, solicitado, recebido, indisponível). Cada mudança fica na auditoria. */
export async function setRequirementStatus(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = requirementStatusSchema.parse(raw);
  const before = await loadReq(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (before.status !== "ACTIVE") throw conflict("INACTIVE", "Item inativo. Reative-o para editar.");
  const today = todayISO();
  const date = input.date ?? today;
  if (date > today) throw invalid("A data não pode ser futura.", { date: "Data futura." });
  const data: Prisma.DocumentRequirementUpdateInput = { requestStatus: input.requestStatus };
  if (input.notes !== null) data.notes = input.notes;
  if (input.requestStatus === "REQUESTED") {
    data.requestedAt = toDate(date);
    data.requestedFrom = input.requestedFrom;
    if (input.dueDate) data.dueDate = toDate(input.dueDate);
    data.unavailableReason = null;
  } else if (input.requestStatus === "RECEIVED") {
    data.receivedAt = toDate(date);
    data.unavailableReason = null;
  } else if (input.requestStatus === "UNAVAILABLE") {
    data.unavailableReason = input.reason;
  } else {
    data.unavailableReason = null;
  }
  return db.$transaction(async (tx) => {
    const r = await tx.documentRequirement.update({ where: { id }, data, include: reqInclude });
    await audit(tx, ctx, "document_requirement", id, "STATUS", {
      requestStatus: { from: before.requestStatus, to: r.requestStatus }, date, requestedFrom: input.requestedFrom, reason: input.reason,
    });
    return serReq(r);
  });
}

export async function setRequirementRecordStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const before = await loadReq(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (status === "ACTIVE" && (await db.documentRequirement.findFirst({ where: { projectId: before.projectId, status: "ACTIVE", id: { not: id }, title: { equals: before.title, mode: "insensitive" } } })))
    throw conflict("DUPLICATE", "Já existe um item ativo com este nome no checklist.");
  return db.$transaction(async (tx) => {
    const r = await tx.documentRequirement.update({ where: { id }, data: { status }, include: reqInclude });
    await audit(tx, ctx, "document_requirement", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return serReq(r);
  });
}

// ═════════════ RF-024/026/028/029/030: documentos e versões ═════════════

const docInclude = {
  documentType: true,
  requirement: { select: { id: true, title: true } },
  versions: { orderBy: { versionNumber: "desc" } },
  analyses: { orderBy: [{ analyzedOn: "desc" }, { createdAt: "desc" }] },
  links: { include: { system: { select: { id: true, code: true, name: true } }, component: { select: { id: true, publicCode: true, name: true, status: true } } } },
} satisfies Prisma.DocumentInclude;
type DocRow = Prisma.DocumentGetPayload<{ include: typeof docInclude }>;

const serVersion = (v: DocRow["versions"][number]) => ({
  id: v.id, versionNumber: v.versionNumber, fileName: v.fileName, mimeType: v.mimeType, sizeBytes: v.sizeBytes, sha256: v.sha256,
  changeNote: v.changeNote, createdAt: ts(v.createdAt), url: `/api/document-versions/${v.id}/file`,
});
const serAnalysis = (a: DocRow["analyses"][number], versions: DocRow["versions"]) => ({
  id: a.id, result: a.result, summary: a.summary, reservations: a.reservations, analyzedOn: day(a.analyzedOn), analystName: a.analystName,
  versionId: a.versionId, versionNumber: versions.find((v) => v.id === a.versionId)?.versionNumber ?? null,
  status: a.status, voidReason: a.voidReason, createdAt: ts(a.createdAt),
});
function serDoc(d: DocRow, today = todayISO()) {
  const current = d.versions[0];
  const analyses = d.analyses.map((a) => serAnalysis(a, d.versions));
  return {
    id: d.id, projectId: d.projectId, title: d.title, documentNumber: d.documentNumber, issuer: d.issuer, technicalResponsible: d.technicalResponsible,
    issueDate: day(d.issueDate), expiryDate: day(d.expiryDate), notes: d.notes, status: d.status,
    documentType: serType(d.documentType), requirement: d.requirement,
    validity: validityOf(d.expiryDate, d.documentType.requiresExpiry, today),
    currentVersion: current ? serVersion(current) : null,
    versions: d.versions.map(serVersion),
    latestAnalysis: analyses.find((a) => a.status === "ACTIVE") ?? null,
    analyses,
    links: d.links.map((l) => ({ id: l.id, system: l.system, component: l.component })),
    createdAt: ts(d.createdAt), updatedAt: ts(d.updatedAt),
  };
}

async function loadDoc(ctx: Ctx, id: string) {
  ensureUuid(id, "Documento");
  const d = await db.document.findFirst({ where: { id, organizationId: ctx.organizationId }, include: docInclude });
  if (!d) throw notFound("Documento");
  return d;
}
async function loadEditableDoc(ctx: Ctx, id: string) {
  const d = await loadDoc(ctx, id);
  await loadActiveProject(db, ctx, d.projectId);
  if (d.status !== "ACTIVE") throw conflict("INACTIVE", "Documento inativo. Reative-o para editar.");
  return d;
}

export async function listDocuments(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = documentQuery.parse(raw ?? {});
  const where: Prisma.DocumentWhereInput = { projectId, organizationId: ctx.organizationId };
  where.status = q.status === "ALL" ? undefined : q.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
  if (q.documentTypeId) where.documentTypeId = q.documentTypeId;
  if (q.category) where.documentType = { category: q.category };
  if (q.systemId) where.links = { some: { systemId: q.systemId } };
  if (q.componentId) where.links = { some: { componentId: q.componentId } };
  if (q.q) where.OR = [{ title: { contains: q.q, mode: "insensitive" } }, { documentNumber: { contains: q.q, mode: "insensitive" } }, { issuer: { contains: q.q, mode: "insensitive" } }];
  const today = todayISO();
  let items = (await db.document.findMany({ where, include: docInclude, orderBy: [{ createdAt: "desc" }] })).map((d) => serDoc(d, today));
  const all = items;
  if (q.validity) items = items.filter((d) => d.validity.state === q.validity);
  const count = (s: Validity["state"]) => all.filter((d) => d.status === "ACTIVE" && d.validity.state === s).length;
  return { items, summary: { total: all.filter((d) => d.status === "ACTIVE").length, EXPIRED: count("EXPIRED"), EXPIRING: count("EXPIRING"), MISSING: count("MISSING") } };
}

export async function getDocument(ctx: Ctx, id: string) {
  return serDoc(await loadDoc(ctx, id));
}

function checkFile(file: UploadedFile) {
  const { ext, mime } = validateUpload(file.name, file.type, file.data);
  if (!DOC_EXTENSIONS.includes(ext)) throw new AppError(422, "VALIDATION", `Tipo de arquivo não aceito para documentos. Aceitos: ${DOC_EXTENSIONS.join(", ")}.`);
  return mime;
}

async function storeVersion(tx: Prisma.TransactionClient, ctx: Ctx, documentId: string, versionNumber: number, file: UploadedFile, mime: string, changeNote: string | null, key: string) {
  return tx.documentVersion.create({
    data: {
      organizationId: ctx.organizationId, documentId, versionNumber, fileName: safeFileName(file.name), mimeType: mime, sizeBytes: file.data.length,
      sha256: crypto.createHash("sha256").update(file.data).digest("hex"), storageKey: key, changeNote, uploadedByUserId: ctx.userId,
    },
  });
}

/** RF-024: cria o documento com o arquivo (versão 1). Se ligado a um item do checklist, marca-o como recebido. */
export async function createDocument(ctx: Ctx, projectId: string, raw: unknown, file: UploadedFile | null) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const input = documentMetaSchema.parse(raw);
  await loadActiveProject(db, ctx, projectId);
  if (!file) throw invalid("Selecione o arquivo do documento.", { file: "Arquivo obrigatório." });
  const mime = checkFile(file);
  await loadType(ctx, input.documentTypeId);
  let requirement = null as null | Awaited<ReturnType<typeof loadReq>>;
  if (input.requirementId) {
    requirement = await loadReq(ctx, input.requirementId);
    if (requirement.projectId !== projectId) throw invalid("O item do checklist é de outro empreendimento.", { requirementId: "Item inválido." });
    if (requirement.status !== "ACTIVE") throw conflict("INACTIVE", "O item do checklist está inativo.", { fields: { requirementId: "Item inativo." } });
  }
  const key = await saveFile(ctx.organizationId, `documents/${projectId}`, file.data);
  const id = await db.$transaction(async (tx) => {
    const d = await tx.document.create({
      data: {
        organizationId: ctx.organizationId, projectId, requirementId: input.requirementId, documentTypeId: input.documentTypeId, title: input.title,
        documentNumber: input.documentNumber, issuer: input.issuer, technicalResponsible: input.technicalResponsible, notes: input.notes,
        issueDate: input.issueDate ? toDate(input.issueDate) : null, expiryDate: input.expiryDate ? toDate(input.expiryDate) : null,
      },
    });
    const v = await storeVersion(tx, ctx, d.id, 1, file, mime, null, key);
    await audit(tx, ctx, "document", d.id, "CREATE", { projectId, title: d.title, typeId: d.documentTypeId, versionId: v.id, fileName: v.fileName });
    if (requirement && requirement.requestStatus !== "RECEIVED") {
      await tx.documentRequirement.update({ where: { id: requirement.id }, data: { requestStatus: "RECEIVED", receivedAt: toDate(todayISO()), unavailableReason: null } });
      await audit(tx, ctx, "document_requirement", requirement.id, "STATUS", { requestStatus: { from: requirement.requestStatus, to: "RECEIVED" }, documentId: d.id, via: "envio do documento" });
    }
    return d.id;
  });
  return getDocument(ctx, id);
}

export async function updateDocument(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = documentMetaSchema.parse(raw);
  const before = await loadEditableDoc(ctx, id);
  if (input.documentTypeId !== before.documentTypeId) await loadType(ctx, input.documentTypeId);
  if (input.requirementId && input.requirementId !== before.requirementId) {
    const r = await loadReq(ctx, input.requirementId);
    if (r.projectId !== before.projectId || r.status !== "ACTIVE") throw invalid("Item do checklist inválido.", { requirementId: "Item inválido." });
  }
  await db.$transaction(async (tx) => {
    const d = await tx.document.update({
      where: { id },
      data: {
        documentTypeId: input.documentTypeId, requirementId: input.requirementId, title: input.title, documentNumber: input.documentNumber, issuer: input.issuer,
        technicalResponsible: input.technicalResponsible, notes: input.notes,
        issueDate: input.issueDate ? toDate(input.issueDate) : null, expiryDate: input.expiryDate ? toDate(input.expiryDate) : null,
      },
    });
    const changes: Record<string, unknown> = {};
    for (const k of ["documentTypeId", "requirementId", "title", "documentNumber", "issuer", "technicalResponsible", "notes"] as const)
      if ((before[k] ?? null) !== (d[k] ?? null)) changes[k] = { from: before[k], to: d[k] };
    for (const k of ["issueDate", "expiryDate"] as const) if (day(before[k]) !== day(d[k])) changes[k] = { from: day(before[k]), to: day(d[k]) };
    if (Object.keys(changes).length) await audit(tx, ctx, "document", id, "UPDATE", changes);
    if (input.requirementId && input.requirementId !== before.requirementId) {
      const r = await tx.documentRequirement.findUniqueOrThrow({ where: { id: input.requirementId } });
      if (r.requestStatus !== "RECEIVED") {
        await tx.documentRequirement.update({ where: { id: r.id }, data: { requestStatus: "RECEIVED", receivedAt: toDate(todayISO()), unavailableReason: null } });
        await audit(tx, ctx, "document_requirement", r.id, "STATUS", { requestStatus: { from: r.requestStatus, to: "RECEIVED" }, documentId: id, via: "vínculo do documento" });
      }
    }
  });
  return getDocument(ctx, id);
}

/** RF-030: nova versão do arquivo; as anteriores continuam guardadas e baixáveis. */
export async function addDocumentVersion(ctx: Ctx, id: string, file: UploadedFile | null, changeNote: string | null) {
  requireWrite(ctx);
  const d = await loadEditableDoc(ctx, id);
  if (!file) throw invalid("Selecione o arquivo da nova versão.", { file: "Arquivo obrigatório." });
  const mime = checkFile(file);
  const note = changeNote?.trim() ? changeNote.trim().slice(0, 1000) : null;
  const key = await saveFile(ctx.organizationId, `documents/${d.projectId}`, file.data);
  await db.$transaction(async (tx) => {
    const max = await tx.documentVersion.aggregate({ where: { documentId: id }, _max: { versionNumber: true } });
    const v = await storeVersion(tx, ctx, id, (max._max.versionNumber ?? 0) + 1, file, mime, note, key);
    await tx.document.update({ where: { id }, data: { updatedAt: new Date() } });
    await audit(tx, ctx, "document", id, "VERSION_ADD", { versionId: v.id, versionNumber: v.versionNumber, fileName: v.fileName, changeNote: note });
  });
  return getDocument(ctx, id);
}

export async function setDocumentStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const d = await loadDoc(ctx, id);
  await loadActiveProject(db, ctx, d.projectId);
  if (d.status !== status)
    await db.$transaction(async (tx) => {
      await tx.document.update({ where: { id }, data: { status } });
      await audit(tx, ctx, "document", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    });
  return getDocument(ctx, id);
}

export async function getVersionFile(ctx: Ctx, versionId: string) {
  ensureUuid(versionId, "Versão");
  const v = await db.documentVersion.findFirst({ where: { id: versionId, organizationId: ctx.organizationId } });
  if (!v) throw notFound("Versão");
  return { data: await readFile(v.storageKey), mimeType: v.mimeType, fileName: v.fileName };
}

// ───────── RF-029: vínculos ─────────

export async function addDocumentLink(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = documentLinkSchema.parse(raw);
  const d = await loadEditableDoc(ctx, id);
  if (input.systemId) {
    const s = await db.catalogItem.findFirst({ where: { id: input.systemId, organizationId: ctx.organizationId } });
    if (!s || s.kind !== "SYSTEM") throw invalid("Escolha um sistema do catálogo.", { systemId: "Sistema inválido." });
    if (d.links.some((l) => l.system?.id === s.id)) throw conflict("ALREADY_LINKED", "O documento já está vinculado a este sistema.");
  } else {
    const c = await db.component.findFirst({ where: { id: input.componentId!, organizationId: ctx.organizationId } });
    if (!c || c.projectId !== d.projectId) throw invalid("O componente deve ser deste empreendimento.", { componentId: "Componente inválido." });
    if (d.links.some((l) => l.component?.id === c.id)) throw conflict("ALREADY_LINKED", "O documento já está vinculado a este componente.");
  }
  await db.$transaction(async (tx) => {
    const l = await tx.documentLink.create({ data: { organizationId: ctx.organizationId, documentId: id, systemId: input.systemId, componentId: input.componentId } });
    await audit(tx, ctx, "document", id, "LINK_ADD", { linkId: l.id, systemId: input.systemId, componentId: input.componentId });
  });
  return getDocument(ctx, id);
}

export async function removeDocumentLink(ctx: Ctx, linkId: string) {
  requireWrite(ctx);
  ensureUuid(linkId, "Vínculo");
  const l = await db.documentLink.findFirst({ where: { id: linkId, organizationId: ctx.organizationId } });
  if (!l) throw notFound("Vínculo");
  await loadEditableDoc(ctx, l.documentId);
  await db.$transaction(async (tx) => {
    await tx.documentLink.delete({ where: { id: linkId } });
    await audit(tx, ctx, "document", l.documentId, "LINK_REMOVE", { linkId, systemId: l.systemId, componentId: l.componentId });
  });
  return getDocument(ctx, l.documentId);
}

/** Documentos ligados a um componente, diretamente ou pelo seu sistema (usado na ficha do componente). */
export async function documentsForComponent(ctx: Ctx, componentId: string, systemId: string | null) {
  const rows = await db.document.findMany({
    where: {
      organizationId: ctx.organizationId, status: "ACTIVE",
      links: { some: { OR: [{ componentId }, ...(systemId ? [{ systemId }] : [])] } },
    },
    include: docInclude,
    orderBy: { title: "asc" },
  });
  const today = todayISO();
  return rows.map((d) => {
    const s = serDoc(d, today);
    return { id: s.id, projectId: s.projectId, title: s.title, type: s.documentType.name, validity: s.validity, via: d.links.some((l) => l.componentId === componentId) ? "COMPONENT" : "SYSTEM" };
  });
}

// ───────── RF-027: análise documental ─────────

export async function addAnalysis(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = analysisSchema.parse(raw);
  const d = await loadEditableDoc(ctx, id);
  if (input.analyzedOn > todayISO()) throw invalid("A data da análise não pode ser futura.", { analyzedOn: "Data futura." });
  const versionId = input.versionId ?? d.versions[0]?.id ?? null;
  if (versionId && !d.versions.some((v) => v.id === versionId)) throw invalid("A versão informada não é deste documento.", { versionId: "Versão inválida." });
  if (input.result === "CONFORMING_WITH_RESERVATIONS" && !input.reservations)
    throw invalid("Descreva as ressalvas.", { reservations: "Obrigatório quando o resultado tem ressalvas." });
  await db.$transaction(async (tx) => {
    const a = await tx.documentAnalysis.create({
      data: {
        organizationId: ctx.organizationId, documentId: id, versionId, result: input.result, summary: input.summary, reservations: input.reservations,
        analyzedOn: toDate(input.analyzedOn), analystName: input.analystName, createdByUserId: ctx.userId,
      },
    });
    await audit(tx, ctx, "document", id, "ANALYSIS_ADD", { analysisId: a.id, result: a.result, versionId });
  });
  return getDocument(ctx, id);
}

/** Análises não são editadas: uma análise errada é anulada com motivo, e uma nova é registrada. */
export async function voidAnalysis(ctx: Ctx, analysisId: string, raw: unknown) {
  requireWrite(ctx);
  const { reason } = analysisVoidSchema.parse(raw);
  ensureUuid(analysisId, "Análise");
  const a = await db.documentAnalysis.findFirst({ where: { id: analysisId, organizationId: ctx.organizationId } });
  if (!a) throw notFound("Análise");
  await loadEditableDoc(ctx, a.documentId);
  if (a.status !== "ACTIVE") throw conflict("ALREADY_VOID", "Esta análise já foi anulada.");
  await db.$transaction(async (tx) => {
    await tx.documentAnalysis.update({ where: { id: analysisId }, data: { status: "INACTIVE", voidReason: reason } });
    await audit(tx, ctx, "document", a.documentId, "ANALYSIS_VOID", { analysisId, reason });
  });
  return getDocument(ctx, a.documentId);
}
