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
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncFile, syncOps } from "@/server/services/field-sync";
import {
  adminCreateUser, createDiagnosis, createInvestigation, getOccurrence, listOccurrences, reviewDiagnosis, submitDiagnosis, updateDiagnosis, updateOccurrenceAnalysis, setEvidence,
} from "@/server/services/occurrences";
import {
  addSafetyCommunication, createAssessment, discardAssessment, immediateRisks, listMethodologies, listPriorityCriteria, saveMethodology, updateAssessment, validateAssessment,
} from "@/server/services/priorities";
import {
  compareCampaigns, createRecommendation, deleteScenario, occurrenceHistory, pendingInvestigations, saveScenario, setRecommendationStatus, updateRecommendation,
} from "@/server/services/occurrences";
import type { Ctx } from "@/server/context";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData, roomPayload } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const b2 = await createBuilding(org.admin, project.id, buildingPayload("B2"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const f2 = await createLocation(org.admin, project.id, floorPayload(b2.id, "T", { name: "Térreo B2", floorOrder: 0 }));
  const room = await createLocation(org.admin, project.id, { ...roomPayload(f1.id, "GAR", { name: "Garagem" }), buildingId: b1.id });
  const est = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "EST", name: "Estrutura" });
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const pilar = await createCatalogItem(org.admin, { kind: "TYPE", parentId: est.id, code: "PILAR", name: "Pilar" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
  await selectProjectSystem(org.admin, project.id, { systemId: est.id });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  const p1 = await createComponent(org.admin, project.id, { typeId: pilar.id, name: "Pilar P1", locationId: room.id });
  const q2 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro B2", locationId: f2.id });
  const rv = await adminCreateUser(org.admin, { name: `${name} Revisora`, email: `rev-${uid()}@t.test`, role: "EDITOR", password: "senha-de-teste-123", technicalReviewer: true, professionalRegistry: "CREA-SP 1" });
  const reviewer: Ctx = { organizationId: org.orgId, userId: rv.id, role: "EDITOR" };
  const campaign = async (title = "Inspeção") => {
    const c = await createCampaign(org.admin, project.id, { title, scopeDescription: "Tudo", plannedStart: "2026-12-01", plannedEnd: "2026-12-20", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [est.id, ele.id] });
    await generateRoute(org.admin, c.id);
    const pkg = await campaignPackage(org.editor, c.id);
    return { c, rec: (componentId: string) => pkg.records.find((r) => r.componentId === componentId)!.id };
  };
  const occ = async (camp: Awaited<ReturnType<typeof campaign>>, componentId: string, title = "Fissura") => {
    const id = uid();
    const [r] = (await syncOps(org.editor, camp.c.id, { ops: [{ opId: uid(), kind: "occurrence.set", at: now(), id, recordId: camp.rec(componentId), base: null, changes: { title } }] })).results;
    expect(r.result).toBe("APPLIED");
    return id;
  };
  return { org, project, b1, b2, f1, room, est, ele, p1, q2, reviewer, campaign, occ };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-06 prioridades e risco", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Pri"); });

  it("profissional escolhe P1, P2 ou P3 consultando o critério; nada é deduzido da manifestação (RF-069)", async () => {
    const crit = await listPriorityCriteria(s.org.viewer);
    expect(crit.map((c) => c.level)).toEqual(["P1", "P2", "P3"]);
    const id = await s.occ(await s.campaign(), s.p1.id);
    expect((await getOccurrence(s.org.viewer, id)).currentPriority).toBeNull();
    expect((await err(createAssessment(s.org.editor, id, {}))).status).toBe(422);
    const e = await err(createAssessment(s.org.editor, id, { priority: "P2", criterionId: crit[0].id }));
    expect(fields(e).criterionId).toBeTruthy();
    await createAssessment(s.org.editor, id, { priority: "P1", criterionId: crit[0].id });
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.priorities[0]).toMatchObject({ priority: "P1", assessmentStatus: "PROPOSED", criterion: { level: "P1", title: "Prioridade 1" } });
    expect(o.currentPriority).toBeNull(); // proposta não vale até ser validada
  });
  it("validação bloqueada sem justificativa e sem prazo; só revisor técnico valida (RF-070/RF-073)", async () => {
    const id = await s.occ(await s.campaign(), s.p1.id);
    const a = await createAssessment(s.org.editor, id, { priority: "P2" });
    let e = await err(validateAssessment(s.reviewer, a.id));
    expect(e.status).toBe(422);
    expect(fields(e)).toMatchObject({ justification: expect.any(String), treatmentDeadline: expect.any(String) });
    await updateAssessment(s.org.editor, a.id, { priority: "P2", justification: "Fissura ativa sem risco imediato", treatmentDeadline: "2027-03-31", deadlineNote: "Antes do período de chuvas" });
    e = await err(validateAssessment(s.org.editor, a.id));
    expect(e.status).toBe(403);
    await validateAssessment(s.reviewer, a.id);
    const o = await getOccurrence(s.org.viewer, id);
    expect(o).toMatchObject({ currentPriority: "P2", priorityDeadline: "2027-03-31" });
    expect(o.priorities[0]).toMatchObject({ assessmentStatus: "VALIDATED", validatedBy: "Pri Revisora", deadlineNote: "Antes do período de chuvas" });
    await expect(db.priorityAssessment.update({ where: { id: a.id }, data: { assessmentStatus: "VALIDATED", justification: null } })).rejects.toThrow();
  });
  it("a matriz auxiliar fica separada da prioridade normativa (RF-071) e é configurável (RF-075)", async () => {
    const [m] = await listMethodologies(s.org.viewer);
    const id = await s.occ(await s.campaign(), s.p1.id);
    const a = await createAssessment(s.org.editor, id, { priority: "P3", justification: "Estética", treatmentDeadline: "2027-12-01", methodologyId: m.id, probabilityLevel: 3, consequenceLevel: 3 });
    await validateAssessment(s.reviewer, a.id);
    let o = await getOccurrence(s.org.viewer, id);
    expect(o.currentPriority).toBe("P3");
    expect(o.priorities[0].matrix).toMatchObject({ score: 9, band: "Risco alto", probability: "Probabilidade: Alta" });
    expect((await err(saveMethodology(s.org.editor, null, { code: "X", name: "X", probabilityLabel: "P", consequenceLabel: "C", probabilityLevels: ["a", "b"], consequenceLevels: ["a", "b"], bands: [{ max: 2, label: "baixo" }] }))).status).toBe(403);
    expect((await err(saveMethodology(s.org.admin, null, { code: "GUT", name: "G×U", probabilityLabel: "Gravidade", consequenceLabel: "Urgência", probabilityLevels: ["1", "2", "3", "4", "5"], consequenceLevels: ["1", "2", "3", "4", "5"], bands: [{ max: 10, label: "Baixo" }] }))).status).toBe(422);
    const g = await saveMethodology(s.org.admin, null, { code: "GXU", name: "Gravidade × urgência", probabilityLabel: "Gravidade", consequenceLabel: "Urgência", probabilityLevels: ["1", "2", "3", "4", "5"], consequenceLevels: ["1", "2", "3", "4", "5"], bands: [{ max: 25, label: "Alto" }, { max: 8, label: "Baixo" }] });
    expect(g.bands.map((b) => b.max)).toEqual([8, 25]);
    // editar a metodologia não muda o resultado já gravado
    await saveMethodology(s.org.admin, m.id, { code: m.code, name: m.name, probabilityLabel: "Probabilidade", consequenceLabel: "Consequência", probabilityLevels: ["Baixa", "Média", "Alta"], consequenceLevels: ["Leve", "Moderada", "Grave"], bands: [{ max: 9, label: "Tudo igual" }] });
    o = await getOccurrence(s.org.viewer, id);
    expect(o.priorities[0].matrix?.band).toBe("Risco alto");
  });
  it("risco imediato exige medidas, aparece em destaque para quem edita e registra a comunicação (RF-072)", async () => {
    const id = await s.occ(await s.campaign(), s.p1.id, "Desplacamento sobre a calçada");
    expect((await err(createAssessment(s.org.editor, id, { priority: "P1", immediateRisk: true }))).status).toBe(422);
    const a = await createAssessment(s.org.editor, id, { priority: "P1", immediateRisk: true, immediateMeasures: "Isolar a calçada e remover a placa solta", justification: "Risco de queda de material sobre pedestres", treatmentDeadline: "2026-12-16" });
    await validateAssessment(s.reviewer, a.id);
    expect((await immediateRisks(s.org.editor, s.project.id)).map((x) => x.id)).toContain(id);
    expect(await immediateRisks(s.org.viewer, s.project.id)).toEqual([]);
    await addSafetyCommunication(s.org.editor, id, { communicatedAt: now(), communicatedTo: "Síndica Maria", channel: "Telefone e e-mail", message: "Isolar a calçada imediatamente", measuresTaken: "Área isolada com fita" });
    expect((await immediateRisks(s.org.editor, s.project.id)).find((x) => x.id === id)?.lastCommunication?.to).toBe("Síndica Maria");
    await expect(db.safetyCommunication.deleteMany({ where: { occurrenceId: id } })).rejects.toThrow();
  });
  it("reclassificação exige motivo e preserva o histórico com autores e justificativas (RF-074/RF-076)", async () => {
    const id = await s.occ(await s.campaign(), s.p1.id);
    const a1 = await createAssessment(s.org.editor, id, { priority: "P3", justification: "Pequena fissura", treatmentDeadline: "2027-06-01" });
    await validateAssessment(s.reviewer, a1.id);
    const a2 = await createAssessment(s.org.admin, id, { priority: "P1", justification: "Fissura dobrou de abertura", treatmentDeadline: "2027-01-10" });
    expect(fields(await err(validateAssessment(s.reviewer, a2.id))).reclassificationReason).toBeTruthy();
    await updateAssessment(s.org.admin, a2.id, { priority: "P1", justification: "Fissura dobrou de abertura", treatmentDeadline: "2027-01-10", reclassificationReason: "Nova medição mostra evolução rápida" });
    await validateAssessment(s.reviewer, a2.id);
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.currentPriority).toBe("P1");
    expect(o.priorities.map((p) => [p.revision, p.priority, p.assessmentStatus, p.createdBy])).toEqual([[2, "P1", "VALIDATED", "Pri ADMIN"], [1, "P3", "SUPERSEDED", "Pri EDITOR"]]);
    expect(o.priorities[1].justification).toBe("Pequena fissura");
    await expect(db.priorityAssessment.update({ where: { id: a1.id }, data: { justification: "outra" } })).rejects.toThrow(/não pode ser alterada/);
    await expect(db.priorityAssessment.delete({ where: { id: a1.id } })).rejects.toThrow(/não são apagadas/);
    const d = await createAssessment(s.org.editor, id, { priority: "P2" });
    await discardAssessment(s.org.editor, d.id);
    expect((await getOccurrence(s.org.viewer, id)).currentPriority).toBe("P1");
  });
});

