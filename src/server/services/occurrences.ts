import type { FieldOccurrence, OccurrenceDiagnosis, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { requireAdmin, requireWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import {
  compareQuery, recommendationSchema, scenarioSchema, diagnosisSchema, evidenceSchema, investigationSchema, ncResolveSchema, nonConformitySchema, occurrenceAnalysisSchema, occurrenceDocumentSchema,
  occurrenceListQuery, reviewSchema, toDate, userCreateSchema, userUpdateSchema,
} from "../validation";
import { day, ts } from "../serializers";
import { hashPassword } from "../auth/password";
import { occurrenceProblems } from "@/lib/field";
import { analysisProblems, diagnosisProblems } from "@/lib/occurrence";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { ensureDefaults } from "./options";
import { num, userNames } from "./campaigns";
import { loadGeometry } from "./field-geometry";
import { assessmentsOf, communicationsOf } from "./priorities";

/**
 * MOD-05 — RF-054 a RF-068: caracterização e classificação das ocorrências registradas em campo (MOD-04),
 * evidências, investigação complementar, diagnóstico/prognóstico e validação técnica.
 * O diagnóstico nunca é gerado automaticamente: é um registro próprio, escrito e enviado por alguém,
 * e só vale depois de aprovado por um revisor técnico (profissional com registro) que não seja quem o enviou.
 */

const first = (p: Record<string, string>) => Object.values(p)[0];

async function loadOcc(ctx: Ctx, id: string, tx: Tx | typeof db = db) {
  ensureUuid(id, "Ocorrência");
  const o = await tx.fieldOccurrence.findFirst({
    where: { id, organizationId: ctx.organizationId },
    include: { record: { include: { campaign: true, component: { select: { id: true, publicCode: true, name: true, tag: true, typeId: true, locationId: true } } } } },
  });
  if (!o) throw notFound("Ocorrência");
  return o;
}
type OccFull = Awaited<ReturnType<typeof loadOcc>>;

const analysisFields = (o: FieldOccurrence) => ({
  title: o.title, description: o.description, manifestationId: o.manifestationId, manifestationText: o.manifestationText, locationDetail: o.locationDetail,
  pointLocationId: o.pointLocationId, irregularityTypeId: o.irregularityTypeId, normReference: o.normReference,
  extentValue: num(o.extentValue), extentUnit: o.extentUnit, extentDescription: o.extentDescription, intensity: o.intensity, distribution: o.distribution,
  causeStatus: o.causeStatus, causeDescription: o.causeDescription, causeBasis: o.causeBasis, mechanismStatus: o.mechanismStatus, mechanismDescription: o.mechanismDescription,
  observedEffects: o.observedEffects, potentialEffects: o.potentialEffects, riskSafety: o.riskSafety, riskHabitability: o.riskHabitability,
  riskFunctionality: o.riskFunctionality, riskDescription: o.riskDescription, evolution: o.evolution, evolutionEvidence: o.evolutionEvidence, previousOccurrenceId: o.previousOccurrenceId,
});

const RISK_ORDER = { NONE: 0, LOW: 1, MEDIUM: 2, HIGH: 3 } as const;
const maxRisk = (o: Pick<FieldOccurrence, "riskSafety" | "riskHabitability" | "riskFunctionality">) =>
  ([o.riskSafety, o.riskHabitability, o.riskFunctionality].filter(Boolean) as (keyof typeof RISK_ORDER)[]).sort((a, b) => RISK_ORDER[b] - RISK_ORDER[a])[0] ?? null;

// ═════════════ Lista (por empreendimento) ═════════════

export async function listOccurrences(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = occurrenceListQuery.parse(raw ?? {});
  const where: Prisma.FieldOccurrenceWhereInput = { organizationId: ctx.organizationId, record: { campaign: { projectId, ...(q.campaignId ? { id: q.campaignId } : {}) } } };
  if (q.status !== "ALL") where.status = q.status ?? "ACTIVE";
  const and: Prisma.FieldOccurrenceWhereInput[] = [];
  if (q.q) and.push({ OR: [
    { publicCode: { contains: q.q, mode: "insensitive" } }, { title: { contains: q.q, mode: "insensitive" } }, { manifestationText: { contains: q.q, mode: "insensitive" } },
    { record: { component: { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { publicCode: { contains: q.q, mode: "insensitive" } }] } } },
  ] });
  const lv = q.risk === "HIGH" ? ["HIGH" as const] : q.risk === "MEDIUM" ? ["HIGH" as const, "MEDIUM" as const] : null;
  if (lv) and.push({ OR: [{ riskSafety: { in: lv } }, { riskHabitability: { in: lv } }, { riskFunctionality: { in: lv } }] });
  if (and.length) where.AND = and;
  if (q.priority === "NONE") where.currentPriority = null;
  else if (q.priority) where.currentPriority = q.priority;
  if (q.immediate) where.immediateRisk = true;
  if (q.investigation === "OPEN") where.investigations = { some: { investigationStatus: { in: ["NEEDED", "REQUESTED", "IN_PROGRESS"] } } };
  if (q.diagnosis === "NONE") where.diagnoses = { none: {} };
  else if (q.diagnosis) where.diagnoses = { some: { diagnosisStatus: q.diagnosis } };
  const rows = await db.fieldOccurrence.findMany({
    where, orderBy: { seq: "asc" }, take: 500,
    include: {
      record: { select: { id: true, campaign: { select: { id: true, code: true, title: true } }, component: { select: { id: true, publicCode: true, name: true, typeId: true, locationId: true } } } },
      manifestation: { select: { name: true } }, irregularityType: { select: { name: true } },
      priorityAssessments: { where: { assessmentStatus: "PROPOSED" }, select: { id: true } },
      recommendations: { where: { status: "ACTIVE" }, select: { id: true } },
      classifications: { include: { classification: { select: { id: true, name: true, kind: true, level: true } } } },
      diagnoses: { where: { diagnosisStatus: { not: "SUPERSEDED" } }, select: { diagnosisStatus: true, outcome: true, revision: true } },
      investigations: { select: { investigationStatus: true } },
      _count: { select: { photos: { where: { status: "ACTIVE" } }, measurements: { where: { status: "ACTIVE" } }, documents: true } },
    },
  });
  const geo = await loadGeometry(ctx, projectId);
  const out = rows.map((o) => {
    const approved = o.diagnoses.find((d) => d.diagnosisStatus === "APPROVED");
    const open = o.diagnoses.find((d) => d.diagnosisStatus !== "APPROVED");
    const p = geo.pathOf(o.record.component.locationId, o.record.component.typeId);
    const openInv = o.investigations.filter((i) => ["NEEDED", "REQUESTED", "IN_PROGRESS"].includes(i.investigationStatus)).length;
    // RF-087: o que ainda falta para a análise estar concluída.
    const pendingReasons = [
      !o.causeStatus && "causa não registrada",
      !o.currentPriority && (o.priorityAssessments.length ? "prioridade aguardando validação" : "prioridade não atribuída"),
      !approved && (open ? `diagnóstico ${open.diagnosisStatus === "IN_REVIEW" ? "em validação" : "em elaboração"}` : "sem diagnóstico"),
      !o.recommendations.length && "sem recomendação técnica",
      openInv > 0 && `${openInv} investigação(ões) pendente(s)`,
    ].filter(Boolean) as string[];
    return {
      system: p.system ? { id: p.system.id, name: p.system.name } : null, where: [p.area?.name, p.floor?.name, p.room?.name].filter(Boolean).join(" › ") || "Sem local",
      _area: p, currentPriority: o.currentPriority, priorityDeadline: day(o.priorityDeadline), immediateRisk: o.immediateRisk, pendingReasons, recommendations: o.recommendations.length,
      id: o.id, publicCode: o.publicCode, title: o.title, status: o.status, campaign: o.record.campaign, component: o.record.component, recordId: o.record.id,
      manifestation: o.manifestation?.name ?? o.manifestationText ?? null, irregularityType: o.irregularityType?.name ?? null,
      classifications: o.classifications.map((c) => c.classification), maxRisk: maxRisk(o), causeStatus: o.causeStatus,
      diagnosis: approved ? { status: "APPROVED", outcome: approved.outcome, pendingRevision: !!open } : open ? { status: open.diagnosisStatus, outcome: open.outcome, pendingRevision: false } : null,
      openInvestigations: o.investigations.filter((i) => ["NEEDED", "REQUESTED", "IN_PROGRESS"].includes(i.investigationStatus)).length,
      evidence: { photos: o._count.photos, measurements: o._count.measurements, documents: o._count.documents },
    };
  });
  // RF-078: filtros por sistema e localização (bloco, pavimento ou ambiente, incluindo o que está abaixo).
  return out
    .filter((o) => !q.systemId || o.system?.id === q.systemId)
    .filter((o) => !q.areaId || o._area.buildingId === q.areaId || o._area.chainIds.includes(q.areaId))
    .filter((o) => !q.pending || o.pendingReasons.length > 0)
    .map(({ _area, ...o }) => o);
}

// ═════════════ Ficha da ocorrência ═════════════

export async function getOccurrence(ctx: Ctx, id: string) {
  const o = await loadOcc(ctx, id);
  const projectId = o.record.campaign.projectId;
  const [geo, full, siblings, recordPhotos, recordMeas, recordAudios] = await Promise.all([
    loadGeometry(ctx, projectId),
    db.fieldOccurrence.findUnique({
      where: { id },
      include: {
        manifestation: { select: { id: true, code: true, name: true } }, irregularityType: { select: { id: true, name: true, builtin: true } },
        pointLocation: { select: { id: true, name: true } },
        previousOccurrence: { select: { id: true, publicCode: true, title: true, record: { select: { campaign: { select: { code: true, title: true } } } } } },
        laterOccurrences: { select: { id: true, publicCode: true, title: true, record: { select: { campaign: { select: { code: true, title: true } } } } } },
        classifications: { include: { classification: { select: { id: true, code: true, name: true, kind: true, level: true } } } },
        normSections: { include: { section: { select: { id: true, ref: true, title: true, edition: { select: { edition: true, norm: { select: { code: true } } } } } } } },
        documents: { include: { document: { select: { id: true, title: true, documentType: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } },
        investigations: { orderBy: { createdAt: "asc" }, include: { document: { select: { id: true, title: true } } } },
        diagnoses: { orderBy: { revision: "desc" }, include: { reviews: { orderBy: { createdAt: "asc" } }, scenarios: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } } },
        recommendations: { orderBy: { seq: "asc" } },
      },
    }),
    // RF-063: ocorrências do mesmo componente em outras campanhas (evidência temporal).
    db.fieldOccurrence.findMany({
      where: { organizationId: ctx.organizationId, id: { not: id }, record: { componentId: o.record.componentId, id: { not: o.recordId } } },
      select: { id: true, publicCode: true, title: true, createdAt: true, record: { select: { campaign: { select: { code: true, title: true } } } } }, orderBy: { createdAt: "desc" },
    }),
    db.fieldPhoto.findMany({ where: { recordId: o.recordId, status: "ACTIVE" }, include: { annotations: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { createdAt: "asc" } }),
    db.fieldMeasurement.findMany({ where: { recordId: o.recordId, status: "ACTIVE" }, include: { instrument: { select: { code: true, name: true } } }, orderBy: { measuredAt: "asc" } }),
    db.fieldAudio.findMany({ where: { recordId: o.recordId, status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
  ]);
  const f = full!;
  const p = geo.pathOf(o.record.component.locationId, o.record.component.typeId);
  const names = await userNames([
    o.createdById, o.updatedById, o.analysisUpdatedById, ...f.documents.map((d) => d.createdById), ...f.investigations.flatMap((i) => [i.createdById, i.updatedById]),
    ...f.diagnoses.flatMap((d) => [d.authorId, d.submittedById, d.approvedById, d.updatedById, ...d.reviews.map((r) => r.reviewerId)]),
    ...recordPhotos.map((x) => x.createdById), ...recordMeas.map((x) => x.createdById), ...f.recommendations.flatMap((r) => [r.createdById, r.updatedById]),
  ]);
  const who = (u: string | null | undefined) => (u ? names.get(u) ?? null : null);
  return {
    id: o.id, publicCode: o.publicCode, status: o.status, recordId: o.recordId,
    currentPriority: o.currentPriority, priorityDeadline: day(o.priorityDeadline), immediateRisk: o.immediateRisk,
    priorities: await assessmentsOf(o.id), communications: await communicationsOf(o.id),
    recommendations: f.recommendations.map((r) => ({ id: r.id, publicCode: r.publicCode, kind: r.kind, title: r.title, description: r.description, suggestedDeadline: day(r.suggestedDeadline), status: r.status, createdBy: who(r.createdById), createdAt: ts(r.createdAt), updatedBy: who(r.updatedById), updatedAt: ts(r.updatedAt) })),
    campaign: { id: o.record.campaign.id, code: o.record.campaign.code, title: o.record.campaign.title, status: o.record.campaign.campaignStatus },
    component: o.record.component, projectId,
    path: { area: p.area?.name ?? null, floor: p.floor?.name ?? null, room: p.room?.name ?? null, system: p.system?.name ?? null, type: p.type?.name ?? null },
    fields: analysisFields(o),
    manifestation: f.manifestation, irregularityType: f.irregularityType, pointLocation: f.pointLocation,
    latitude: num(o.latitude), longitude: num(o.longitude), gpsAccuracyM: num(o.gpsAccuracyM),
    classifications: f.classifications.map((c) => c.classification),
    normSections: f.normSections.map((n) => ({ id: n.section.id, label: `${n.section.edition.norm.code}:${n.section.edition.edition} — ${n.section.ref} ${n.section.title}` })),
    previousOccurrence: f.previousOccurrence, laterOccurrences: f.laterOccurrences, previousCandidates: siblings,
    maxRisk: maxRisk(o),
    created: { by: who(o.createdById), at: ts(o.createdAt), deviceAt: o.deviceCreatedAt ? ts(o.deviceCreatedAt) : null },
    updated: { by: who(o.updatedById), at: ts(o.updatedAt) },
    analysisUpdated: o.analysisUpdatedAt ? { by: who(o.analysisUpdatedById), at: ts(o.analysisUpdatedAt) } : null,
    evidence: {
      photos: recordPhotos.map((x) => ({
        id: x.id, linked: x.occurrenceId === o.id, otherOccurrence: !!x.occurrenceId && x.occurrenceId !== o.id, caption: x.caption, url: `/api/field-files/photo/${x.id}`,
        annotationUrl: x.annotations[0] ? `/api/field-files/annotation/${x.annotations[0].id}` : null, by: who(x.createdById), at: ts(x.createdAt),
      })),
      measurements: recordMeas.map((m) => ({
        id: m.id, linked: m.occurrenceId === o.id, otherOccurrence: !!m.occurrenceId && m.occurrenceId !== o.id, quantity: m.quantity, value: num(m.value), unit: m.unit,
        method: m.method, locationDetail: m.locationDetail, instrument: m.instrument, measuredAt: ts(m.measuredAt), by: who(m.createdById),
      })),
      audios: recordAudios.map((a) => ({ id: a.id, linked: a.occurrenceId === o.id, otherOccurrence: !!a.occurrenceId && a.occurrenceId !== o.id, transcript: a.transcript, transcriptStatus: a.transcriptStatus, url: `/api/field-files/audio/${a.id}` })),
      documents: f.documents.map((d) => ({ linkId: d.id, id: d.document.id, title: d.document.title, type: d.document.documentType.name, note: d.note, by: who(d.createdById), at: ts(d.createdAt) })),
    },
    investigations: f.investigations.map((i) => ({
      id: i.id, kind: i.kind, specialty: i.specialty, justification: i.justification, referredTo: i.referredTo, investigationStatus: i.investigationStatus,
      requestedOn: day(i.requestedOn), dueOn: day(i.dueOn), completedOn: day(i.completedOn), resultSummary: i.resultSummary, document: i.document,
      createdBy: who(i.createdById), createdAt: ts(i.createdAt), updatedBy: who(i.updatedById), updatedAt: ts(i.updatedAt),
    })),
    diagnoses: f.diagnoses.map((d) => ({
      id: d.id, revision: d.revision, limitations: d.limitations, causeSnapshot: d.causeSnapshot, evidenceSnapshot: d.evidenceSnapshot,
      scenarios: d.scenarios.map((x) => ({ id: x.id, title: x.title, assumption: x.assumption, expectedEvolution: x.expectedEvolution, consequences: x.consequences, horizon: x.horizon, basis: x.basis })),
      outcome: d.outcome, conclusion: d.conclusion, basis: d.basis, inconclusiveReason: d.inconclusiveReason,
      prognosisEvolution: d.prognosisEvolution, prognosisConsequences: d.prognosisConsequences, prognosisBasis: d.prognosisBasis, diagnosisStatus: d.diagnosisStatus,
      author: who(d.authorId), submittedBy: who(d.submittedById), submittedById: d.submittedById, submittedAt: d.submittedAt ? ts(d.submittedAt) : null,
      approvedBy: who(d.approvedById), approvedAt: d.approvedAt ? ts(d.approvedAt) : null, approverRegistry: d.approverRegistry,
      createdAt: ts(d.createdAt), updatedBy: who(d.updatedById), updatedAt: ts(d.updatedAt),
      reviews: d.reviews.map((r) => ({ id: r.id, decision: r.decision, comments: r.comments, reviewer: who(r.reviewerId), registry: r.reviewerRegistry, at: ts(r.createdAt) })),
    })),
  };
}

// ═════════════ RF-055 a RF-063: análise ═════════════

export async function updateOccurrenceAnalysis(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, id);
  if (o.status !== "ACTIVE") throw conflict("INACTIVE", "Ocorrência removida em campo: reative-a pelo app antes de analisar.");
  const input = occurrenceAnalysisSchema.parse(raw);
  const { classificationIds, normSectionIds, ...cols } = input;
  const before = analysisFields(o);
  const merged = { ...before, ...cols };
  const p = { ...occurrenceProblems(merged), ...analysisProblems(merged) };
  if (Object.keys(p).length) throw invalid(first(p), p);
  const org = ctx.organizationId;
  const projectId = o.record.campaign.projectId;
  // Referências: tudo da mesma organização / empreendimento / componente.
  if (cols.manifestationId && !(await db.manifestation.findFirst({ where: { id: cols.manifestationId, organizationId: org } }))) throw invalid("Manifestação inexistente.", { manifestationId: "Inválida." });
  if (cols.irregularityTypeId) {
    await ensureDefaults(db, org, "IRREGULARITY_TYPE");
    const t = await db.optionItem.findFirst({ where: { id: cols.irregularityTypeId, organizationId: org, list: "IRREGULARITY_TYPE" } });
    if (!t) throw invalid("Tipo de irregularidade inválido.", { irregularityTypeId: "Inválido." });
  }
  if (cols.pointLocationId && !(await db.location.findFirst({ where: { id: cols.pointLocationId, projectId, organizationId: org } }))) throw invalid("O ponto deve ser um local do mesmo empreendimento.", { pointLocationId: "Local inválido." });
  if (cols.previousOccurrenceId) {
    const prev = await db.fieldOccurrence.findFirst({ where: { id: cols.previousOccurrenceId, organizationId: org }, include: { record: true } });
    if (!prev || prev.record.componentId !== o.record.componentId || prev.recordId === o.recordId)
      throw invalid("A ocorrência anterior deve ser do mesmo componente, registrada em outra campanha.", { previousOccurrenceId: "Inválida." });
  }
  let classRows: { id: string; kind: string }[] = [];
  if (classificationIds) {
    classRows = await db.technicalClassification.findMany({ where: { id: { in: classificationIds }, organizationId: org }, select: { id: true, kind: true } });
    if (classRows.length !== new Set(classificationIds).size) throw invalid("Classificação inexistente.", { classificationIds: "Inválida." });
    const kinds = classRows.filter((c) => c.kind !== "OTHER").map((c) => c.kind);
    if (new Set(kinds).size !== kinds.length) throw invalid("Escolha no máximo uma classificação de cada tipo (gravidade, origem, risco, urgência).", { classificationIds: "Uma por tipo." });
  }
  if (normSectionIds && (await db.normSection.count({ where: { id: { in: normSectionIds }, organizationId: org } })) !== new Set(normSectionIds).size)
    throw invalid("Seção de norma inexistente.", { normSectionIds: "Inválida." });

  return db.$transaction(async (tx) => {
    const touchesField = Object.keys(cols).some((k) => ["title", "description", "manifestationId", "manifestationText", "locationDetail", "extentValue", "extentUnit", "extentDescription", "intensity", "distribution"].includes(k));
    const u = await tx.fieldOccurrence.update({
      where: { id },
      data: { ...cols, analysisUpdatedById: ctx.userId, analysisUpdatedAt: new Date(), ...(touchesField ? { updatedById: ctx.userId, version: { increment: 1 } } : {}) },
    });
    const changes: Record<string, unknown> = diff(before, analysisFields(u)) ?? {};
    if (classificationIds) {
      const cur = await tx.occurrenceClassification.findMany({ where: { occurrenceId: id } });
      const want = new Set(classificationIds);
      await tx.occurrenceClassification.deleteMany({ where: { occurrenceId: id, classificationId: { notIn: [...want] } } });
      const have = new Set(cur.map((c) => c.classificationId));
      const add = [...want].filter((x) => !have.has(x));
      if (add.length) await tx.occurrenceClassification.createMany({ data: add.map((classificationId) => ({ organizationId: org, occurrenceId: id, classificationId })) });
      if (add.length || cur.some((c) => !want.has(c.classificationId))) changes.classificationIds = { from: cur.map((c) => c.classificationId), to: [...want] };
    }
    if (normSectionIds) {
      const cur = await tx.occurrenceNormSection.findMany({ where: { occurrenceId: id } });
      const want = new Set(normSectionIds);
      await tx.occurrenceNormSection.deleteMany({ where: { occurrenceId: id, sectionId: { notIn: [...want] } } });
      const have = new Set(cur.map((c) => c.sectionId));
      const add = [...want].filter((x) => !have.has(x));
      if (add.length) await tx.occurrenceNormSection.createMany({ data: add.map((sectionId) => ({ organizationId: org, occurrenceId: id, sectionId })) });
      if (add.length || cur.some((c) => !want.has(c.sectionId))) changes.normSectionIds = { from: cur.map((c) => c.sectionId), to: [...want] };
    }
    if (Object.keys(changes).length) await audit(tx, ctx, "field_occurrence", id, "ANALYSIS", changes);
    return { id, publicCode: u.publicCode };
  });
}

// ═════════════ RF-064: evidências ═════════════

export async function setEvidence(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, id);
  const v = evidenceSchema.parse(raw);
  const where = { id: v.itemId, organizationId: ctx.organizationId };
  const item = v.kind === "photo" ? await db.fieldPhoto.findFirst({ where }) : v.kind === "audio" ? await db.fieldAudio.findFirst({ where }) : await db.fieldMeasurement.findFirst({ where });
  if (!item || item.recordId !== o.recordId) throw invalid("A evidência precisa ser do mesmo componente, na mesma campanha.");
  if (!v.linked && item.occurrenceId !== id) return { ok: true };
  if (v.linked && item.occurrenceId && item.occurrenceId !== id) throw conflict("LINKED", "Esta evidência já está ligada a outra ocorrência. Desvincule-a lá primeiro.");
  const occurrenceId = v.linked ? id : null;
  return db.$transaction(async (tx) => {
    if (v.kind === "photo") await tx.fieldPhoto.update({ where: { id: item.id }, data: { occurrenceId } });
    else if (v.kind === "audio") await tx.fieldAudio.update({ where: { id: item.id }, data: { occurrenceId, updatedById: ctx.userId, version: { increment: 1 } } });
    else await tx.fieldMeasurement.update({ where: { id: item.id }, data: { occurrenceId, updatedById: ctx.userId, version: { increment: 1 } } });
    await audit(tx, ctx, "field_occurrence", id, v.linked ? "EVIDENCE_LINK" : "EVIDENCE_UNLINK", { kind: v.kind, itemId: item.id });
    return { ok: true };
  });
}

export async function addOccurrenceDocument(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, id);
  const v = occurrenceDocumentSchema.parse(raw);
  const d = await db.document.findFirst({ where: { id: v.documentId, organizationId: ctx.organizationId, projectId: o.record.campaign.projectId } });
  if (!d) throw invalid("O documento deve ser do mesmo empreendimento.", { documentId: "Documento inválido." });
  if (await db.occurrenceDocument.findUnique({ where: { occurrenceId_documentId: { occurrenceId: id, documentId: d.id } } })) throw conflict("DUPLICATE", "Documento já vinculado.");
  return db.$transaction(async (tx) => {
    const l = await tx.occurrenceDocument.create({ data: { organizationId: ctx.organizationId, occurrenceId: id, documentId: d.id, note: v.note, createdById: ctx.userId } });
    await audit(tx, ctx, "field_occurrence", id, "DOCUMENT_LINK", { documentId: d.id, title: d.title, note: v.note });
    return { id: l.id };
  });
}

export async function removeOccurrenceDocument(ctx: Ctx, linkId: string) {
  requireWrite(ctx);
  ensureUuid(linkId, "Vínculo");
  const l = await db.occurrenceDocument.findFirst({ where: { id: linkId, organizationId: ctx.organizationId } });
  if (!l) throw notFound("Vínculo");
  return db.$transaction(async (tx) => {
    await tx.occurrenceDocument.delete({ where: { id: linkId } });
    await audit(tx, ctx, "field_occurrence", l.occurrenceId, "DOCUMENT_UNLINK", { documentId: l.documentId });
    return { ok: true };
  });
}

// ═════════════ RF-065: investigação complementar ═════════════

async function checkInvDoc(ctx: Ctx, o: OccFull, documentId: string | null) {
  if (documentId && !(await db.document.findFirst({ where: { id: documentId, organizationId: ctx.organizationId, projectId: o.record.campaign.projectId } })))
    throw invalid("O documento deve ser do mesmo empreendimento.", { documentId: "Documento inválido." });
}
const invData = (v: ReturnType<typeof investigationSchema.parse>) => ({
  kind: v.kind, specialty: v.specialty, justification: v.justification, referredTo: v.referredTo, investigationStatus: v.investigationStatus,
  requestedOn: v.requestedOn ? toDate(v.requestedOn) : null, dueOn: v.dueOn ? toDate(v.dueOn) : null, completedOn: v.completedOn ? toDate(v.completedOn) : null,
  resultSummary: v.resultSummary, documentId: v.documentId,
});

export async function createInvestigation(ctx: Ctx, occurrenceId: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, occurrenceId);
  const v = investigationSchema.parse(raw);
  await checkInvDoc(ctx, o, v.documentId);
  return db.$transaction(async (tx) => {
    const i = await tx.occurrenceInvestigation.create({ data: { organizationId: ctx.organizationId, occurrenceId, ...invData(v), createdById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "occurrence_investigation", i.id, "CREATE", { occurrenceId, ...v });
    return { id: i.id };
  });
}

export async function updateInvestigation(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(id, "Investigação");
  const cur = await db.occurrenceInvestigation.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!cur) throw notFound("Investigação");
  const o = await loadOcc(ctx, cur.occurrenceId);
  const v = investigationSchema.parse(raw);
  await checkInvDoc(ctx, o, v.documentId);
  return db.$transaction(async (tx) => {
    const u = await tx.occurrenceInvestigation.update({ where: { id }, data: { ...invData(v), updatedById: ctx.userId } });
    await audit(tx, ctx, "occurrence_investigation", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

// ═════════════ RF-066 a RF-068: diagnóstico, prognóstico e validação ═════════════

async function loadDiag(ctx: Ctx, id: string) {
  ensureUuid(id, "Diagnóstico");
  const d = await db.occurrenceDiagnosis.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!d) throw notFound("Diagnóstico");
  return d;
}
const diagContent = (d: OccurrenceDiagnosis) => ({
  limitations: d.limitations, outcome: d.outcome, conclusion: d.conclusion, basis: d.basis, inconclusiveReason: d.inconclusiveReason,
  prognosisEvolution: d.prognosisEvolution, prognosisConsequences: d.prognosisConsequences, prognosisBasis: d.prognosisBasis,
});

/** Novo diagnóstico (rascunho). Se já houver um aprovado, é uma nova revisão que parte do aprovado. */
export async function createDiagnosis(ctx: Ctx, occurrenceId: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, occurrenceId);
  if (o.status !== "ACTIVE") throw conflict("INACTIVE", "Ocorrência removida.");
  const existing = await db.occurrenceDiagnosis.findMany({ where: { occurrenceId }, orderBy: { revision: "desc" } });
  if (existing.some((d) => ["DRAFT", "IN_REVIEW", "RETURNED"].includes(d.diagnosisStatus))) throw conflict("OPEN_DIAGNOSIS", "Já existe um diagnóstico em elaboração ou em validação para esta ocorrência.");
  const approved = existing.find((d) => d.diagnosisStatus === "APPROVED");
  const v = diagnosisSchema.parse(raw ?? {});
  const content = approved && !Object.values(v).some(Boolean) ? diagContent(approved) : v;
  return db.$transaction(async (tx) => {
    const d = await tx.occurrenceDiagnosis.create({
      data: { organizationId: ctx.organizationId, occurrenceId, revision: (existing[0]?.revision ?? 0) + 1, ...content, authorId: ctx.userId, updatedById: ctx.userId },
    });
    await audit(tx, ctx, "occurrence_diagnosis", d.id, "CREATE", { occurrenceId, revision: d.revision, from: approved?.id ?? null });
    return { id: d.id, revision: d.revision };
  });
}

export async function updateDiagnosis(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const d = await loadDiag(ctx, id);
  if (!["DRAFT", "RETURNED"].includes(d.diagnosisStatus)) throw conflict("LOCKED", "Diagnóstico em validação ou aprovado não pode ser alterado. Crie uma nova revisão.");
  const v = diagnosisSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const u = await tx.occurrenceDiagnosis.update({ where: { id }, data: { ...v, updatedById: ctx.userId } });
    await audit(tx, ctx, "occurrence_diagnosis", id, "UPDATE", diff(diagContent(d), diagContent(u)));
    return { id };
  });
}

/** Envia para validação. Exige diagnóstico completo, causa registrada (RF-059) e, se conclusivo, ao menos uma evidência (RF-064). */
export async function submitDiagnosis(ctx: Ctx, id: string) {
  requireWrite(ctx);
  const d = await loadDiag(ctx, id);
  if (!["DRAFT", "RETURNED"].includes(d.diagnosisStatus)) throw conflict("STATUS", "Só um rascunho ou um diagnóstico devolvido pode ser enviado.");
  const p = diagnosisProblems(diagContent(d));
  if (Object.keys(p).length) throw invalid(`Para enviar, complete: ${Object.keys(p).map((k) => ({ outcome: "resultado", conclusion: "conclusão", basis: "fundamentação", inconclusiveReason: "motivo da inconclusão", prognosisBasis: "fundamentação do prognóstico" })[k] ?? k).join(", ")}.`, p);
  const o = await db.fieldOccurrence.findUnique({ where: { id: d.occurrenceId }, include: { _count: { select: { photos: { where: { status: "ACTIVE" } }, measurements: { where: { status: "ACTIVE" } }, documents: true } } } });
  if (!o?.causeStatus) throw invalid("Registre antes a causa provável da ocorrência (hipótese fundamentada ou causa indeterminada).");
  if (d.outcome === "CONCLUSIVE" && !(o._count.photos + o._count.measurements + o._count.documents))
    throw invalid("Um diagnóstico conclusivo precisa de ao menos uma evidência ligada à ocorrência (foto, medida ou documento).");
  // RF-081/RF-082: grava no diagnóstico as causas, o mecanismo e as evidências em que ele se apoia no momento do envio.
  const [photos, meas, docsL] = await Promise.all([
    db.fieldPhoto.findMany({ where: { occurrenceId: o.id, status: "ACTIVE" }, select: { id: true, caption: true, fileName: true } }),
    db.fieldMeasurement.findMany({ where: { occurrenceId: o.id, status: "ACTIVE" }, select: { id: true, quantity: true, value: true, unit: true, method: true } }),
    db.occurrenceDocument.findMany({ where: { occurrenceId: o.id }, include: { document: { select: { id: true, title: true } } } }),
  ]);
  const causeSnapshot = { causeStatus: o.causeStatus, causeDescription: o.causeDescription, causeBasis: o.causeBasis, mechanismStatus: o.mechanismStatus, mechanismDescription: o.mechanismDescription };
  const evidenceSnapshot = {
    photos: photos.map((p) => ({ id: p.id, label: p.caption ?? p.fileName })),
    measurements: meas.map((m) => ({ id: m.id, label: `${m.quantity}: ${String(m.value)} ${m.unit} (${m.method})` })),
    documents: docsL.map((d) => ({ id: d.document.id, label: d.document.title })),
  };
  return db.$transaction(async (tx) => {
    await tx.occurrenceDiagnosis.update({ where: { id }, data: { diagnosisStatus: "IN_REVIEW", submittedById: ctx.userId, submittedAt: new Date(), updatedById: ctx.userId, causeSnapshot, evidenceSnapshot } });
    await audit(tx, ctx, "occurrence_diagnosis", id, "SUBMIT", { revision: d.revision });
    return { id, diagnosisStatus: "IN_REVIEW" };
  });
}

/** RF-068: revisão por profissional autorizado (revisor técnico com registro), que não pode ser quem enviou. */
export async function reviewDiagnosis(ctx: Ctx, id: string, raw: unknown) {
  const d = await loadDiag(ctx, id);
  const me = await db.user.findUnique({ where: { id: ctx.userId } });
  if (!me?.technicalReviewer || !me.professionalRegistry) throw forbidden("Só um revisor técnico autorizado (com registro profissional) pode validar diagnósticos.");
  if (d.diagnosisStatus !== "IN_REVIEW") throw conflict("STATUS", "Este diagnóstico não está aguardando validação.");
  if (d.submittedById === ctx.userId) throw forbidden("Quem enviou o diagnóstico não pode validá-lo. Peça a outro revisor técnico.");
  const v = reviewSchema.parse(raw);
  return db.$transaction(async (tx) => {
    await tx.diagnosisReview.create({ data: { organizationId: ctx.organizationId, diagnosisId: id, decision: v.decision, comments: v.comments, reviewerId: ctx.userId, reviewerRegistry: me.professionalRegistry } });
    if (v.decision === "APPROVED") {
      await tx.occurrenceDiagnosis.updateMany({ where: { occurrenceId: d.occurrenceId, diagnosisStatus: "APPROVED" }, data: { diagnosisStatus: "SUPERSEDED" } });
      await tx.occurrenceDiagnosis.update({ where: { id }, data: { diagnosisStatus: "APPROVED", approvedById: ctx.userId, approvedAt: new Date(), approverRegistry: me.professionalRegistry, updatedById: ctx.userId } });
    } else {
      await tx.occurrenceDiagnosis.update({ where: { id }, data: { diagnosisStatus: "RETURNED", updatedById: ctx.userId } });
    }
    await audit(tx, ctx, "occurrence_diagnosis", id, v.decision === "APPROVED" ? "APPROVE" : "RETURN", { revision: d.revision, comments: v.comments, registry: me.professionalRegistry });
    return { id, diagnosisStatus: v.decision === "APPROVED" ? "APPROVED" : "RETURNED" };
  });
}

// ═════════════ RF-055: não conformidades documentais (separadas das ocorrências de campo) ═════════════

export async function listNonConformities(ctx: Ctx, projectId: string, includeInactive = false) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.documentNonConformity.findMany({
    where: { projectId, organizationId: ctx.organizationId, ...(includeInactive ? {} : { status: "ACTIVE" }) }, orderBy: { seq: "asc" },
    include: {
      document: { select: { id: true, title: true } }, requirement: { select: { id: true, title: true } }, campaign: { select: { id: true, code: true } },
      normSection: { select: { id: true, ref: true, title: true, edition: { select: { edition: true, norm: { select: { code: true } } } } } },
    },
  });
  const names = await userNames(rows.flatMap((r) => [r.createdById, r.updatedById]));
  return rows.map((r) => ({
    id: r.id, publicCode: r.publicCode, title: r.title, description: r.description, normReference: r.normReference, ncStatus: r.ncStatus, resolution: r.resolution,
    resolvedAt: r.resolvedAt ? ts(r.resolvedAt) : null, status: r.status, document: r.document, requirement: r.requirement, campaign: r.campaign,
    normSection: r.normSection ? { id: r.normSection.id, label: `${r.normSection.edition.norm.code}:${r.normSection.edition.edition} — ${r.normSection.ref} ${r.normSection.title}` } : null,
    documentId: r.documentId, requirementId: r.requirementId, campaignId: r.campaignId, normSectionId: r.normSectionId,
    createdBy: names.get(r.createdById) ?? null, createdAt: ts(r.createdAt), updatedBy: names.get(r.updatedById) ?? null, updatedAt: ts(r.updatedAt),
  }));
}

async function checkNcRefs(ctx: Ctx, projectId: string, v: ReturnType<typeof nonConformitySchema.parse>) {
  const org = ctx.organizationId;
  if (v.documentId && !(await db.document.findFirst({ where: { id: v.documentId, projectId, organizationId: org } }))) throw invalid("Documento de outro empreendimento.", { documentId: "Inválido." });
  if (v.requirementId && !(await db.documentRequirement.findFirst({ where: { id: v.requirementId, projectId, organizationId: org } }))) throw invalid("Item do checklist de outro empreendimento.", { requirementId: "Inválido." });
  if (v.campaignId && !(await db.inspectionCampaign.findFirst({ where: { id: v.campaignId, projectId, organizationId: org } }))) throw invalid("Campanha de outro empreendimento.", { campaignId: "Inválida." });
  if (v.normSectionId && !(await db.normSection.findFirst({ where: { id: v.normSectionId, organizationId: org } }))) throw invalid("Seção de norma inexistente.", { normSectionId: "Inválida." });
  if (!v.documentId && !v.requirementId) throw invalid("Indique o documento ou o item do checklist a que a não conformidade se refere.", { documentId: "Informe o documento ou o item do checklist." });
}

export async function createNonConformity(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  await loadActiveProject(db, ctx, projectId);
  const v = nonConformitySchema.parse(raw);
  await checkNcRefs(ctx, projectId, v);
  return db.$transaction(async (tx) => {
    const n = await tx.documentNonConformity.create({ data: { organizationId: ctx.organizationId, projectId, ...v, createdById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "document_nonconformity", n.id, "CREATE", v);
    return { id: n.id, publicCode: n.publicCode };
  });
}

async function loadNc(ctx: Ctx, id: string) {
  ensureUuid(id, "Não conformidade");
  const n = await db.documentNonConformity.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!n) throw notFound("Não conformidade");
  return n;
}

export async function updateNonConformity(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadNc(ctx, id);
  const v = nonConformitySchema.parse(raw);
  await checkNcRefs(ctx, cur.projectId, v);
  return db.$transaction(async (tx) => {
    const u = await tx.documentNonConformity.update({ where: { id }, data: { ...v, updatedById: ctx.userId } });
    await audit(tx, ctx, "document_nonconformity", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

export async function resolveNonConformity(ctx: Ctx, id: string, raw: unknown, reopen = false) {
  requireWrite(ctx);
  await loadNc(ctx, id);
  const data: Prisma.DocumentNonConformityUpdateInput = reopen
    ? { ncStatus: "OPEN", resolution: null, resolvedAt: null }
    : { ncStatus: "RESOLVED", resolution: ncResolveSchema.parse(raw).resolution, resolvedAt: new Date() };
  return db.$transaction(async (tx) => {
    await tx.documentNonConformity.update({ where: { id }, data: { ...data, updatedById: ctx.userId } });
    await audit(tx, ctx, "document_nonconformity", id, reopen ? "REOPEN" : "RESOLVE", { resolution: data.resolution ?? null });
    return { id };
  });
}

export async function setNonConformityStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadNc(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.documentNonConformity.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "document_nonconformity", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

// ═════════════ Usuários (mínimo): equipe e revisores técnicos (RF-068) ═════════════

const serUser = (u: { id: string; name: string; email: string; role: string; status: string; technicalReviewer: boolean; professionalRegistry: string | null; lastLoginAt: Date | null; createdAt: Date }) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, technicalReviewer: u.technicalReviewer, professionalRegistry: u.professionalRegistry,
  lastLoginAt: u.lastLoginAt ? ts(u.lastLoginAt) : null, createdAt: ts(u.createdAt),
});

export async function adminListUsers(ctx: Ctx) {
  requireAdmin(ctx);
  const rows = await db.user.findMany({ where: { organizationId: ctx.organizationId }, orderBy: [{ status: "asc" }, { name: "asc" }] });
  return rows.map(serUser);
}

export async function adminCreateUser(ctx: Ctx, raw: unknown) {
  requireAdmin(ctx);
  const v = userCreateSchema.parse(raw);
  if (await db.user.findUnique({ where: { email: v.email } })) throw conflict("DUPLICATE", "Já existe um usuário com este e-mail.", { fields: { email: "E-mail já cadastrado." } });
  const passwordHash = await hashPassword(v.password);
  return db.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { organizationId: ctx.organizationId, name: v.name, email: v.email, role: v.role, passwordHash, technicalReviewer: v.technicalReviewer, professionalRegistry: v.professionalRegistry } });
    await audit(tx, ctx, "user", u.id, "CREATE", { name: v.name, email: v.email, role: v.role, technicalReviewer: v.technicalReviewer, professionalRegistry: v.professionalRegistry });
    return serUser(u);
  });
}

export async function adminUpdateUser(ctx: Ctx, id: string, raw: unknown) {
  requireAdmin(ctx);
  ensureUuid(id, "Usuário");
  const cur = await db.user.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!cur) throw notFound("Usuário");
  const v = userUpdateSchema.parse(raw);
  if (id === ctx.userId && v.role !== "ADMIN") throw conflict("SELF", "Você não pode remover o próprio perfil de administrador.");
  return db.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id }, data: { name: v.name, role: v.role, technicalReviewer: v.technicalReviewer, professionalRegistry: v.professionalRegistry } });
    await audit(tx, ctx, "user", id, "UPDATE", diff(serUser(cur), serUser(u)));
    return serUser(u);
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

