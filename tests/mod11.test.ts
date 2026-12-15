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
import { campaignPackage, syncOps } from "@/server/services/field-sync";
import { createResponsible, setResponsibleStatus } from "@/server/services/responsibles";
import { adminCreateUser, createRecommendation } from "@/server/services/occurrences";
import { createAssessment, listPriorityCriteria, validateAssessment } from "@/server/services/priorities";
import {
  actionHistory, actionsOfOccurrence, addEvidence, addReinspection, createAction, createPlan, getAction, getEvidenceFile, getPlan, listActions, listPlans, planSources,
  requestValidation, reviewAction, setActionStatus, setEvidenceStatus, updateAction,
} from "@/server/services/actions";
import type { Ctx } from "@/server/context";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b3a8a70000000049454e44ae426082", "hex");

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  const q1 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro 1", locationId: f1.id });
  const q2 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro 2", locationId: f1.id });
  const rv = await adminCreateUser(org.admin, { name: `${name} Revisora`, email: `rev-${uid()}@t.test`, role: "EDITOR", password: "senha-de-teste-123", technicalReviewer: true, professionalRegistry: "CREA-SP 1" });
  const reviewer: Ctx = { organizationId: org.orgId, userId: rv.id, role: "EDITOR" };
  const c = await createCampaign(org.admin, project.id, { title: "Inspeção", scopeDescription: "Tudo", plannedStart: "2026-12-01", plannedEnd: "2026-12-20", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [ele.id] });
  await generateRoute(org.admin, c.id);
  const pkg = await campaignPackage(org.editor, c.id);
  const occ = async (componentId: string, title: string) => {
    const id = uid();
    const recordId = pkg.records.find((r) => r.componentId === componentId)!.id;
    const [r] = (await syncOps(org.editor, c.id, { ops: [{ opId: uid(), kind: "occurrence.set", at: new Date().toISOString(), id, recordId, base: null, changes: { title } }] })).results;
    expect(r.result).toBe("APPLIED");
    return id;
  };
  const o1 = await occ(q1.id, "Corrosão na porta");
  const o2 = await occ(q2.id, "Disjuntor aquecido");
  const crit = await listPriorityCriteria(org.viewer);
  const a = await createAssessment(org.editor, o1, { priority: "P1", criterionId: crit[0].id, justification: "Partes energizadas expostas.", treatmentDeadline: "2027-01-10" });
  await validateAssessment(reviewer, a.id);
  const rec = await createRecommendation(org.editor, o1, { kind: "CORRECTIVE", title: "Substituir dobradiças", description: "Trocar e repintar.", suggestedDeadline: "2027-01-05" });
  const resp = await createResponsible(org.admin, { name: "Elétrica Silva Ltda", companyName: "Elétrica Silva" });
  return { org, project, c, o1, o2, rec, resp, reviewer };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-11 plano de ação", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Acao"); });

  it("gera o plano a partir de recomendações e ocorrências, com ações de código próprio (RF-125, RF-126)", async () => {
    const src = await planSources(s.org.viewer, s.project.id);
    expect(src.find((o) => o.id === s.o1)!.recommendations[0]).toMatchObject({ publicCode: s.rec.publicCode, openAction: null });
    // Ocorrência sem prazo de prioridade e sem prazo padrão: nada é criado e a resposta diz o que falta.
    let e = await err(createPlan(s.org.editor, s.project.id, { title: "Plano 2027", recommendationIds: [s.rec.id], occurrenceIds: [s.o2], defaultResponsibleId: s.resp.id }));
    expect(e.status).toBe(422);
    expect(e.message).toContain("sem prazo");
    expect(fields(e).defaultDueDate).toBeTruthy();
    e = await err(createPlan(s.org.editor, s.project.id, { title: "Plano 2027", recommendationIds: [s.rec.id], defaultDueDate: "2027-02-01" }));
    expect(fields(e).defaultResponsibleId).toBeTruthy();
    expect(await db.actionPlan.count({ where: { projectId: s.project.id } })).toBe(0);
    expect((await err(createPlan(s.org.viewer, s.project.id, { title: "X" }))).status).toBe(403);

    const p = await createPlan(s.org.editor, s.project.id, { title: "Plano 2027", campaignId: s.c.id, recommendationIds: [s.rec.id], occurrenceIds: [s.o2], defaultResponsibleId: s.resp.id, defaultDueDate: "2027-02-01" });
    expect(p.publicCode).toMatch(/^PLA-\d{6}$/);
    expect(p.actions).toHaveLength(2);
    p.actions.forEach((c) => expect(c).toMatch(/^ACT-\d{6}$/));
    const plan = await getPlan(s.org.viewer, p.id);
    const fromRec = plan.actions.find((a) => a.recommendation?.id === s.rec.id)!;
    expect(fromRec).toMatchObject({ title: "Substituir dobradiças", dueDate: "2027-01-05", executionStatus: "PENDING", requiresValidation: true, responsible: { name: "Elétrica Silva Ltda" } });
    expect(fromRec.justification).toContain(s.rec.publicCode);
    expect(plan.actions.find((a) => a.occurrence.id === s.o2)!.dueDate).toBe("2027-02-01");
    expect((await planSources(s.org.viewer, s.project.id)).find((o) => o.id === s.o1)!.recommendations[0].openAction).toBe(fromRec.publicCode);
    expect((await listPlans(s.org.viewer, s.project.id))[0]).toMatchObject({ total: 2, byStatus: { PENDING: 2 } });
  });

  it("cadastra ação avulsa com responsável, prazo e justificativa obrigatórios; recomendação precisa ser da ocorrência (RF-126 a RF-130)", async () => {
    const plan = (await listPlans(s.org.viewer, s.project.id))[0];
    const base = { occurrenceId: s.o2, title: "Trocar disjuntor", justification: "Aquecimento acima do normal.", responsibleId: s.resp.id, dueDate: "2027-01-20" };
    let e = await err(createAction(s.org.editor, plan.id, { ...base, justification: "" }));
    expect(fields(e).justification).toBeTruthy();
    e = await err(createAction(s.org.editor, plan.id, { ...base, dueDate: undefined }));
    expect(fields(e).dueDate).toBeTruthy();
    e = await err(createAction(s.org.editor, plan.id, { ...base, recommendationId: s.rec.id }));
    expect(fields(e).recommendationId).toBeTruthy();
    expect((await err(createAction(s.org.editor, plan.id, { ...base, requiresValidation: false }))).status).toBe(403);
    const a = await createAction(s.org.editor, plan.id, base);
    expect(a.publicCode).toMatch(/^ACT-/);
    // Banco: justificativa vazia e prioridade gerencial falsa não passam.
    await expect(db.actionItem.update({ where: { id: a.id }, data: { justification: " " } })).rejects.toThrow(/justification/);
  });

  it("prioridade técnica vem da ocorrência e fica separada da situação gerencial (RF-129); filtros", async () => {
    const all = await listActions(s.org.viewer, s.project.id, {});
    const p1 = all.filter((a) => a.technicalPriority === "P1");
    expect(p1.length).toBe(1);
    expect(p1[0]).toMatchObject({ executionStatus: "PENDING", occurrence: { currentPriority: "P1", priorityDeadline: "2027-01-10" } });
    expect(all[0].technicalPriority).toBe("P1"); // ordenadas pela prioridade técnica
    expect((await listActions(s.org.viewer, s.project.id, { priority: "NONE" })).every((a) => a.technicalPriority === null)).toBe(true);
    expect((await listActions(s.org.viewer, s.project.id, { status: "DONE" }))).toHaveLength(0);
    // Atraso: prazo vencido e não concluída.
    const late = all.find((a) => a.title === "Trocar disjuntor")!;
    await db.$executeRaw`UPDATE action_items SET due_date = '2026-01-01' WHERE id = ${late.id}::uuid`;
    expect((await listActions(s.org.viewer, s.project.id, { overdue: "1" })).map((a) => a.id)).toEqual([late.id]);
    expect((await actionsOfOccurrence(s.org.viewer, s.o1))).toHaveLength(1);
  });

  it("controla pendente, em andamento, bloqueada e concluída; bloqueio exige motivo (RF-131)", async () => {
    const a = (await listActions(s.org.viewer, s.project.id, {})).find((x) => x.title === "Trocar disjuntor")!;
    let e = await err(setActionStatus(s.org.editor, a.id, { status: "BLOCKED" }));
    expect(fields(e).reason).toBeTruthy();
    await setActionStatus(s.org.editor, a.id, { status: "BLOCKED", reason: "Aguardando desligamento programado." });
    expect((await getAction(s.org.viewer, a.id))).toMatchObject({ executionStatus: "BLOCKED", blockedReason: "Aguardando desligamento programado." });
    await setActionStatus(s.org.editor, a.id, { status: "IN_PROGRESS" });
    const g = await getAction(s.org.viewer, a.id);
    expect(g.executionStatus).toBe("IN_PROGRESS");
    expect(g.blockedReason).toBeNull();
    expect(g.startedAt).toBeTruthy();
    await expect(db.actionItem.update({ where: { id: a.id }, data: { executionStatus: "BLOCKED" } })).rejects.toThrow(/blocked/);
    expect((await err(setActionStatus(s.org.viewer, a.id, { status: "PENDING" }))).status).toBe(403);
  });

  it("evidências com arquivo; validação só por revisor; encerramento bloqueado sem aprovação (RF-132, RF-133, RF-135)", async () => {
    const a = (await listActions(s.org.viewer, s.project.id, {})).find((x) => x.recommendation?.id === s.rec.id)!;
    await setActionStatus(s.org.editor, a.id, { status: "IN_PROGRESS" });
    expect((await err(requestValidation(s.org.editor, a.id))).code).toBe("NO_EVIDENCE");
    let e = await err(setActionStatus(s.org.editor, a.id, { status: "DONE" }));
    expect(e.code).toBe("NO_EVIDENCE");
    expect(fields(await err(addEvidence(s.org.editor, a.id, "", null))).description).toBeTruthy();
    expect((await err(addEvidence(s.org.editor, a.id, "foto", { name: "x.png", type: "image/png", data: Buffer.from("não é png") }))).status).toBe(422);
    const ev = await addEvidence(s.org.editor, a.id, "Dobradiças novas instaladas", { name: "depois.png", type: "image/png", data: png });
    await addEvidence(s.org.editor, a.id, "Nota fiscal do serviço nº 123", null);
    const f = await getEvidenceFile(s.org.viewer, ev.id);
    expect(f.data.equals(png)).toBe(true);
    // Com evidência, mas sem aprovação: encerramento bloqueado (serviço e banco).
    e = await err(setActionStatus(s.org.editor, a.id, { status: "DONE" }));
    expect(e.code).toBe("NOT_APPROVED");
    expect(e.message).toContain("validação técnica aprovada");
    await expect(db.actionItem.update({ where: { id: a.id }, data: { executionStatus: "DONE", completedAt: new Date() } })).rejects.toThrow(/close_needs_approval/);
    expect((await err(reviewAction(s.reviewer, a.id, { decision: "APPROVE" }))).code).toBe("NOT_REQUESTED");

    await requestValidation(s.org.editor, a.id);
    expect((await err(setEvidenceStatus(s.org.editor, ev.id, "INACTIVE"))).code).toBe("VALIDATION_REQUESTED");
    // Editor sem autorização e o administrador sem a marca de revisor não validam.
    expect((await err(reviewAction(s.org.editor, a.id, { decision: "APPROVE" }))).status).toBe(403);
    expect((await err(reviewAction(s.org.admin, a.id, { decision: "APPROVE" }))).status).toBe(403);
    await expect(db.actionItem.update({ where: { id: a.id }, data: { validationStatus: "APPROVED", validatedById: s.org.editor.userId, validatedAt: new Date() } })).rejects.toThrow(/revisor técnico/);
    // Devolução exige motivo; depois, novo pedido e aprovação.
    expect(fields(await err(reviewAction(s.reviewer, a.id, { decision: "REJECT" }))).note).toBeTruthy();
    await reviewAction(s.reviewer, a.id, { decision: "REJECT", note: "Falta a foto da pintura." });
    expect((await getAction(s.org.viewer, a.id))).toMatchObject({ validationStatus: "REJECTED", validationNote: "Falta a foto da pintura." });
    await addEvidence(s.org.editor, a.id, "Pintura concluída", { name: "pintura.png", type: "image/png", data: png });
    await requestValidation(s.org.editor, a.id);
    await reviewAction(s.reviewer, a.id, { decision: "APPROVE", note: "Conferido em visita." });
    await setActionStatus(s.org.editor, a.id, { status: "DONE", reason: "Serviço aceito." });
    const g = await getAction(s.org.viewer, a.id);
    expect(g).toMatchObject({ executionStatus: "DONE", validationStatus: "APPROVED", completionNote: "Serviço aceito.", evidenceCount: 3, overdue: false });
    expect(g.validatedBy).toContain("Revisora");
    // Encerrada: não muda mais (serviço e banco).
    expect((await err(updateAction(s.org.editor, a.id, { title: "Outro", justification: "x", responsibleId: s.resp.id, dueDate: "2027-01-05" }))).code).toBe("CLOSED");
    await expect(db.actionItem.update({ where: { id: a.id }, data: { title: "Outro" } })).rejects.toThrow(/encerrada/);
  });

  it("reinspeção depois da intervenção (RF-134)", async () => {
    const all = await listActions(s.org.viewer, s.project.id, {});
    const pending = all.find((x) => x.title === "Trocar disjuntor")!;
    expect((await err(addReinspection(s.org.editor, pending.id, { inspectedOn: "2027-01-15", result: "RESOLVED", notes: "ok" }))).code).toBe("NOT_EXECUTED");
    const done = all.find((x) => x.recommendation?.id === s.rec.id)!;
    expect(fields(await err(addReinspection(s.org.editor, done.id, { inspectedOn: "2027-01-15", result: "RESOLVED" }))).notes).toBeTruthy();
    const r = await addReinspection(s.org.editor, done.id, { inspectedOn: "2027-01-15", result: "RESOLVED", notes: "Porta fecha normalmente; sem corrosão.", campaignId: s.c.id });
    expect((await getAction(s.org.viewer, done.id)).reinspections[0]).toMatchObject({ result: "RESOLVED", inspectedOn: "2027-01-15", campaign: { id: s.c.id } });
    await expect(db.actionReinspection.update({ where: { id: r.id }, data: { notes: "x" } })).rejects.toThrow(/integrity/);
  });

  it("histórico preserva alterações, responsáveis, prazos e situações (RF-136)", async () => {
    const a = (await listActions(s.org.viewer, s.project.id, {})).find((x) => x.title === "Trocar disjuntor")!;
    const resp2 = await createResponsible(s.org.admin, { name: "Engenharia Elétrica ME" });
    const payload = { title: "Trocar disjuntor", justification: "Aquecimento acima do normal.", responsibleId: resp2.id, dueDate: "2027-03-01", requiresValidation: true };
    expect(fields(await err(updateAction(s.org.editor, a.id, payload))).changeReason).toBeTruthy();
    await updateAction(s.org.editor, a.id, { ...payload, changeReason: "Empresa anterior sem disponibilidade." });
    const h = await actionHistory(s.org.viewer, a.id);
    const upd = h.find((x) => x.action === "Alterada")!;
    expect(upd.changes).toMatchObject({ responsibleId: { from: s.resp.id, to: resp2.id }, reason: "Empresa anterior sem disponibilidade." });
    expect(JSON.stringify(upd.changes)).toContain("2027-03-01");
    expect(h.map((x) => x.action)).toEqual(expect.arrayContaining(["Criada", "Situação alterada"]));
    await expect(db.actionItem.delete({ where: { id: a.id } })).rejects.toThrow(/integrity/);
    // Responsável inativo não pode ser atribuído.
    await setResponsibleStatus(s.org.admin, resp2.id, "INACTIVE");
    expect(fields(await err(updateAction(s.org.editor, a.id, { ...payload, dueDate: "2027-03-02", changeReason: "x" }))).responsibleId).toBeTruthy();
  });

  it("isola organizações e empreendimentos", async () => {
    const other = await scenario("Outra");
    const plan = (await listPlans(s.org.viewer, s.project.id))[0];
    expect((await err(getPlan(other.org.admin, plan.id))).status).toBe(404);
    expect((await err(createAction(s.org.editor, plan.id, { occurrenceId: other.o1, title: "x", justification: "x", responsibleId: s.resp.id, dueDate: "2027-01-01" }))).status).toBe(422);
    expect((await err(createPlan(s.org.editor, s.project.id, { title: "x", recommendationIds: [other.rec.id], defaultResponsibleId: s.resp.id, defaultDueDate: "2027-01-01" }))).status).toBe(422);
  });
});
