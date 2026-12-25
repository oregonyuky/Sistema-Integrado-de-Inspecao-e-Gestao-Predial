import crypto from "node:crypto";
import type { Prisma, ReportRevision } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { requireAdmin, requireWrite } from "../context";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { audit, diff } from "../audit";
import { reportCreateSchema, reportNewRevisionSchema, reportRevisionSchema, reportTemplateVersionSchema } from "../validation";
import { ts } from "../serializers";
import { ensureUuid, loadActiveProject, loadProject } from "./common";
import { userNames } from "./campaigns";
import { composeReport, templateSections } from "../report/compose";
import { renderDocx, renderPdf } from "../report/render";
import { REPORT_SECTIONS, type ReportContent } from "@/lib/report";

/**
 * MOD-08 — RF-088 a RF-102 e RF-172: laudo de inspeção predial.
 * O laudo é montado a partir dos registros do sistema; na emissão, o conteúdo completo é congelado na revisão
 * (com hash SHA-256) e o PDF e o DOCX daquela revisão passam a ser gerados só a partir dele.
 */

export const DEFAULT_METHODOLOGY =
  "Inspeção predial visual e sensorial dos sistemas construtivos acessíveis, conforme o escopo da campanha, com registro em campo de cada componente " +
  "(cobertura, condição, fotografias e medições quando aplicáveis), análise da documentação disponibilizada e entrevista com os responsáveis pelo uso e pela manutenção. " +
  "As irregularidades constatadas foram caracterizadas, classificadas e priorizadas por profissional habilitado. Não foram realizados ensaios destrutivos, salvo quando indicado.";

// ═════════════ Modelos (RF-088) ═════════════

export async function ensureReportTemplate(tx: Tx | typeof db, organizationId: string) {
  const t = await tx.reportTemplate.findFirst({ where: { organizationId, code: "LAUDO_INSPECAO" }, orderBy: { version: "desc" } });
  if (t) return t;
  return tx.reportTemplate.create({
    data: { organizationId, code: "LAUDO_INSPECAO", name: "Laudo de inspeção predial", version: 1, builtin: true, changeNote: "Modelo padrão do sistema.", sections: REPORT_SECTIONS.map((s) => ({ key: s.key, title: s.title, intro: null })) },
  });
}

const serTemplate = (t: { id: string; code: string; name: string; version: number; sections: Prisma.JsonValue; changeNote: string | null; builtin: boolean; status: string; createdAt: Date }, by: string | null = null) => ({
  id: t.id, code: t.code, name: t.name, version: t.version, changeNote: t.changeNote, builtin: t.builtin, status: t.status, createdAt: ts(t.createdAt), createdBy: by,
  sections: templateSections(t),
});

export async function listReportTemplates(ctx: Ctx) {
  await ensureReportTemplate(db, ctx.organizationId);
  const rows = await db.reportTemplate.findMany({ where: { organizationId: ctx.organizationId }, orderBy: [{ code: "asc" }, { version: "desc" }] });
  const names = await userNames(rows.map((r) => r.createdById));
  return rows.map((t) => serTemplate(t, t.createdById ? names.get(t.createdById) ?? null : null));
}

/** Editar o modelo cria a versão seguinte; as anteriores ficam como estão (e seguem valendo para os laudos que as usaram). */
export async function createTemplateVersion(ctx: Ctx, id: string, raw: unknown) {
  requireAdmin(ctx);
  ensureUuid(id, "Modelo");
  const base = await db.reportTemplate.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!base) throw notFound("Modelo");
  const v = reportTemplateVersionSchema.parse(raw);
  const last = await db.reportTemplate.findFirst({ where: { organizationId: ctx.organizationId, code: base.code }, orderBy: { version: "desc" } });
  const sections = REPORT_SECTIONS.map((s) => { const x = v.sections.find((y) => y.key === s.key); return { key: s.key, title: x?.title ?? s.title, intro: x?.intro ?? null }; });
  return db.$transaction(async (tx) => {
    const t = await tx.reportTemplate.create({ data: { organizationId: ctx.organizationId, code: base.code, name: v.name, version: last!.version + 1, sections, changeNote: v.changeNote, createdById: ctx.userId } });
    await audit(tx, ctx, "report_template", t.id, "CREATE", { code: t.code, version: t.version, from: base.version, changeNote: v.changeNote });
    return { id: t.id, version: t.version };
  });
}

// ═════════════ Laudos ═════════════

