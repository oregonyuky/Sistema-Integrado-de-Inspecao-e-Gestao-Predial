import crypto from "node:crypto";
import zlib from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncFile, syncOps } from "@/server/services/field-sync";
import { createAnamnesis } from "@/server/services/anamnesis";
import { createEvaluation, finalizeEvaluation } from "@/server/services/evaluations";
import { adminCreateUser, createRecommendation, setEvidence, updateOccurrenceAnalysis } from "@/server/services/occurrences";
import { createAssessment, listPriorityCriteria, validateAssessment } from "@/server/services/priorities";
import {
  createReport, createTemplateVersion, exportRevision, getReport, issueRevision, listReportTemplates, newRevision, reportOptions, revisionContent, updateRevision,
} from "@/server/services/reports";
import type { Ctx } from "@/server/context";
import { renderDocx } from "@/server/report/render";
import type { ReportContent } from "@/lib/report";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000400000003008020000002e29eb480000005749444154785eedd10109002100044135cd6732a701e5532cc24c823b769efd8d97ad97c7ff1ca8295053a0a6404d819a0235056a0ad414a8295053a0a6404d819a0235056a0ad414a8295053a0a6404d819a0235056a17c05e019676d5efb20000000049454e44ae426082", "hex");

/** Texto de um DOCX: extrai word/document.xml do ZIP (deflate) sem bibliotecas extras. */
function docxXml(buf: Buffer) {
  let i = 0;
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i)) >= 0) {
    const method = buf.readUInt16LE(i + 8); const size = buf.readUInt32LE(i + 18); const nameLen = buf.readUInt16LE(i + 26); const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString();
    const start = i + 30 + nameLen + extra;
    if (name === "word/document.xml") { const data = buf.subarray(start, start + size); return (method === 8 ? zlib.inflateRawSync(data) : data).toString("utf8"); }
    i = start;
  }
  return "";
}
/** Texto aproximado de um PDF do pdfkit: descomprime os fluxos e junta as strings hexadecimais. */
function pdfText(buf: Buffer) {
  const s = buf.toString("latin1"); let out = ""; let i = 0;
  while ((i = s.indexOf(">>\nstream\n", i)) >= 0) {
    i += 3;
    const end = s.indexOf("\nendstream", i);
    if (end < 0) break;
    try {
      const raw = zlib.inflateSync(Buffer.from(s.slice(i + 7, end), "latin1")).toString("latin1");
      out += [...raw.matchAll(/<([0-9a-f]+)>/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join("") + "\n";
    } catch { /* fluxo não comprimido (imagem) */ }
    i = end + 10;
  }
  return out;
}

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const hid = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "HID", name: "Hidráulica" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  await selectProjectSystem(org.admin, project.id, { systemId: hid.id });
  const q1 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro geral", locationId: f1.id });
  const q2 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro da bomba", locationId: f1.id });
  const rv = await adminCreateUser(org.admin, { name: `${name} Engenheira`, email: `eng-${uid()}@t.test`, role: "EDITOR", password: "senha-de-teste-123", technicalReviewer: true, professionalRegistry: "CREA-SP 123456" });
  const eng: Ctx = { organizationId: org.orgId, userId: rv.id, role: "EDITOR" };
  const c = await createCampaign(org.admin, project.id, { title: "Inspeção 2026", scopeDescription: "Instalações elétricas", plannedStart: "2026-12-01", plannedEnd: "2026-12-20", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [ele.id] });
  await generateRoute(org.admin, c.id);
  const pkg = await campaignPackage(org.editor, c.id);
  const rec1 = pkg.records.find((r) => r.componentId === q1.id)!.id;
  const rec2 = pkg.records.find((r) => r.componentId === q2.id)!.id;
  const o1 = uid();
  const fieldsOf = (id: string) => pkg.records.find((r) => r.id === id)!.fields;
  const res = await syncOps(org.editor, c.id, { ops: [
    { opId: uid(), kind: "occurrence.set", at: now(), id: o1, recordId: rec1, base: null, changes: { title: "Corrosão na porta do quadro" } },
    { opId: uid(), kind: "record.set", at: now(), id: rec1, base: fieldsOf(rec1), changes: { coverage: "COMPLETE", condition: "POOR" } },
    { opId: uid(), kind: "record.set", at: now(), id: rec2, base: fieldsOf(rec2), changes: { coverage: "INACCESSIBLE", coverageJustification: "Casa de bombas trancada" } },
  ] });
  expect(res.results.map((r) => r.result)).toEqual(["APPLIED", "APPLIED", "APPLIED"]);
  const photoId = uid();
  expect((await syncFile(org.editor, c.id, { opId: uid(), kind: "photo.add", at: now(), id: photoId, recordId: rec1, fileName: "porta.png", mimeType: "image/png", caption: "Porta corroída" }, { data: png })).result).toBe("APPLIED");
  await setEvidence(org.editor, o1, { kind: "photo", itemId: photoId, linked: true });
  await updateOccurrenceAnalysis(org.editor, o1, { causeStatus: "HYPOTHESIS", causeDescription: "Pintura danificada e umidade", causeBasis: "Corrosão nas dobradiças", riskSafety: "MEDIUM" });
  const crit = await listPriorityCriteria(org.viewer);
  const a = await createAssessment(org.editor, o1, { priority: "P2", criterionId: crit[1].id, justification: "Porta emperrando, sem exposição de partes vivas.", treatmentDeadline: "2027-03-01" });
  await validateAssessment(eng, a.id);
  await createRecommendation(org.editor, o1, { kind: "CORRECTIVE", title: "Substituir dobradiças", description: "Trocar dobradiças e repintar.", suggestedDeadline: "2027-02-15" });
  await createAnamnesis(org.editor, project.id, { category: "MAINTENANCE", title: "Troca do quadro em 2019", description: "Quadro geral substituído pela construtora." });
  const ev = await createEvaluation(org.editor, project.id, { kind: "MAINTENANCE", title: "Manutenção elétrica", evaluatedOn: "2026-12-10", rating: "PARTIALLY_ADEQUATE", basis: "Sem plano formal.", limitations: "Sem acesso aos registros de 2020.", conclusion: "Manutenção corretiva apenas.", recommendations: [{ text: "Implantar plano de manutenção." }] });
  await finalizeEvaluation(org.editor, ev.id);
  return { org, project, c, o1, photoId, eng, ev };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-08 laudo", () => {
  let s: S; let reportId = ""; let rev0 = "";
  beforeAll(async () => { s = await scenario("Laudo"); });

  it("modelo estruturado e versionado: editar cria nova versão, a anterior não muda (RF-088)", async () => {
    const [t] = await listReportTemplates(s.org.viewer);
    expect(t).toMatchObject({ code: "LAUDO_INSPECAO", version: 1 });
    expect(t.sections.map((x) => x.key)).toContain("responsabilidade");
    expect((await err(createTemplateVersion(s.org.editor, t.id, {}))).status).toBe(403);
    const v2 = await createTemplateVersion(s.org.admin, t.id, { name: "Laudo de inspeção predial", changeNote: "Texto de abertura da metodologia.", sections: [{ key: "metodologia", title: "Metodologia", intro: "Inspeção conforme a ABNT NBR 16747." }] });
    expect(v2.version).toBe(2);
    const all = await listReportTemplates(s.org.viewer);
    expect(all.find((x) => x.version === 1)!.sections.find((x) => x.key === "metodologia")!.intro).toBeNull();
    await expect(db.reportTemplate.update({ where: { id: t.id }, data: { name: "x" } })).rejects.toThrow(/integrity/);
  });

  it("cria o laudo da campanha com seleção padrão e consolida os dados do sistema (RF-089 a RF-097, RF-172)", async () => {
    const r = await createReport(s.org.editor, s.project.id, { campaignId: s.c.id, title: "Laudo de inspeção predial 2026" });
    expect(r.publicCode).toMatch(/^LAU-\d{6}$/);
    reportId = r.id; rev0 = r.revisionId;
    const g = await getReport(s.org.viewer, r.id);
    expect(g.revisions[0]).toMatchObject({ revision: 0, state: "DRAFT", occurrenceIds: [s.o1], photoIds: [s.photoId], evaluationIds: [s.ev.id] });
    const c = await revisionContent(s.org.viewer, rev0);
    expect(c.meta.draft).toBe(true);
    expect(c.identification.client[0][1]).toBeTruthy();
    expect(c.methodology.campaign.map((x) => x[0])).toContain("Campanha");
    expect(c.anamnesis[0].title).toBe("Troca do quadro em 2019");
    expect(c.scope.notInspected.map((x) => x.reason).join(" ")).toContain("Casa de bombas trancada");
    expect(c.scope.notInspected.find((x) => x.item === "Hidráulica")!.reason).toBe("Fora do escopo desta campanha");
    const o = c.occurrences[0];
    expect(o).toMatchObject({ title: "Corrosão na porta do quadro", system: "Elétrica", priority: { level: "Prioridade 2", deadline: "01/03/2027" }, diagnosis: null });
    expect(o.photos).toHaveLength(1);
    expect(c.recommendations[0]).toMatchObject({ priority: "Prioridade 2", title: "Substituir dobradiças" });
    expect(c.evaluations[0]).toMatchObject({ rating: "Parcialmente adequado", limitations: "Sem acesso aos registros de 2020." });
    expect(c.limitations.automatic.join(" ")).toContain("sem diagnóstico aprovado");
    expect(c.limitations.automatic.join(" ")).toContain("Sem acesso aos registros de 2020.");
    expect((await reportOptions(s.org.viewer, r.id)).professionals.map((p) => p.id)).toContain(s.eng.userId);
  });

  it("seleção validada: ocorrência ou foto de outra campanha não entram", async () => {
    const other = await scenario("Outro");
    const base = { templateId: (await listReportTemplates(s.org.viewer))[0].id, occurrenceIds: [s.o1], photoIds: [s.photoId], anamnesisIds: [], evaluationIds: [] };
    expect(fields(await err(updateRevision(s.org.editor, rev0, { ...base, occurrenceIds: [other.o1] }))).occurrenceIds).toBeTruthy();
    expect(fields(await err(updateRevision(s.org.editor, rev0, { ...base, photoIds: [other.photoId] }))).photoIds).toBeTruthy();
    expect(fields(await err(updateRevision(s.org.editor, rev0, { ...base, technicalLeadId: s.org.editor.userId }))).technicalLeadId).toBeTruthy();
  });

  it("exporta PDF e DOCX que abrem, com os dados da revisão (RF-101)", async () => {
    const pdf = await exportRevision(s.org.viewer, rev0, "pdf");
    expect(pdf.name).toMatch(/^LAU-\d{6}-rev0-minuta\.pdf$/);
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.data.subarray(-6).toString()).toContain("%%EOF");
    expect((pdf.data.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(2);
    expect(pdf.data.toString("latin1")).toContain("/Subtype /Image");
    const text = pdfText(pdf.data);
    expect(text).toContain("MINUTA");
    expect(text).toContain("Corros");
    const docx = await exportRevision(s.org.viewer, rev0, "docx");
    expect(docx.data.subarray(0, 2).toString()).toBe("PK");
    const xml = docxXml(docx.data);
    expect(xml).toContain("Corrosão na porta do quadro");
    expect(xml).toContain("Manutenção elétrica");
    expect(xml).toContain("<w:drawing>");
    expect((await err(exportRevision(s.org.viewer, rev0, "xls"))).status).toBe(422);
  });

  it("emissão exige conclusão, responsável técnico com registro e ART/RRT, e é feita pelo responsável (RF-098, RF-100)", async () => {
    let e = await err(issueRevision(s.eng, rev0));
    expect(e.status).toBe(422);
    expect(e.message).toContain("Emissão bloqueada");
    expect(Object.keys(fields(e))).toEqual(expect.arrayContaining(["conclusion", "technicalLeadId", "responsibilityNumber"]));
    const tpl = (await listReportTemplates(s.org.viewer)).find((t) => t.version === 2)!;
    const payload = { title: "Laudo de inspeção predial 2026", templateId: tpl.id, methodology: "Inspeção visual.", conclusion: "A edificação apresenta condição regular; tratar a corrosão no prazo indicado.", limitations: "Casa de bombas sem acesso.", technicalLeadId: s.eng.userId, responsibilityKind: "ART", responsibilityNumber: "2620261234567", occurrenceIds: [s.o1], photoIds: [s.photoId], anamnesisIds: [], evaluationIds: [s.ev.id] };
    await updateRevision(s.org.editor, rev0, payload);
    e = await err(issueRevision(s.org.editor, rev0));
    expect(e.status).toBe(403);
    // Banco: emitir sem ser o responsável técnico não passa.
    await expect(db.reportRevision.update({ where: { id: rev0 }, data: { state: "ISSUED", content: {}, contentSha256: "x".repeat(64), issuedAt: new Date(), issuedById: s.org.editor.userId } })).rejects.toThrow(/responsável técnico/);
    const i = await issueRevision(s.eng, rev0);
    expect(i.sha256).toMatch(/^[0-9a-f]{64}$/);
    const c = await revisionContent(s.org.viewer, rev0);
    expect(c.meta).toMatchObject({ draft: false, template: { version: 2 } });
    expect(c.sections.find((x) => x.key === "metodologia")!.intro).toContain("16747");
    expect(c.responsibility).toMatchObject({ registry: "CREA-SP 123456", kind: "ART", number: "2620261234567" });
    const pdf = await exportRevision(s.org.viewer, rev0, "pdf");
    expect(pdf.name).toMatch(/rev0\.pdf$/);
    expect(pdfText(pdf.data)).not.toContain("MINUTA");
  });

  it("versão emitida é imutável; nova revisão não altera a anterior (RF-102)", async () => {
    const before = await revisionContent(s.org.viewer, rev0);
    expect((await err(updateRevision(s.org.editor, rev0, { templateId: (await listReportTemplates(s.org.viewer))[0].id, occurrenceIds: [], photoIds: [], anamnesisIds: [], evaluationIds: [] }))).code).toBe("ISSUED");
    await expect(db.reportRevision.update({ where: { id: rev0 }, data: { conclusion: "outra" } })).rejects.toThrow(/emitida não pode ser alterada/);
    await expect(db.reportRevision.delete({ where: { id: rev0 } })).rejects.toThrow(/integrity/);
    expect(fields(await err(newRevision(s.org.editor, reportId, {}))).reason).toBeTruthy();
    const n = await newRevision(s.org.editor, reportId, { reason: "Inclusão do diagnóstico aprovado." });
    expect(n.revision).toBe(1);
    expect((await err(newRevision(s.org.editor, reportId, { reason: "outra" }))).code).toBe("DRAFT_EXISTS");
    // Dados mudam depois da emissão: a revisão 0 continua igual.
    await updateOccurrenceAnalysis(s.org.editor, s.o1, { title: "Corrosão generalizada na porta" });
    const r1 = (await getReport(s.org.viewer, reportId)).revisions.find((x) => x.revision === 1)!;
    await updateRevision(s.org.editor, r1.id, { templateId: (await listReportTemplates(s.org.viewer))[0].id, methodology: "Inspeção visual.", conclusion: "Revisada: corrosão generalizada.", technicalLeadId: s.eng.userId, responsibilityKind: "ART", responsibilityNumber: "2620261234567", occurrenceIds: [s.o1], photoIds: [s.photoId], anamnesisIds: [], evaluationIds: [s.ev.id] });
    await issueRevision(s.eng, r1.id);
    const after0 = await revisionContent(s.org.viewer, rev0);
    expect(after0).toEqual(before);
    expect(after0.occurrences[0].title).toBe("Corrosão na porta do quadro");
    expect((await revisionContent(s.org.viewer, r1.id)).occurrences[0].title).toBe("Corrosão generalizada na porta");
    const g = await getReport(s.org.viewer, reportId);
    expect(g.revisions.map((x) => [x.revision, x.state])).toEqual([[1, "ISSUED"], [0, "SUPERSEDED"]]);
    expect(docxXml((await exportRevision(s.org.viewer, rev0, "docx")).data)).toContain("Corrosão na porta do quadro");
  });

  it("avaliação em rascunho bloqueia a emissão; isolamento entre organizações", async () => {
    const draft = await createEvaluation(s.org.editor, s.project.id, { kind: "USE", title: "Uso", evaluatedOn: "2026-12-11" });
    const n = await newRevision(s.org.editor, reportId, { reason: "Avaliação de uso." });
    await updateRevision(s.org.editor, n.id, { templateId: (await listReportTemplates(s.org.viewer))[0].id, methodology: "x", conclusion: "x", technicalLeadId: s.eng.userId, responsibilityKind: "RRT", responsibilityNumber: "1", occurrenceIds: [], photoIds: [], anamnesisIds: [], evaluationIds: [draft.id] });
    expect(fields(await err(issueRevision(s.eng, n.id))).evaluationIds).toBeTruthy();
    const other = await makeOrg("Intrusa");
    expect((await err(getReport(other.admin, reportId))).status).toBe(404);
    expect((await err(exportRevision(other.admin, rev0, "pdf"))).status).toBe(404);
  });

  it("segue o modelo completo do laudo (NBR 16747): capa, controle, 14 seções e anexos A a E", async () => {
    const c = await revisionContent(s.org.viewer, rev0);
    expect(c.cover!.find(([k]) => k === "Código do documento")![1]).toMatch(/^LAU-\d{6} — Revisão 00$/);
    expect(c.control!.history[0]).toMatchObject({ revision: "00", description: "Emissão inicial" });
    expect(c.references!.norms.length).toBeGreaterThan(0);
    expect(c.documentation.matrix!.length).toBe(c.documentation.requirements.length);
    expect(c.annexes!.photos.length).toBe(c.occurrences.reduce((n, o) => n + o.photos.length, 0));
    expect(c.annexes!.photos[0].code).toBe("A-01");
    expect(c.occurrences[0].photoRefs).toContain("A-01");
    expect(c.annexes!.fieldSheets.map((f) => f.code)).toEqual(c.occurrences.map((o) => o.publicCode));
    expect(c.annexes!.anamnesisForm.map(([k]) => k)).toContain("Restrições de acesso");
    expect(c.classification.table!.length).toBe(c.occurrences.length);
    const xml = docxXml((await exportRevision(s.org.viewer, rev0, "docx")).data);
    for (const t of ["CONTROLE DO DOCUMENTO", "SUMÁRIO", "OBJETIVO E FINALIDADE", "REFERÊNCIAS TÉCNICAS E CRITÉRIOS DE AVALIAÇÃO", "Terminologia utilizada", "Patamares de prioridade",
      "Quadro consolidado das ocorrências", "PLANO CONSOLIDADO DE RECOMENDAÇÕES", "Modelo de registro de encerramento de ação", "ANEXO A — REGISTRO FOTOGRÁFICO", "Foto A-01",
      "ANEXO B — FICHAS DE VISTORIA DE CAMPO", "ANEXO C — CHECKLIST DE DOCUMENTAÇÃO", "ANEXO D — FICHA DE ANAMNESE", "ANEXO E — MATRIZ DE CONTROLE DAS RECOMENDAÇÕES", "REFERÊNCIA NORMATIVA PRINCIPAL"])
      expect(xml).toContain(t);
    // Campos novos redigidos pelo responsável técnico
    const rep = await getReport(s.org.viewer, reportId);
    const draft = rep.revisions.find((x) => x.state === "DRAFT")!;
    await updateRevision(s.org.editor, draft.id, {
      templateId: draft.templateId, occurrenceIds: draft.occurrenceIds, photoIds: draft.photoIds, anamnesisIds: [], evaluationIds: [],
      objective: "Avaliar a edificação para o plano de manutenção de 2027.", siteRepresentative: "Carlos Eduardo — zelador", documentAnalysis: "Acervo técnico incompleto.",
      overallOpinion: "Condição geral regular com necessidade de intervenções",
    });
    const d = await revisionContent(s.org.viewer, draft.id);
    expect(d.objective!.text).toContain("2027");
    expect(d.identification.requester!.find(([k]) => k === "Representante durante a vistoria")![1]).toBe("Carlos Eduardo — zelador");
    expect(d.documentation.analysisText).toBe("Acervo técnico incompleto.");
    const dx = docxXml((await exportRevision(s.org.viewer, draft.id, "docx")).data);
    expect(dx).toContain("CONDIÇÃO GERAL REGULAR COM NECESSIDADE DE INTERVENÇÕES");
    expect(dx).toContain("Avaliar a edificação para o plano de manutenção de 2027.");
    // Revisões emitidas antes do modelo completo (sem os campos novos) continuam exportando como eram.
    const legacy = JSON.parse(JSON.stringify(c)) as ReportContent;
    for (const k of ["cover", "control", "objective", "references", "overallOpinion", "closing", "annexes"] as const) delete (legacy as Record<string, unknown>)[k];
    legacy.sections = legacy.sections.filter((x) => x.key !== "objetivo" && x.key !== "referencias");
    const lx = docxXml(await renderDocx(legacy));
    expect(lx).not.toContain("ANEXO A");
    expect(lx).toContain(c.occurrences[0].title);
  });
});
