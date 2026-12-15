import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { requireWrite } from "../context";
import { conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { evaluationQuery, evaluationSchema, toDate } from "../validation";
import { day, ts } from "../serializers";
import { todayISO } from "@/lib/dates";
import { ensureUuid, loadActiveProject, loadProject } from "./common";

/**
 * RF-170 — Avaliação da manutenção existente; RF-171 — Avaliação do uso.
 * Rascunho editável → finalizada (imutável no serviço e no banco). Uma correção depois de
 * finalizada é feita em uma nova avaliação. A "campanha" (RF-032) ainda não existe no sistema:
 * a referência fica em texto (campaignRef).
 */
const include = {
  recommendations: { orderBy: { sortOrder: "asc" } },
  documents: { include: { document: { select: { id: true, title: true, status: true } } } },
  anamnesis: { include: { entry: { select: { id: true, title: true, category: true, status: true } } } },
} satisfies Prisma.TechnicalEvaluationInclude;
type Row = Prisma.TechnicalEvaluationGetPayload<{ include: typeof include }>;

const serialize = (e: Row) => ({
  id: e.id, projectId: e.projectId, kind: e.kind, title: e.title, campaignRef: e.campaignRef, evaluatedOn: day(e.evaluatedOn), rating: e.rating,
  basis: e.basis, occupation: e.occupation, unavailableInfo: e.unavailableInfo, limitations: e.limitations, conclusion: e.conclusion,
  evaluationStatus: e.evaluationStatus, finalizedAt: e.finalizedAt ? ts(e.finalizedAt) : null, status: e.status,
  recommendations: e.recommendations.map((r) => ({ id: r.id, text: r.text, priority: r.priority })),
  documents: e.documents.map((d) => d.document),
  anamnesis: e.anamnesis.map((a) => a.entry),
  createdAt: ts(e.createdAt), updatedAt: ts(e.updatedAt),
});

async function load(ctx: Ctx, id: string) {
  ensureUuid(id, "Avaliação");
  const e = await db.technicalEvaluation.findFirst({ where: { id, organizationId: ctx.organizationId }, include });
  if (!e) throw notFound("Avaliação");
  return e;
}

export async function listEvaluations(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = evaluationQuery.parse(raw ?? {});
  const rows = await db.technicalEvaluation.findMany({
    where: { projectId, organizationId: ctx.organizationId, ...(q.kind ? { kind: q.kind } : {}), status: q.status === "ALL" ? undefined : q.status === "INACTIVE" ? "INACTIVE" : "ACTIVE" },
    include,
    orderBy: [{ evaluatedOn: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(serialize);
}

export async function getEvaluation(ctx: Ctx, id: string) {
  return serialize(await load(ctx, id));
}

type Input = ReturnType<typeof evaluationSchema.parse>;
async function validateRefs(ctx: Ctx, projectId: string, input: Input, before?: Row) {
  if (input.evaluatedOn > todayISO()) throw invalid("A data da avaliação não pode ser futura.", { evaluatedOn: "Data futura." });
  if (input.kind !== "USE" && input.occupation) throw invalid("Ocupação só se aplica à avaliação do uso.", { occupation: "Só na avaliação do uso." });
  const docIds = [...new Set(input.documentIds)];
  if (docIds.length) {
    const docs = await db.document.findMany({ where: { id: { in: docIds }, organizationId: ctx.organizationId, projectId }, select: { id: true, status: true } });
    const kept = new Set(before?.documents.map((d) => d.documentId) ?? []);
    if (docs.length !== docIds.length || docs.some((d) => d.status !== "ACTIVE" && !kept.has(d.id)))
      throw invalid("Algum documento informado é inválido ou está inativo.", { documentIds: "Documento inválido." });
  }
  const anIds = [...new Set(input.anamnesisIds)];
  if (anIds.length) {
    const rows = await db.anamnesisEntry.findMany({ where: { id: { in: anIds }, organizationId: ctx.organizationId, projectId }, select: { id: true, status: true } });
    const kept = new Set(before?.anamnesis.map((a) => a.entryId) ?? []);
    if (rows.length !== anIds.length || rows.some((r) => r.status !== "ACTIVE" && !kept.has(r.id)))
      throw invalid("Algum registro de anamnese informado é inválido ou está inativo.", { anamnesisIds: "Registro inválido." });
  }
  return { docIds, anIds };
}

const dataOf = (input: Input) => ({
  kind: input.kind, title: input.title, campaignRef: input.campaignRef, evaluatedOn: toDate(input.evaluatedOn), rating: input.rating, basis: input.basis,
  occupation: input.kind === "USE" ? input.occupation : null, unavailableInfo: input.unavailableInfo, limitations: input.limitations, conclusion: input.conclusion,
});

async function writeChildren(tx: Prisma.TransactionClient, ctx: Ctx, evaluationId: string, input: Input, docIds: string[], anIds: string[]) {
  await tx.evaluationRecommendation.deleteMany({ where: { evaluationId } });
  await tx.evaluationDocument.deleteMany({ where: { evaluationId } });
  await tx.evaluationAnamnesis.deleteMany({ where: { evaluationId } });
  if (input.recommendations.length)
    await tx.evaluationRecommendation.createMany({ data: input.recommendations.map((r, i) => ({ organizationId: ctx.organizationId, evaluationId, text: r.text, priority: r.priority, sortOrder: i })) });
  if (docIds.length) await tx.evaluationDocument.createMany({ data: docIds.map((documentId) => ({ organizationId: ctx.organizationId, evaluationId, documentId })) });
  if (anIds.length) await tx.evaluationAnamnesis.createMany({ data: anIds.map((entryId) => ({ organizationId: ctx.organizationId, evaluationId, entryId })) });
}

export async function createEvaluation(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const input = evaluationSchema.parse(raw);
  await loadActiveProject(db, ctx, projectId);
  const { docIds, anIds } = await validateRefs(ctx, projectId, input);
  const id = await db.$transaction(async (tx) => {
    const e = await tx.technicalEvaluation.create({ data: { ...dataOf(input), organizationId: ctx.organizationId, projectId } });
    await writeChildren(tx, ctx, e.id, input, docIds, anIds);
    await audit(tx, ctx, "evaluation", e.id, "CREATE", { projectId, kind: e.kind, title: e.title });
    return e.id;
  });
  return getEvaluation(ctx, id);
}

export async function updateEvaluation(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const input = evaluationSchema.parse(raw);
  const before = await load(ctx, id);
  await loadActiveProject(db, ctx, before.projectId);
  if (before.status !== "ACTIVE") throw conflict("INACTIVE", "Avaliação inativa. Reative-a para editar.");
  if (before.evaluationStatus === "FINAL") throw conflict("FINALIZED", "Avaliação finalizada não pode ser alterada. Registre uma nova avaliação.");
  if (input.kind !== before.kind) throw invalid("O tipo da avaliação não pode ser alterado.", { kind: "Tipo não pode mudar." });
  const { docIds, anIds } = await validateRefs(ctx, before.projectId, input, before);
  await db.$transaction(async (tx) => {
    await tx.technicalEvaluation.update({ where: { id }, data: dataOf(input) });
    await writeChildren(tx, ctx, id, input, docIds, anIds);
    const prev = serialize(before);
    const changes: Record<string, unknown> = {};
    for (const k of ["title", "campaignRef", "evaluatedOn", "rating", "basis", "occupation", "unavailableInfo", "limitations", "conclusion"] as const) {
      const now = k === "evaluatedOn" ? input.evaluatedOn : k === "occupation" && input.kind !== "USE" ? null : input[k];
      if ((prev[k] ?? null) !== (now ?? null)) changes[k] = { from: prev[k], to: now };
    }
    const sig = (a: { text: string; priority: string }[]) => a.map((r) => `${r.priority}:${r.text}`).join("|");
    if (sig(prev.recommendations) !== sig(input.recommendations)) changes.recommendations = { from: prev.recommendations.length, to: input.recommendations.length };
    if (Object.keys(changes).length) await audit(tx, ctx, "evaluation", id, "UPDATE", changes);
  });
  return getEvaluation(ctx, id);
}

/** Finaliza: exige conceito, fundamentação e conclusão. Depois disso o conteúdo não muda. */
export async function finalizeEvaluation(ctx: Ctx, id: string) {
  requireWrite(ctx);
  const e = await load(ctx, id);
  await loadActiveProject(db, ctx, e.projectId);
  if (e.status !== "ACTIVE") throw conflict("INACTIVE", "Avaliação inativa.");
  if (e.evaluationStatus === "FINAL") throw conflict("FINALIZED", "A avaliação já está finalizada.");
  const missing: Record<string, string> = {};
  if (!e.rating) missing.rating = "Informe o conceito.";
  if (!e.basis?.trim()) missing.basis = "Informe a fundamentação.";
  if (!e.conclusion?.trim()) missing.conclusion = "Informe a conclusão.";
  const names: Record<string, string> = { rating: "conceito", basis: "fundamentação", conclusion: "conclusão" };
  if (Object.keys(missing).length) throw invalid(`Para finalizar, preencha: ${Object.keys(missing).map((k) => names[k]).join(", ")}.`, missing);
  await db.$transaction(async (tx) => {
    await tx.technicalEvaluation.update({ where: { id }, data: { evaluationStatus: "FINAL", finalizedAt: new Date(), finalizedByUserId: ctx.userId } });
    await audit(tx, ctx, "evaluation", id, "FINALIZE");
  });
  return getEvaluation(ctx, id);
}

export async function setEvaluationStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  const e = await load(ctx, id);
  await loadActiveProject(db, ctx, e.projectId);
  if (e.status !== status)
    await db.$transaction(async (tx) => {
      await tx.technicalEvaluation.update({ where: { id }, data: { status } });
      await audit(tx, ctx, "evaluation", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    });
  return getEvaluation(ctx, id);
}