async function loadReport(ctx: Ctx, id: string) {
  ensureUuid(id, "Laudo");
  const r = await db.report.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!r) throw notFound("Laudo");
  return r;
}

async function loadRevision(ctx: Ctx, id: string) {
  ensureUuid(id, "Revisão");
  const r = await db.reportRevision.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { report: true, template: true } });
  if (!r) throw notFound("Revisão do laudo");
  return r;
}

export async function listReports(ctx: Ctx, projectId: string) {
  ensureUuid(projectId, "Empreendimento");
  await loadProject(db, ctx, projectId);
  const rows = await db.report.findMany({
    where: { organizationId: ctx.organizationId, projectId },
    include: { campaign: { select: { id: true, code: true, title: true } }, revisions: { select: { id: true, revision: true, state: true, issuedAt: true }, orderBy: { revision: "desc" } } },
    orderBy: { seq: "desc" },
  });
  return rows.map((r) => ({
    id: r.id, publicCode: r.publicCode, title: r.title, status: r.status, campaign: r.campaign, createdAt: ts(r.createdAt),
    current: r.revisions.find((x) => x.state === "ISSUED") ? { ...r.revisions.find((x) => x.state === "ISSUED")!, issuedAt: ts(r.revisions.find((x) => x.state === "ISSUED")!.issuedAt!) } : null,
    draft: r.revisions.find((x) => x.state === "DRAFT") ? { id: r.revisions.find((x) => x.state === "DRAFT")!.id, revision: r.revisions.find((x) => x.state === "DRAFT")!.revision } : null,
    revisions: r.revisions.length,
  }));
}

/** Padrões da primeira revisão: todas as ocorrências ativas da campanha e suas fotos, toda a anamnese ativa e as avaliações finalizadas. */
async function defaultSelection(ctx: Ctx, projectId: string, campaignId: string) {
  const occs = await db.fieldOccurrence.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", record: { campaignId } }, select: { id: true }, orderBy: { seq: "asc" } });
  const [photos, an, evs] = await Promise.all([
    db.fieldPhoto.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", occurrenceId: { in: occs.map((o) => o.id) } }, select: { id: true }, orderBy: { createdAt: "asc" } }),
    db.anamnesisEntry.findMany({ where: { organizationId: ctx.organizationId, projectId, status: "ACTIVE" }, select: { id: true } }),
    db.technicalEvaluation.findMany({ where: { organizationId: ctx.organizationId, projectId, status: "ACTIVE", evaluationStatus: "FINAL" }, select: { id: true } }),
  ]);
  return { occurrenceIds: occs.map((o) => o.id), photoIds: photos.map((p) => p.id), anamnesisIds: an.map((a) => a.id), evaluationIds: evs.map((e) => e.id) };
}

export async function createReport(ctx: Ctx, projectId: string, raw: unknown) {
  requireWrite(ctx);
  ensureUuid(projectId, "Empreendimento");
  const project = await loadActiveProject(db, ctx, projectId);
  const v = reportCreateSchema.parse(raw);
  const camp = await db.inspectionCampaign.findFirst({ where: { id: v.campaignId, organizationId: ctx.organizationId, projectId } });
  if (!camp) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
  const sel = await defaultSelection(ctx, projectId, camp.id);
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { professionalRegistry: true } });
  return db.$transaction(async (tx) => {
    const template = await ensureReportTemplate(tx, ctx.organizationId);
    const r = await tx.report.create({ data: { organizationId: ctx.organizationId, projectId, campaignId: camp.id, title: v.title, createdById: ctx.userId } });
    const rev = await tx.reportRevision.create({
      data: {
        organizationId: ctx.organizationId, reportId: r.id, revision: 0, templateId: template.id, buildingDescription: project.description, methodology: DEFAULT_METHODOLOGY,
        technicalLeadId: me?.professionalRegistry ? ctx.userId : null, ...sel, createdById: ctx.userId, updatedById: ctx.userId,
      },
    });
    await audit(tx, ctx, "report", r.id, "CREATE", { title: v.title, campaignId: camp.id, revisionId: rev.id });
    return { id: r.id, publicCode: r.publicCode, revisionId: rev.id };
  });
}

