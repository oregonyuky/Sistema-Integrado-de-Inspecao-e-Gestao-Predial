import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { createClassification, createManifestation } from "@/server/services/manifestations";
import { createEdition, createNorm, createSection } from "@/server/services/norms";
import { listOptions } from "@/server/services/options";
import { applyDefaultChecklist, createDocument, listDocumentTypes, listRequirements } from "@/server/services/documents";
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncFile, syncOps } from "@/server/services/field-sync";
import {
  addOccurrenceDocument, adminCreateUser, adminListUsers, adminUpdateUser, createDiagnosis, createInvestigation, createNonConformity, getOccurrence,
  listNonConformities, listOccurrences, resolveNonConformity, reviewDiagnosis, setEvidence, submitDiagnosis, updateDiagnosis, updateInvestigation,
  updateOccurrenceAnalysis,
} from "@/server/services/occurrences";
import type { Ctx } from "@/server/context";
import type { SetOp } from "@/lib/field";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData, roomPayload } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const occOp = (recordId: string, changes: Record<string, unknown>, id = uid()): SetOp => ({ opId: uid(), kind: "occurrence.set", at: now(), id, recordId, base: null, changes });

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const room = await createLocation(org.admin, project.id, { ...roomPayload(f1.id, "FACH", { name: "Fachada norte" }), buildingId: b1.id });
  const est = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "EST", name: "Estrutura" });
  const pilar = await createCatalogItem(org.admin, { kind: "TYPE", parentId: est.id, code: "PILAR", name: "Pilar" });
  await selectProjectSystem(org.admin, project.id, { systemId: est.id });
  const p1 = await createComponent(org.admin, project.id, { typeId: pilar.id, name: "Pilar P1", locationId: room.id });
  const manif = await createManifestation(org.admin, { code: "FISS", name: "Fissura" });
  const grav = await createClassification(org.admin, { code: "G3", name: "Gravidade alta", kind: "SEVERITY", level: 3 });
  const grav2 = await createClassification(org.admin, { code: "G1", name: "Gravidade baixa", kind: "SEVERITY", level: 1 });
  const urg = await createClassification(org.admin, { code: "U2", name: "Urgência média", kind: "URGENCY", level: 2 });
  const norm = await createNorm(org.admin, { code: "ABNT NBR 16747", title: "Inspeção predial" });
  const ed = await createEdition(org.admin, norm.id, { edition: "2020", isCurrent: true });
  const sec = await createSection(org.admin, ed.id, { ref: "4.4", title: "Classificação das irregularidades (referência de teste)" });
  // Revisor técnico (outro usuário) para a validação.
  const rv = await adminCreateUser(org.admin, { name: `${name} Revisora`, email: `rev-${uid()}@t.test`, role: "EDITOR", password: "senha-de-teste-123", technicalReviewer: true, professionalRegistry: "CREA-SP 123456" });
  const reviewer: Ctx = { organizationId: org.orgId, userId: rv.id, role: "EDITOR" };
  const campaign = async () => {
    const c = await createCampaign(org.admin, project.id, { title: "Inspeção", scopeDescription: "Estrutura", plannedStart: "2026-12-01", plannedEnd: "2026-12-20", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [est.id] });
    await generateRoute(org.admin, c.id);
    const pkg = await campaignPackage(org.editor, c.id);
    return { c, recordId: pkg.records[0].id };
  };
  const occurrence = async (changes: Record<string, unknown> = { title: "Fissura inclinada" }) => {
    const { c, recordId } = await campaign();
    const id = uid();
    const [r] = (await syncOps(org.editor, c.id, { ops: [occOp(recordId, changes, id)] })).results;
    expect(r.result).toBe("APPLIED");
    return { c, recordId, id };
  };
  return { org, project, room, f1, p1, manif, grav, grav2, urg, sec, reviewer, campaign, occurrence };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("RF-054 a RF-058: identificação, classificação e caracterização", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Car"); });

  it("duas ocorrências do mesmo componente recebem IDs distintos e permanentes (RF-054)", async () => {
    const { c, recordId } = await s.campaign();
    const a = uid(), b = uid();
    await syncOps(s.org.editor, c.id, { ops: [occOp(recordId, { title: "Fissura 1" }, a), occOp(recordId, { title: "Fissura 2" }, b)] });
    const [oa, ob] = await Promise.all([getOccurrence(s.org.viewer, a), getOccurrence(s.org.viewer, b)]);
    expect(oa.publicCode).toMatch(/^OCR-\d{6}$/);
    expect(ob.publicCode).not.toBe(oa.publicCode);
    expect(oa.component.id).toBe(ob.component.id);
    await updateOccurrenceAnalysis(s.org.editor, a, { title: "Fissura 1 (revista)" });
    expect((await getOccurrence(s.org.viewer, a)).publicCode).toBe(oa.publicCode);
    await expect(db.fieldOccurrence.update({ where: { id: a }, data: { publicCode: "OCR-999999" } })).rejects.toThrow(/identificador público não pode ser alterado/);
  });
  it("seleciona a manifestação do catálogo ou descreve uma nova (RF-056)", async () => {
    const { id } = await s.occurrence({ title: "Mancha", manifestationText: "Eflorescência com escorrimento" });
    expect((await getOccurrence(s.org.viewer, id)).fields.manifestationText).toBe("Eflorescência com escorrimento");
    await updateOccurrenceAnalysis(s.org.editor, id, { manifestationId: s.manif.id });
    expect((await getOccurrence(s.org.viewer, id)).manifestation?.name).toBe("Fissura");
  });
  it("registra tipo de irregularidade, seções normativas e classificações técnicas (uma por tipo) (RF-055)", async () => {
    const { id } = await s.occurrence();
    const types = await listOptions(s.org.viewer, "IRREGULARITY_TYPE");
    expect(types.map((t) => t.code)).toEqual(expect.arrayContaining(["ANOMALIA_ENDOGENA", "ANOMALIA_EXOGENA", "FALHA_USO_OPERACAO_MANUTENCAO"]));
    const endo = types.find((t) => t.code === "ANOMALIA_ENDOGENA")!;
    await updateOccurrenceAnalysis(s.org.editor, id, { irregularityTypeId: endo.id, normSectionIds: [s.sec.id], normReference: "Conferir também a NBR 6118", classificationIds: [s.grav.id, s.urg.id] });
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.irregularityType?.name).toBe("Anomalia endógena (construtiva)");
    expect(o.normSections[0].label).toContain("ABNT NBR 16747:2020 — 4.4");
    expect(o.classifications.map((c) => c.code).sort()).toEqual(["G3", "U2"]);
    expect((await err(updateOccurrenceAnalysis(s.org.editor, id, { classificationIds: [s.grav.id, s.grav2.id] }))).status).toBe(422);
    const other = (await listOptions(s.org.viewer, "INTERVENTION_TYPE"))[0];
    expect((await err(updateOccurrenceAnalysis(s.org.editor, id, { irregularityTypeId: other.id }))).status).toBe(422);
  });
  it("vincula ao componente e a um ponto específico do mesmo empreendimento (RF-057)", async () => {
    const { id } = await s.occurrence({ title: "Desplacamento", locationDetail: "Face leste, a 1,80 m do piso" });
    await updateOccurrenceAnalysis(s.org.editor, id, { pointLocationId: s.room.id });
    const o = await getOccurrence(s.org.viewer, id);
    expect(o).toMatchObject({ component: { name: "Pilar P1" }, pointLocation: { name: "Fachada norte" }, fields: { locationDetail: "Face leste, a 1,80 m do piso" }, path: { area: "Bloco B1", floor: "Térreo" } });
    const outro = await scenario("Outro");
    expect((await err(updateOccurrenceAnalysis(s.org.editor, id, { pointLocationId: outro.room.id }))).status).toBe(422);
  });
  it("registra extensão, intensidade e distribuição, inclusive 'não se aplica' (RF-058), também pelo app de campo", async () => {
    const { id } = await s.occurrence({ title: "Fissuras", extentValue: "2,5", extentUnit: "m", intensity: "HIGH", distribution: "SCATTERED" });
    expect((await getOccurrence(s.org.viewer, id)).fields).toMatchObject({ extentValue: 2.5, extentUnit: "m", intensity: "HIGH", distribution: "SCATTERED" });
    await updateOccurrenceAnalysis(s.org.editor, id, { intensity: "NOT_APPLICABLE", extentDescription: "3 fissuras paralelas de 0,8 m" });
    expect((await err(updateOccurrenceAnalysis(s.org.editor, id, { extentValue: 4, extentUnit: null }))).status).toBe(422);
    await expect(db.fieldOccurrence.update({ where: { id }, data: { extentUnit: null } })).rejects.toThrow(/field_occurrences_extent/);
  });
});