// ═════════════ MOD-07: recomendações, cenários, histórico, comparação, pendências ═════════════

/** RF-084: recomendação técnica (corretiva, preventiva ou investigativa) com código REC próprio. */
export async function createRecommendation(ctx: Ctx, occurrenceId: string, raw: unknown) {
  requireWrite(ctx);
  const o = await loadOcc(ctx, occurrenceId);
  if (o.status !== "ACTIVE") throw conflict("INACTIVE", "Ocorrência removida.");
  const v = recommendationSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const r = await tx.technicalRecommendation.create({ data: { organizationId: ctx.organizationId, occurrenceId, ...v, suggestedDeadline: v.suggestedDeadline ? toDate(v.suggestedDeadline) : null, createdById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "technical_recommendation", r.id, "CREATE", { occurrenceId, ...v });
    return { id: r.id, publicCode: r.publicCode };
  });
}

async function loadRec(ctx: Ctx, id: string) {
  ensureUuid(id, "Recomendação");
  const r = await db.technicalRecommendation.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r) throw notFound("Recomendação");
  return r;
}

export async function updateRecommendation(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadRec(ctx, id);
  const v = recommendationSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const u = await tx.technicalRecommendation.update({ where: { id }, data: { ...v, suggestedDeadline: v.suggestedDeadline ? toDate(v.suggestedDeadline) : null, updatedById: ctx.userId } });
    await audit(tx, ctx, "technical_recommendation", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

export async function setRecommendationStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadRec(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.technicalRecommendation.update({ where: { id }, data: { status, updatedById: ctx.userId } });
    await audit(tx, ctx, "technical_recommendation", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}

/** RF-083: cenários de evolução, editáveis só com o diagnóstico em elaboração. */
export async function saveScenario(ctx: Ctx, diagnosisId: string, scenarioId: string | null, raw: unknown) {
  requireWrite(ctx);
  const d = await loadDiag(ctx, diagnosisId);
  if (!["DRAFT", "RETURNED"].includes(d.diagnosisStatus)) throw conflict("LOCKED", "Diagnóstico enviado ou aprovado: os cenários não podem mudar.");
  const v = scenarioSchema.parse(raw);
  return db.$transaction(async (tx) => {
    if (!scenarioId) {
      const n = await tx.diagnosisScenario.count({ where: { diagnosisId } });
      const x = await tx.diagnosisScenario.create({ data: { organizationId: ctx.organizationId, diagnosisId, ...v, sortOrder: n } });
      await audit(tx, ctx, "occurrence_diagnosis", diagnosisId, "SCENARIO_ADD", v);
      return { id: x.id };
    }
    ensureUuid(scenarioId, "Cenário");
    const cur = await tx.diagnosisScenario.findFirst({ where: { id: scenarioId, diagnosisId } });
    if (!cur) throw notFound("Cenário");
    const u = await tx.diagnosisScenario.update({ where: { id: scenarioId }, data: v });
    await audit(tx, ctx, "occurrence_diagnosis", diagnosisId, "SCENARIO_UPDATE", diff(cur, u));
    return { id: scenarioId };
  });
}

export async function deleteScenario(ctx: Ctx, scenarioId: string) {
  requireWrite(ctx);
  ensureUuid(scenarioId, "Cenário");
  const x = await db.diagnosisScenario.findFirst({ where: { id: scenarioId, organizationId: ctx.organizationId } });
  if (!x) throw notFound("Cenário");
  const d = await loadDiag(ctx, x.diagnosisId);
  if (!["DRAFT", "RETURNED"].includes(d.diagnosisStatus)) throw conflict("LOCKED", "Diagnóstico enviado ou aprovado: os cenários não podem mudar.");
  return db.$transaction(async (tx) => {
    await tx.diagnosisScenario.delete({ where: { id: scenarioId } });
    await audit(tx, ctx, "occurrence_diagnosis", x.diagnosisId, "SCENARIO_REMOVE", { title: x.title });
    return { ok: true };
  });
}

const ACTION_LABELS: Record<string, string> = {
  FIELD_CREATE: "Registrada em campo", FIELD_UPDATE: "Alterada em campo", ANALYSIS: "Análise alterada", EVIDENCE_LINK: "Evidência vinculada", EVIDENCE_UNLINK: "Evidência desvinculada",
  DOCUMENT_LINK: "Documento vinculado", DOCUMENT_UNLINK: "Documento desvinculado", CREATE: "Criado", UPDATE: "Alterado", SUBMIT: "Enviado para validação", APPROVE: "Aprovado",
  RETURN: "Devolvido", VALIDATE: "Prioridade validada", RECLASSIFY: "Prioridade reclassificada", DISCARD: "Proposta descartada", DEACTIVATE: "Desativado", REACTIVATE: "Reativado",
  SCENARIO_ADD: "Cenário incluído", SCENARIO_UPDATE: "Cenário alterado", SCENARIO_REMOVE: "Cenário removido",
};
const ENTITY_LABELS: Record<string, string> = {
  field_occurrence: "Ocorrência", occurrence_diagnosis: "Diagnóstico", priority_assessment: "Prioridade", technical_recommendation: "Recomendação",
  occurrence_investigation: "Investigação", safety_communication: "Comunicação de risco",
};

/** RF-079/RF-086: histórico de tudo o que mudou na ocorrência (campo e escritório), com autor, hora e valores anteriores e novos. */
export async function occurrenceHistory(ctx: Ctx, id: string) {
  await loadOcc(ctx, id);
  const [diags, prios, recs, invs, comms] = await Promise.all([
    db.occurrenceDiagnosis.findMany({ where: { occurrenceId: id }, select: { id: true, revision: true } }),
    db.priorityAssessment.findMany({ where: { occurrenceId: id }, select: { id: true, revision: true } }),
    db.technicalRecommendation.findMany({ where: { occurrenceId: id }, select: { id: true, publicCode: true } }),
    db.occurrenceInvestigation.findMany({ where: { occurrenceId: id }, select: { id: true, kind: true } }),
    db.safetyCommunication.findMany({ where: { occurrenceId: id }, select: { id: true } }),
  ]);
  const label = new Map<string, string>([
    [id, "Ocorrência"], ...diags.map((d) => [d.id, `Diagnóstico rev. ${d.revision}`] as [string, string]), ...prios.map((p) => [p.id, `Prioridade rev. ${p.revision}`] as [string, string]),
    ...recs.map((r) => [r.id, r.publicCode] as [string, string]), ...invs.map((i) => [i.id, `Investigação: ${i.kind}`] as [string, string]), ...comms.map((c) => [c.id, "Comunicação de risco"] as [string, string]),
  ]);
  const rows = await db.auditLog.findMany({ where: { organizationId: ctx.organizationId, entityId: { in: [...label.keys()] } }, orderBy: { createdAt: "desc" }, take: 300 });
  const names = await userNames(rows.map((r) => r.userId));
  return rows.map((r) => ({
    id: r.id, at: ts(r.createdAt), by: r.userId ? names.get(r.userId) ?? null : null, entity: ENTITY_LABELS[r.entityType] ?? r.entityType, target: label.get(r.entityId) ?? null,
    action: ACTION_LABELS[r.action] ?? r.action, changes: r.changes,
  }));
}

/** RF-080: comparação entre duas campanhas do mesmo empreendimento, por componente. */
export async function compareCampaigns(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const q = compareQuery.parse(raw);
  const camps = await db.inspectionCampaign.findMany({ where: { id: { in: [q.a, q.b] }, projectId, organizationId: ctx.organizationId } });
  if (camps.length !== 2) throw invalid("Escolha duas campanhas diferentes deste empreendimento.");
  const byId = new Map(camps.map((c) => [c.id, c]));
  const load = (campaignId: string) => db.fieldOccurrence.findMany({
    where: { organizationId: ctx.organizationId, status: "ACTIVE", record: { campaignId } }, orderBy: { seq: "asc" },
    select: { id: true, publicCode: true, title: true, currentPriority: true, previousOccurrenceId: true, extentValue: true, extentUnit: true, intensity: true, evolution: true,
      record: { select: { condition: true, component: { select: { id: true, publicCode: true, name: true } } } }, manifestation: { select: { name: true } }, manifestationText: true },
  });
  const [A, B] = await Promise.all([load(q.a), load(q.b)]);
  const ser = (o: (typeof A)[number]) => ({ id: o.id, publicCode: o.publicCode, title: o.title, priority: o.currentPriority, manifestation: o.manifestation?.name ?? o.manifestationText ?? null,
    extent: o.extentValue !== null ? `${String(o.extentValue)} ${o.extentUnit ?? ""}`.trim() : null, intensity: o.intensity, evolution: o.evolution, condition: o.record.condition });
  const usedA = new Set<string>();
  const comps = new Map<string, { component: { id: string; publicCode: string; name: string }; pairs: { a: ReturnType<typeof ser> | null; b: ReturnType<typeof ser> | null; link: "LINKED" | "NEW" | "NOT_FOUND"; priorityChange: string | null }[] }>();
  const entry = (c: { id: string; publicCode: string; name: string }) => { if (!comps.has(c.id)) comps.set(c.id, { component: c, pairs: [] }); return comps.get(c.id)!; };
  for (const b of B) {
    const a = A.find((x) => x.id === b.previousOccurrenceId) ?? null;
    if (a) usedA.add(a.id);
    entry(b.record.component).pairs.push({ a: a && ser(a), b: ser(b), link: a ? "LINKED" : "NEW", priorityChange: a && a.currentPriority !== b.currentPriority ? `${a.currentPriority ?? "—"} → ${b.currentPriority ?? "—"}` : null });
  }
  for (const a of A) if (!usedA.has(a.id)) entry(a.record.component).pairs.push({ a: ser(a), b: null, link: "NOT_FOUND", priorityChange: null });
  const list = [...comps.values()].sort((x, y) => x.component.name.localeCompare(y.component.name, "pt-BR"));
  const all = list.flatMap((c) => c.pairs);
  return {
    a: { id: q.a, code: byId.get(q.a)!.code, title: byId.get(q.a)!.title }, b: { id: q.b, code: byId.get(q.b)!.code, title: byId.get(q.b)!.title },
    totals: { a: A.length, b: B.length, linked: all.filter((p) => p.link === "LINKED").length, new: all.filter((p) => p.link === "NEW").length, notFound: all.filter((p) => p.link === "NOT_FOUND").length },
    components: list,
  };
}

/** RF-087: investigações ainda não concluídas no empreendimento. */
export async function pendingInvestigations(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.occurrenceInvestigation.findMany({
    where: { organizationId: ctx.organizationId, investigationStatus: { in: ["NEEDED", "REQUESTED", "IN_PROGRESS"] }, occurrence: { record: { campaign: { projectId } } } },
    include: { occurrence: { select: { id: true, publicCode: true, title: true } } }, orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }],
  });
  const today = new Date().toISOString().slice(0, 10);
  return rows.map((i) => ({ id: i.id, kind: i.kind, investigationStatus: i.investigationStatus, referredTo: i.referredTo, dueOn: day(i.dueOn), overdue: !!i.dueOn && day(i.dueOn)! < today, occurrence: i.occurrence }));
}