const serRevision = (r: ReportRevision, names: Map<string, string>) => ({
  id: r.id, revision: r.revision, state: r.state, templateId: r.templateId, revisionReason: r.revisionReason, buildingDescription: r.buildingDescription,
  methodology: r.methodology, procedures: r.procedures, conclusion: r.conclusion, limitations: r.limitations, technicalLeadId: r.technicalLeadId,
  objective: r.objective, siteRepresentative: r.siteRepresentative, documentAnalysis: r.documentAnalysis, overallOpinion: r.overallOpinion,
  technicalLead: r.technicalLeadId ? names.get(r.technicalLeadId) ?? null : null, responsibilityKind: r.responsibilityKind, responsibilityNumber: r.responsibilityNumber,
  occurrenceIds: r.occurrenceIds, photoIds: r.photoIds, anamnesisIds: r.anamnesisIds, evaluationIds: r.evaluationIds, contentSha256: r.contentSha256,
  issuedAt: r.issuedAt ? ts(r.issuedAt) : null, issuedBy: r.issuedById ? names.get(r.issuedById) ?? null : null, supersededAt: r.supersededAt ? ts(r.supersededAt) : null,
  createdBy: names.get(r.createdById) ?? null, createdAt: ts(r.createdAt), updatedBy: names.get(r.updatedById) ?? null, updatedAt: ts(r.updatedAt),
});

export async function getReport(ctx: Ctx, id: string) {
  const r = await loadReport(ctx, id);
  const [campaign, revisions] = await Promise.all([
    db.inspectionCampaign.findUnique({ where: { id: r.campaignId }, select: { id: true, code: true, title: true } }),
    db.reportRevision.findMany({ where: { reportId: id }, orderBy: { revision: "desc" } }),
  ]);
  const names = await userNames(revisions.flatMap((x) => [x.technicalLeadId, x.issuedById, x.createdById, x.updatedById]));
  return { id: r.id, publicCode: r.publicCode, title: r.title, projectId: r.projectId, status: r.status, campaign, revisions: revisions.map((x) => serRevision(x, names)) };
}