describe("RF-059 a RF-065: causa, mecanismo, consequências, riscos, evolução, evidências e investigação", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Ana"); });

  it("salva hipótese fundamentada ou causa indeterminada sem gerar diagnóstico (RF-059) e o mecanismo (RF-060)", async () => {
    const { id } = await s.occurrence();
    const e = await err(updateOccurrenceAnalysis(s.org.editor, id, { causeStatus: "HYPOTHESIS", causeDescription: "Recalque diferencial" }));
    expect(fields(e).causeBasis).toBeTruthy();
    await updateOccurrenceAnalysis(s.org.editor, id, { causeStatus: "HYPOTHESIS", causeDescription: "Recalque diferencial", causeBasis: "Fissuras a 45° partindo da base", mechanismStatus: "HYPOTHESIS", mechanismDescription: "Tração diagonal por movimentação da fundação" });
    let o = await getOccurrence(s.org.viewer, id);
    expect(o.fields).toMatchObject({ causeStatus: "HYPOTHESIS", mechanismStatus: "HYPOTHESIS" });
    expect(o.diagnoses).toHaveLength(0);
    expect((await err(updateOccurrenceAnalysis(s.org.editor, id, { causeStatus: "INDETERMINATE", causeBasis: null }))).status).toBe(422);
    await updateOccurrenceAnalysis(s.org.editor, id, { causeStatus: "INDETERMINATE", causeBasis: "Sem acesso à fundação; depende de sondagem" });
    o = await getOccurrence(s.org.viewer, id);
    expect(o.fields.causeStatus).toBe("INDETERMINATE");
    expect(o.diagnoses).toHaveLength(0);
    expect(await db.occurrenceDiagnosis.count({ where: { occurrenceId: id } })).toBe(0);
  });
  it("registra efeitos observados e potenciais (RF-061) e riscos à segurança, habitabilidade e funcionalidade (RF-062)", async () => {
    const { id } = await s.occurrence();
    await updateOccurrenceAnalysis(s.org.editor, id, { observedEffects: "Infiltração na parede interna", potentialEffects: "Corrosão de armaduras", riskSafety: "HIGH", riskHabitability: "MEDIUM", riskFunctionality: "LOW", riskDescription: "Risco de desplacamento sobre a calçada" });
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.fields).toMatchObject({ riskSafety: "HIGH", riskHabitability: "MEDIUM", riskFunctionality: "LOW", observedEffects: "Infiltração na parede interna" });
    expect(o.maxRisk).toBe("HIGH");
    const high = await listOccurrences(s.org.viewer, s.project.id, { risk: "HIGH" });
    expect(high.map((x) => x.id)).toContain(id);
  });
  it("registra evolução com evidência temporal ou condição não avaliada; liga à ocorrência de campanha anterior (RF-063)", async () => {
    const a = await s.occurrence({ title: "Fissura no pilar" });
    const b = await s.occurrence({ title: "Fissura no pilar (nova vistoria)" });
    expect((await err(updateOccurrenceAnalysis(s.org.editor, b.id, { evolution: "PROGRESSING" }))).status).toBe(422);
    await updateOccurrenceAnalysis(s.org.editor, b.id, { evolution: "PROGRESSING", evolutionEvidence: "Abertura passou de 0,3 mm para 0,8 mm desde a campanha anterior", previousOccurrenceId: a.id });
    const o = await getOccurrence(s.org.viewer, b.id);
    expect(o.previousOccurrence?.id).toBe(a.id);
    expect(o.previousCandidates.map((x) => x.id)).toContain(a.id);
    expect((await getOccurrence(s.org.viewer, a.id)).laterOccurrences.map((x) => x.id)).toContain(b.id);
    expect((await err(updateOccurrenceAnalysis(s.org.editor, b.id, { previousOccurrenceId: b.id }))).status).toBe(422);
    await updateOccurrenceAnalysis(s.org.editor, a.id, { evolution: "NOT_EVALUATED", evolutionEvidence: "Primeira vistoria, sem histórico" });
  });
  it("vincula fotos, medidas e documentos como evidências (RF-064)", async () => {
    const { c, recordId, id } = await s.occurrence();
    const ph = uid(), me = uid();
    await syncFile(s.org.editor, c.id, { opId: uid(), kind: "photo.add", at: now(), id: ph, recordId, fileName: "f.jpg", mimeType: "image/jpeg" }, { data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]) });
    await syncOps(s.org.editor, c.id, { ops: [{ opId: uid(), kind: "measurement.set", at: now(), id: me, recordId, base: null, changes: { quantity: "Abertura", value: 0.8, unit: "mm", method: "Fissurômetro", locationDetail: "Base", measuredAt: now() } }] });
    await setEvidence(s.org.editor, id, { kind: "photo", itemId: ph, linked: true });
    await setEvidence(s.org.editor, id, { kind: "measurement", itemId: me, linked: true });
    const t = (await listDocumentTypes(s.org.admin)).find((x) => x.code === "LAUDO")!;
    const doc = await createDocument(s.org.admin, s.project.id, { documentTypeId: t.id, title: "Laudo anterior" }, { name: "l.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4\n") });
    await addOccurrenceDocument(s.org.editor, id, { documentId: doc.id, note: "Registra a fissura em 2024" });
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.evidence.photos.find((x) => x.id === ph)?.linked).toBe(true);
    expect(o.evidence.measurements.find((x) => x.id === me)?.linked).toBe(true);
    expect(o.evidence.documents[0]).toMatchObject({ title: "Laudo anterior", note: "Registra a fissura em 2024" });
    const other = await s.occurrence();
    expect((await err(setEvidence(s.org.editor, other.id, { kind: "photo", itemId: ph, linked: true }))).status).toBe(422);
  });
  it("registra a necessidade e o encaminhamento de avaliação especializada (RF-065)", async () => {
    const { id } = await s.occurrence();
    const inv = await createInvestigation(s.org.editor, id, { kind: "Sondagem SPT", specialty: "Geotecnia", justification: "Confirmar hipótese de recalque" });
    expect((await err(updateInvestigation(s.org.editor, inv.id, { kind: "Sondagem SPT", justification: "x", investigationStatus: "REQUESTED" }))).status).toBe(422);
    await updateInvestigation(s.org.editor, inv.id, { kind: "Sondagem SPT", justification: "Confirmar hipótese de recalque", investigationStatus: "REQUESTED", referredTo: "Geo Sondagens Ltda", requestedOn: "2026-12-10", dueOn: "2026-12-30" });
    expect((await listOccurrences(s.org.viewer, s.project.id, { investigation: "OPEN" })).map((x) => x.id)).toContain(id);
    expect((await err(updateInvestigation(s.org.editor, inv.id, { kind: "Sondagem SPT", justification: "x", investigationStatus: "COMPLETED", referredTo: "Geo", requestedOn: "2026-12-10" }))).status).toBe(422);
    await updateInvestigation(s.org.editor, inv.id, { kind: "Sondagem SPT", justification: "x", investigationStatus: "COMPLETED", referredTo: "Geo", requestedOn: "2026-12-10", completedOn: "2026-12-12", resultSummary: "Solo mole a 3 m" });
    expect((await getOccurrence(s.org.viewer, id)).investigations[0]).toMatchObject({ investigationStatus: "COMPLETED", resultSummary: "Solo mole a 3 m", referredTo: "Geo" });
  });
});