describe("MOD-07 central de análise", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Cen"); });

  it("lista por campanha e filtra por sistema, localização e prioridade (RF-077/RF-078)", async () => {
    const c1 = await s.campaign("C1");
    const a = await s.occ(c1, s.p1.id, "Fissura pilar");
    const b = await s.occ(c1, s.q2.id, "Aquecimento quadro");
    const x = await createAssessment(s.org.editor, b, { priority: "P1", justification: "Risco elétrico", treatmentDeadline: "2027-01-01" });
    await validateAssessment(s.reviewer, x.id);
    const all = await listOccurrences(s.org.viewer, s.project.id, { campaignId: c1.c.id });
    expect(all.map((o) => o.id).sort()).toEqual([a, b].sort());
    expect((await listOccurrences(s.org.viewer, s.project.id, { campaignId: c1.c.id, systemId: s.ele.id })).map((o) => o.id)).toEqual([b]);
    expect((await listOccurrences(s.org.viewer, s.project.id, { campaignId: c1.c.id, areaId: s.b1.id })).map((o) => o.id)).toEqual([a]);
    expect((await listOccurrences(s.org.viewer, s.project.id, { campaignId: c1.c.id, areaId: s.room.id })).map((o) => o.id)).toEqual([a]);
    expect((await listOccurrences(s.org.viewer, s.project.id, { campaignId: c1.c.id, priority: "P1" })).map((o) => o.id)).toEqual([b]);
    expect((await listOccurrences(s.org.viewer, s.project.id, { campaignId: c1.c.id, priority: "NONE" })).map((o) => o.id)).toEqual([a]);
    expect(all.find((o) => o.id === b)).toMatchObject({ system: { name: "Elétrica" }, where: "Bloco B2 › Térreo B2", currentPriority: "P1" });
  });
  it("complementa o registro de campo preservando as alterações com valores anteriores e novos (RF-079)", async () => {
    const c = await s.campaign();
    const id = await s.occ(c, s.p1.id, "Fissura");
    await updateOccurrenceAnalysis(s.org.editor, id, { title: "Fissura inclinada a 45°", observedEffects: "Infiltração" });
    const h = await occurrenceHistory(s.org.viewer, id);
    expect(h.map((x) => x.action)).toEqual(expect.arrayContaining(["Registrada em campo", "Análise alterada"]));
    const ana = h.find((x) => x.action === "Análise alterada")!;
    expect(ana).toMatchObject({ by: "Cen EDITOR", changes: { title: { from: "Fissura", to: "Fissura inclinada a 45°" } } });
  });
  it("compara ocorrências de campanhas distintas (RF-080)", async () => {
    const c1 = await s.campaign("Antes"), c2 = await s.campaign("Depois");
    const a1 = await s.occ(c1, s.p1.id, "Fissura"), a2 = await s.occ(c1, s.q2.id, "Oxidação");
    const b1 = await s.occ(c2, s.p1.id, "Fissura maior"), b2 = await s.occ(c2, s.p1.id, "Nova mancha");
    await updateOccurrenceAnalysis(s.org.editor, b1, { previousOccurrenceId: a1, evolution: "PROGRESSING", evolutionEvidence: "Aumentou" });
    const r = await compareCampaigns(s.org.viewer, s.project.id, { a: c1.c.id, b: c2.c.id });
    expect(r.totals).toEqual({ a: 2, b: 2, linked: 1, new: 1, notFound: 1 });
    const pilar = r.components.find((c) => c.component.id === s.p1.id)!;
    expect(pilar.pairs.map((p) => [p.a?.id ?? null, p.b?.id ?? null, p.link])).toEqual(expect.arrayContaining([[a1, b1, "LINKED"], [null, b2, "NEW"]]));
    expect(r.components.find((c) => c.component.id === s.q2.id)!.pairs[0]).toMatchObject({ a: { id: a2 }, b: null, link: "NOT_FOUND" });
  });
  it("diagnóstico com limitações, cenários e as causas e evidências gravadas no envio (RF-081 a RF-083, RF-086)", async () => {
    const c = await s.campaign();
    const id = await s.occ(c, s.p1.id);
    const ph = uid();
    await syncFile(s.org.editor, c.c.id, { opId: uid(), kind: "photo.add", at: now(), id: ph, recordId: c.rec(s.p1.id), fileName: "f.jpg", mimeType: "image/jpeg" }, { data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]) });
    await setEvidence(s.org.editor, id, { kind: "photo", itemId: ph, linked: true });
    await updateOccurrenceAnalysis(s.org.editor, id, { causeStatus: "HYPOTHESIS", causeDescription: "Recalque", causeBasis: "Fissura a 45°", mechanismStatus: "HYPOTHESIS", mechanismDescription: "Tração diagonal" });
    const d = await createDiagnosis(s.org.editor, id, { outcome: "CONCLUSIVE", conclusion: "Recalque diferencial", basis: "Padrão de fissuração", limitations: "Sem acesso à fundação" });
    const sc = await saveScenario(s.org.editor, d.id, null, { title: "Sem intervenção", expectedEvolution: "Aumento da abertura", horizon: "12 meses", basis: "Evolução observada" });
    await saveScenario(s.org.editor, d.id, null, { title: "Com reforço", expectedEvolution: "Estabilização", basis: "Experiência em casos similares" });
    expect((await err(saveScenario(s.org.editor, d.id, null, { title: "x", expectedEvolution: "y" }))).status).toBe(422);
    await submitDiagnosis(s.org.editor, d.id);
    expect((await err(deleteScenario(s.org.editor, sc.id))).status).toBe(409);
    await updateOccurrenceAnalysis(s.org.editor, id, { causeDescription: "Mudou depois" });
    await reviewDiagnosis(s.reviewer, d.id, { decision: "APPROVED" });
    const dg = (await getOccurrence(s.org.viewer, id)).diagnoses[0];
    expect(dg).toMatchObject({ limitations: "Sem acesso à fundação", causeSnapshot: { causeDescription: "Recalque", mechanismDescription: "Tração diagonal" }, author: "Cen EDITOR", approvedBy: "Cen Revisora", revision: 1 });
    expect((dg.evidenceSnapshot as { photos: { id: string }[] }).photos.map((p) => p.id)).toEqual([ph]);
    expect(dg.scenarios.map((x) => x.title)).toEqual(["Sem intervenção", "Com reforço"]);
    await expect(db.diagnosisScenario.update({ where: { id: sc.id }, data: { title: "z" } })).rejects.toThrow(/não podem ser alterados/);
    await expect(updateDiagnosis(s.org.editor, d.id, { limitations: "x" })).rejects.toThrow();
  });
  it("registra recomendações corretivas, preventivas e investigativas com código próprio (RF-084)", async () => {
    const id = await s.occ(await s.campaign(), s.p1.id);
    const r = await createRecommendation(s.org.editor, id, { kind: "CORRECTIVE", title: "Tratar fissura", description: "Abrir, limpar e selar com material flexível", suggestedDeadline: "2027-02-01" });
    expect(r.publicCode).toMatch(/^REC-\d{6}$/);
    await createRecommendation(s.org.editor, id, { kind: "INVESTIGATIVE", title: "Monitorar", description: "Instalar selo de gesso" });
    expect((await err(createRecommendation(s.org.editor, id, { kind: "OTHER", title: "x", description: "y" }))).status).toBe(422);
    await updateRecommendation(s.org.editor, r.id, { kind: "PREVENTIVE", title: "Tratar fissura", description: "Selar", suggestedDeadline: null });
    await setRecommendationStatus(s.org.editor, r.id, "INACTIVE");
    const o = await getOccurrence(s.org.viewer, id);
    expect(o.recommendations.map((x) => [x.kind, x.status])).toEqual([["PREVENTIVE", "INACTIVE"], ["INVESTIGATIVE", "ACTIVE"]]);
  });
  it("lista pendências técnicas e investigações pendentes (RF-085/RF-087)", async () => {
    const c = await s.campaign();
    const id = await s.occ(c, s.p1.id);
    const pend = (await listOccurrences(s.org.viewer, s.project.id, { campaignId: c.c.id, pending: "1" })).find((o) => o.id === id)!;
    expect(pend.pendingReasons).toEqual(["causa não registrada", "prioridade não atribuída", "sem diagnóstico", "sem recomendação técnica"]);
    await createInvestigation(s.org.editor, id, { kind: "Sondagem", justification: "Confirmar recalque", investigationStatus: "REQUESTED", referredTo: "Geo", requestedOn: "2026-12-01", dueOn: "2026-12-05" });
    const inv = await pendingInvestigations(s.org.viewer, s.project.id);
    expect(inv.find((i) => i.occurrence.id === id)).toMatchObject({ kind: "Sondagem", overdue: true, referredTo: "Geo" });
    expect((await listOccurrences(s.org.viewer, s.project.id, { campaignId: c.c.id, pending: "1" })).find((o) => o.id === id)!.pendingReasons).toContain("1 investigação(ões) pendente(s)");
  });
});