/** Opções de seleção da revisão: ocorrências da campanha (com fotos ligadas), anamnese, avaliações e profissionais habilitados. */
export async function reportOptions(ctx: Ctx, id: string) {
  const r = await loadReport(ctx, id);
  const [occs, an, evs, users] = await Promise.all([
    db.fieldOccurrence.findMany({
      where: { organizationId: ctx.organizationId, record: { campaignId: r.campaignId } }, orderBy: { seq: "asc" },
      select: { id: true, publicCode: true, title: true, status: true, currentPriority: true, photos: { where: { status: "ACTIVE" }, select: { id: true, caption: true, mimeType: true }, orderBy: { createdAt: "asc" } } },
    }),
    db.anamnesisEntry.findMany({ where: { organizationId: ctx.organizationId, projectId: r.projectId, status: "ACTIVE" }, select: { id: true, title: true, category: true }, orderBy: { recordedOn: "asc" } }),
    db.technicalEvaluation.findMany({ where: { organizationId: ctx.organizationId, projectId: r.projectId, status: "ACTIVE" }, select: { id: true, title: true, kind: true, evaluationStatus: true }, orderBy: { evaluatedOn: "asc" } }),
    db.user.findMany({ where: { organizationId: ctx.organizationId, status: "ACTIVE", NOT: { professionalRegistry: null } }, select: { id: true, name: true, professionalRegistry: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    occurrences: occs.map((o) => ({ ...o, photos: o.photos.map((p) => ({ ...p, url: `/api/field-files/photo/${p.id}` })) })),
    anamnesis: an, evaluations: evs, professionals: users.filter((u) => u.professionalRegistry?.trim()),
  };
}

async function checkSelection(ctx: Ctx, report: { projectId: string; campaignId: string }, v: ReturnType<typeof reportRevisionSchema.parse>) {
  const org = ctx.organizationId;
  const [occ, ph, an, ev] = await Promise.all([
    db.fieldOccurrence.count({ where: { id: { in: v.occurrenceIds }, organizationId: org, record: { campaignId: report.campaignId } } }),
    db.fieldPhoto.count({ where: { id: { in: v.photoIds }, organizationId: org, occurrenceId: { in: v.occurrenceIds } } }),
    db.anamnesisEntry.count({ where: { id: { in: v.anamnesisIds }, organizationId: org, projectId: report.projectId } }),
    db.technicalEvaluation.count({ where: { id: { in: v.evaluationIds }, organizationId: org, projectId: report.projectId } }),
  ]);
  const uniq = (a: string[]) => new Set(a).size;
  if (occ !== uniq(v.occurrenceIds)) throw invalid("Há ocorrências que não são da campanha do laudo.", { occurrenceIds: "Ocorrência inválida." });
  if (ph !== uniq(v.photoIds)) throw invalid("Há fotos que não estão ligadas às ocorrências escolhidas.", { photoIds: "Foto inválida." });
  if (an !== uniq(v.anamnesisIds)) throw invalid("Há registros de anamnese de outro empreendimento.", { anamnesisIds: "Registro inválido." });
  if (ev !== uniq(v.evaluationIds)) throw invalid("Há avaliações de outro empreendimento.", { evaluationIds: "Avaliação inválida." });
  const t = await db.reportTemplate.findFirst({ where: { id: v.templateId, organizationId: org } });
  if (!t) throw invalid("Modelo inexistente.", { templateId: "Modelo inválido." });
  if (v.technicalLeadId) {
    const u = await db.user.findFirst({ where: { id: v.technicalLeadId, organizationId: org, status: "ACTIVE" }, select: { professionalRegistry: true } });
    if (!u?.professionalRegistry?.trim()) throw invalid("O responsável técnico precisa ser um usuário ativo com registro profissional.", { technicalLeadId: "Sem registro profissional." });
  }
}

/** Edição da revisão em elaboração (RF-089 a RF-100). Revisão emitida não é editada. */
export async function updateRevision(ctx: Ctx, id: string, raw: unknown) {
  requireWrite(ctx);
  const cur = await loadRevision(ctx, id);
  if (cur.state !== "DRAFT") throw conflict("ISSUED", "Revisão emitida não pode ser alterada: crie uma nova revisão.");
  if (cur.report.status !== "ACTIVE") throw conflict("INACTIVE", "Laudo desativado.");
  const { title, ...v } = reportRevisionSchema.parse(raw);
  await checkSelection(ctx, cur.report, { title, ...v });
  return db.$transaction(async (tx) => {
    const u = await tx.reportRevision.update({ where: { id }, data: { ...v, updatedById: ctx.userId } });
    if (title && title !== cur.report.title) {
      await tx.report.update({ where: { id: cur.reportId }, data: { title } });
      await audit(tx, ctx, "report", cur.reportId, "UPDATE", { title: { from: cur.report.title, to: title } });
    }
    await audit(tx, ctx, "report_revision", id, "UPDATE", diff(cur, u));
    return { id };
  });
}

/** Conteúdo para conferência na tela: rascunho montado agora; emitida, o conteúdo congelado. */
export async function revisionContent(ctx: Ctx, id: string): Promise<ReportContent> {
  const r = await loadRevision(ctx, id);
  if (r.state !== "DRAFT") return r.content as unknown as ReportContent;
  return composeReport(ctx, r.report, r, r.template);
}

export function issueProblems(r: Pick<ReportRevision, "conclusion" | "methodology" | "technicalLeadId" | "responsibilityKind" | "responsibilityNumber">) {
  const p: Record<string, string> = {};
  if (!r.methodology?.trim()) p.methodology = "Descreva a metodologia.";
  if (!r.conclusion?.trim()) p.conclusion = "Redija a conclusão.";
  if (!r.technicalLeadId) p.technicalLeadId = "Defina o responsável técnico.";
  if (!r.responsibilityKind) p.responsibilityKind = "Informe o tipo (ART, RRT ou TRT).";
  if (!r.responsibilityNumber?.trim()) p.responsibilityNumber = "Informe o número da ART/RRT.";
  return p;
}

/** RF-098/100/102: emissão pelo responsável técnico; congela o conteúdo e substitui a revisão emitida anterior. */
export async function issueRevision(ctx: Ctx, id: string) {
  requireWrite(ctx);
  const r = await loadRevision(ctx, id);
  if (r.state !== "DRAFT") throw conflict("ISSUED", "Esta revisão já foi emitida.");
  if (r.report.status !== "ACTIVE") throw conflict("INACTIVE", "Laudo desativado.");
  const problems = issueProblems(r);
  if (Object.keys(problems).length) throw invalid(`Emissão bloqueada: ${Object.values(problems).join(" ")}`, problems);
  if (r.technicalLeadId !== ctx.userId) throw forbidden("Só o responsável técnico indicado no laudo pode emiti-lo.");
  const drafts = await db.technicalEvaluation.count({ where: { id: { in: r.evaluationIds }, evaluationStatus: { not: "FINAL" } } });
  if (drafts) throw invalid("Emissão bloqueada: há avaliações de manutenção ou uso ainda em rascunho na seleção. Finalize-as ou retire-as do laudo.", { evaluationIds: "Avaliação em rascunho." });
  const issuedAt = new Date();
  const content = await composeReport(ctx, r.report, r, r.template, { issuedAt });
  const json = JSON.stringify(content);
  const sha = crypto.createHash("sha256").update(json).digest("hex");
  return db.$transaction(async (tx) => {
    const prev = await tx.reportRevision.findFirst({ where: { reportId: r.reportId, state: "ISSUED" } });
    if (prev) {
      await tx.reportRevision.update({ where: { id: prev.id }, data: { state: "SUPERSEDED", supersededAt: issuedAt, updatedById: ctx.userId } });
      await audit(tx, ctx, "report_revision", prev.id, "SUPERSEDE", { by: id });
    }
    await tx.reportRevision.update({ where: { id }, data: { state: "ISSUED", content: JSON.parse(json), contentSha256: sha, issuedAt, issuedById: ctx.userId, updatedById: ctx.userId } });
    await audit(tx, ctx, "report_revision", id, "ISSUE", { revision: r.revision, sha256: sha });
    return { id, revision: r.revision, sha256: sha };
  });
}

/** RF-102: nova revisão a partir da emitida; a emitida continua intacta até a nova ser emitida. */
export async function newRevision(ctx: Ctx, reportId: string, raw: unknown) {
  requireWrite(ctx);
  const rep = await loadReport(ctx, reportId);
  if (rep.status !== "ACTIVE") throw conflict("INACTIVE", "Laudo desativado.");
  const v = reportNewRevisionSchema.parse(raw);
  const all = await db.reportRevision.findMany({ where: { reportId }, orderBy: { revision: "desc" } });
  if (all.some((x) => x.state === "DRAFT")) throw conflict("DRAFT_EXISTS", "Já existe uma revisão em elaboração.");
  const base = all.find((x) => x.state === "ISSUED");
  if (!base) throw conflict("NOT_ISSUED", "Emita a revisão atual antes de abrir outra.");
  const template = await ensureReportTemplate(db, ctx.organizationId);
  return db.$transaction(async (tx) => {
    const n = await tx.reportRevision.create({
      data: {
        organizationId: ctx.organizationId, reportId, revision: all[0].revision + 1, revisionReason: v.reason, templateId: template.id,
        buildingDescription: base.buildingDescription, methodology: base.methodology, procedures: base.procedures, conclusion: base.conclusion, limitations: base.limitations, objective: base.objective, siteRepresentative: base.siteRepresentative, documentAnalysis: base.documentAnalysis, overallOpinion: base.overallOpinion,
        technicalLeadId: base.technicalLeadId, responsibilityKind: base.responsibilityKind, responsibilityNumber: base.responsibilityNumber,
        occurrenceIds: base.occurrenceIds, photoIds: base.photoIds, anamnesisIds: base.anamnesisIds, evaluationIds: base.evaluationIds, createdById: ctx.userId, updatedById: ctx.userId,
      },
    });
    await audit(tx, ctx, "report_revision", n.id, "CREATE", { reportId, revision: n.revision, reason: v.reason, from: base.revision });
    return { id: n.id, revision: n.revision };
  });
}

/** RF-101: PDF ou DOCX da revisão escolhida (emitida: conteúdo congelado; em elaboração: minuta marcada). */
export async function exportRevision(ctx: Ctx, id: string, format: string) {
  if (format !== "pdf" && format !== "docx") throw invalid("Formato inválido: use pdf ou docx.");
  const r = await loadRevision(ctx, id);
  const content = r.state === "DRAFT" ? await composeReport(ctx, r.report, r, r.template) : (r.content as unknown as ReportContent);
  const data = format === "pdf" ? await renderPdf(content) : await renderDocx(content);
  const name = `${r.report.publicCode}-rev${r.revision}${r.state === "DRAFT" ? "-minuta" : ""}.${format}`;
  const mime = format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return { data, name, mime };
}

export async function setReportStatus(ctx: Ctx, id: string, status: "ACTIVE" | "INACTIVE") {
  requireWrite(ctx);
  await loadReport(ctx, id);
  return db.$transaction(async (tx) => {
    await tx.report.update({ where: { id }, data: { status } });
    await audit(tx, ctx, "report", id, status === "ACTIVE" ? "REACTIVATE" : "DEACTIVATE");
    return { id };
  });
}