describe("RF-066 a RF-068: diagnóstico, prognóstico e validação técnica", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Dia"); });

  async function ready() {
    const r = await s.occurrence();
    await updateOccurrenceAnalysis(s.org.editor, r.id, { causeStatus: "HYPOTHESIS", causeDescription: "Infiltração", causeBasis: "Manchas a partir da junta" });
    return r;
  }

  it("registra conclusão técnica ou investigação inconclusiva, sempre fundamentada (RF-066), e prognóstico (RF-067)", async () => {
    const { id } = await s.occurrence();
    const d = await createDiagnosis(s.org.editor, id, {});
    expect((await err(submitDiagnosis(s.org.editor, d.id))).status).toBe(422);
    await updateDiagnosis(s.org.editor, d.id, { outcome: "INCONCLUSIVE", conclusion: "Origem não confirmada", basis: "Vistoria visual" });
    let e = await err(submitDiagnosis(s.org.editor, d.id));
    expect(fields(e).inconclusiveReason).toBeTruthy();
    await updateDiagnosis(s.org.editor, d.id, { outcome: "INCONCLUSIVE", conclusion: "Origem não confirmada", basis: "Vistoria visual", inconclusiveReason: "Aguardando sondagem", prognosisEvolution: "Tende a aumentar" });
    e = await err(submitDiagnosis(s.org.editor, d.id));
    expect(fields(e).prognosisBasis).toBeTruthy();
    await updateDiagnosis(s.org.editor, d.id, { outcome: "INCONCLUSIVE", conclusion: "Origem não confirmada", basis: "Vistoria visual", inconclusiveReason: "Aguardando sondagem", prognosisEvolution: "Tende a aumentar", prognosisConsequences: "Perda de aderência do revestimento", prognosisBasis: "Evolução entre campanhas" });
    e = await err(submitDiagnosis(s.org.editor, d.id));
    expect(e.message).toMatch(/causa provável/);
    await updateOccurrenceAnalysis(s.org.editor, id, { causeStatus: "INDETERMINATE", causeBasis: "Sem acesso" });
    expect((await submitDiagnosis(s.org.editor, d.id)).diagnosisStatus).toBe("IN_REVIEW");
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.diagnoses[0]).toMatchObject({ outcome: "INCONCLUSIVE", diagnosisStatus: "IN_REVIEW", submittedBy: "Dia EDITOR", prognosisBasis: "Evolução entre campanhas" });
  });
  it("diagnóstico conclusivo exige evidência ligada à ocorrência", async () => {
    const { c, recordId, id } = await ready();
    const d = await createDiagnosis(s.org.editor, id, { outcome: "CONCLUSIVE", conclusion: "Infiltração pela junta", basis: "Mancha e umidade medida" });
    expect((await err(submitDiagnosis(s.org.editor, d.id))).message).toMatch(/evidência/);
    const me = uid();
    await syncOps(s.org.editor, c.id, { ops: [{ opId: uid(), kind: "measurement.set", at: now(), id: me, recordId, base: null, changes: { quantity: "Umidade", value: 32, unit: "%", method: "Contato", locationDetail: "Junta", measuredAt: now(), occurrenceId: id } }] });
    expect((await submitDiagnosis(s.org.editor, d.id)).diagnosisStatus).toBe("IN_REVIEW");
  });
  it("só profissional autorizado aprova; quem enviou não aprova; devolução exige comentário (RF-068)", async () => {
    const { id } = await ready();
    await addOccurrenceDocument(s.org.admin, id, { documentId: (await createDocument(s.org.admin, s.project.id, { documentTypeId: (await listDocumentTypes(s.org.admin))[0].id, title: "Foto antiga" }, { name: "a.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4\n") })).id });
    const d = await createDiagnosis(s.org.editor, id, { outcome: "CONCLUSIVE", conclusion: "Infiltração", basis: "Evidências" });
    await submitDiagnosis(s.org.editor, d.id);
    expect((await err(reviewDiagnosis(s.org.admin, d.id, { decision: "APPROVED" }))).status).toBe(403); // admin sem registro de revisor
    expect((await err(reviewDiagnosis(s.reviewer, d.id, { decision: "RETURNED" }))).status).toBe(422);
    await reviewDiagnosis(s.reviewer, d.id, { decision: "RETURNED", comments: "Detalhar a fundamentação" });
    expect((await err(submitDiagnosis(s.org.viewer, d.id))).status).toBe(403);
    await updateDiagnosis(s.org.editor, d.id, { outcome: "CONCLUSIVE", conclusion: "Infiltração pela junta de dilatação", basis: "Mancha contínua e umidade de 32% junto à junta" });
    // o próprio revisor envia → não pode aprovar o que enviou
    await submitDiagnosis(s.reviewer, d.id);
    expect((await err(reviewDiagnosis(s.reviewer, d.id, { decision: "APPROVED" }))).status).toBe(403);
    // torna o administrador revisor e aprova
    await adminUpdateUser(s.org.admin, s.org.admin.userId, { name: "Dia ADMIN", role: "ADMIN", technicalReviewer: true, professionalRegistry: "CAU A12345-6" });
    expect((await reviewDiagnosis(s.org.admin, d.id, { decision: "APPROVED", comments: "De acordo" })).diagnosisStatus).toBe("APPROVED");
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.diagnoses[0]).toMatchObject({ diagnosisStatus: "APPROVED", approverRegistry: "CAU A12345-6" });
    expect(o.diagnoses[0].reviews.map((r) => r.decision)).toEqual(["RETURNED", "APPROVED"]);
    // aprovado não muda (serviço e banco)
    expect((await err(updateDiagnosis(s.org.editor, d.id, { conclusion: "x" }))).status).toBe(409);
    await expect(db.occurrenceDiagnosis.update({ where: { id: d.id }, data: { conclusion: "x" } })).rejects.toThrow(/não pode ser alterado/);
    await expect(db.occurrenceDiagnosis.delete({ where: { id: d.id } })).rejects.toThrow(/não são apagados/);
  });
  it("nova revisão parte do aprovado e o substitui só quando aprovada", async () => {
    const { id } = await ready();
    await addOccurrenceDocument(s.org.admin, id, { documentId: (await createDocument(s.org.admin, s.project.id, { documentTypeId: (await listDocumentTypes(s.org.admin))[0].id, title: "Ev" }, { name: "b.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4\n") })).id });
    const d1 = await createDiagnosis(s.org.editor, id, { outcome: "CONCLUSIVE", conclusion: "C1", basis: "B1" });
    await submitDiagnosis(s.org.editor, d1.id);
    await reviewDiagnosis(s.reviewer, d1.id, { decision: "APPROVED" });
    const d2 = await createDiagnosis(s.org.editor, id, {});
    expect(d2.revision).toBe(2);
    expect((await err(createDiagnosis(s.org.editor, id, {}))).status).toBe(409);
    let o = await getOccurrence(s.org.viewer, id);
    expect(o.diagnoses.map((d) => [d.revision, d.diagnosisStatus, d.conclusion])).toEqual([[2, "DRAFT", "C1"], [1, "APPROVED", "C1"]]);
    await updateDiagnosis(s.org.editor, d2.id, { outcome: "CONCLUSIVE", conclusion: "C2", basis: "B2" });
    await submitDiagnosis(s.org.editor, d2.id);
    await reviewDiagnosis(s.reviewer, d2.id, { decision: "APPROVED" });
    o = await getOccurrence(s.org.viewer, id);
    expect(o.diagnoses.map((d) => d.diagnosisStatus)).toEqual(["APPROVED", "SUPERSEDED"]);
    expect((await listOccurrences(s.org.viewer, s.project.id, { diagnosis: "APPROVED" })).map((x) => x.id)).toContain(id);
  });
  it("revisor técnico exige registro profissional; só o administrador gerencia usuários", async () => {
    expect((await err(adminCreateUser(s.org.admin, { name: "X", email: `x-${uid()}@t.test`, role: "EDITOR", password: "senha-de-teste-123", technicalReviewer: true }))).status).toBe(422);
    expect((await err(adminListUsers(s.org.editor))).status).toBe(403);
    expect((await err(adminCreateUser(s.org.admin, { name: "Y", email: `y-${uid()}@t.test`, role: "EDITOR", password: "curta" }))).status).toBe(422);
    await expect(db.user.update({ where: { id: s.org.editor.userId }, data: { technicalReviewer: true } })).rejects.toThrow(/users_reviewer_registry/);
  });
});

describe("RF-055: não conformidades documentais separadas das ocorrências", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Ncd"); });

  it("registra, resolve e mantém fora da lista de ocorrências de campo", async () => {
    await applyDefaultChecklist(s.org.admin, s.project.id);
    const req = (await listRequirements(s.org.admin, s.project.id)).items[0];
    expect((await err(createNonConformity(s.org.editor, s.project.id, { title: "Sem ART", description: "x" }))).status).toBe(422);
    const nc = await createNonConformity(s.org.editor, s.project.id, { title: "Projeto sem ART de autoria", description: "O projeto estrutural não tem ART anexada", requirementId: req.id, normSectionId: s.sec.id, normReference: "Exigência do contrato" });
    expect(nc.publicCode).toMatch(/^NCD-\d{6}$/);
    const occ = await s.occurrence();
    const list = await listOccurrences(s.org.viewer, s.project.id, {});
    expect(list.map((x) => x.id)).toContain(occ.id);
    expect(list.map((x) => x.publicCode).some((c) => c.startsWith("NCD"))).toBe(false);
    expect((await err(resolveNonConformity(s.org.editor, nc.id, { resolution: "" }))).status).toBe(422);
    await resolveNonConformity(s.org.editor, nc.id, { resolution: "ART apresentada pela construtora" });
    const [row] = await listNonConformities(s.org.viewer, s.project.id);
    expect(row).toMatchObject({ ncStatus: "RESOLVED", resolution: "ART apresentada pela construtora", requirement: { id: req.id } });
    await expect(db.documentNonConformity.delete({ where: { id: nc.id } })).rejects.toThrow(/não são apagados/);
    const outro = await scenario("NcdOutro");
    expect((await err(createNonConformity(s.org.editor, s.project.id, { title: "x", description: "y", campaignId: (await outro.campaign()).c.id, requirementId: req.id }))).status).toBe(422);
  });
});
