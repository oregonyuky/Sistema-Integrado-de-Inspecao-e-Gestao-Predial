import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import type { Ctx } from "@/server/context";
import { accessFor, authorizeRoute } from "@/server/access";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncFile, syncOps } from "@/server/services/field-sync";
import { adminCreateUser, createRecommendation, setEvidence } from "@/server/services/occurrences";
import { createAssessment, listPriorityCriteria, validateAssessment } from "@/server/services/priorities";
import { createResponsible } from "@/server/services/responsibles";
import { createPlan, listActions } from "@/server/services/actions";
import { decidePublication, listNotifications, requestPublication } from "@/server/services/users";
import {
  addComment, commentsOf, createRequest, listRequests, managementReport, portalActions, portalDashboard, portalOccurrence, portalOccurrences, portalPhoto, portalProjects,
  portalReportFile, portalReports, triageRequest, portalMaintenance, portalMaintenanceFile,
} from "@/server/services/portal";
import { createActivity, createMaintenancePlan, exportMaintenancePlan, publishRevision, recordExecution, updateActivity } from "@/server/services/maintenance";
import zlib from "node:zlib";

function docXml(buf: Buffer) {
  let i = 0;
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i)) >= 0) {
    const method = buf.readUInt16LE(i + 8); const size = buf.readUInt32LE(i + 18); const nameLen = buf.readUInt16LE(i + 26); const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString();
    const start = i + 30 + nameLen + extra;
    if (name === "word/document.xml") { const data = buf.subarray(start, start + size); return (method === 8 ? zlib.inflateRawSync(data) : data).toString("utf8"); }
    i = start + size;
  }
  return "";
}
import { createReport, issueRevision, updateRevision, listReportTemplates } from "@/server/services/reports";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000008000000060802000000716748ac0000001649444154785e633c9162c4800d3061156560a08b0400cf08016ae900b6f70000000049454e44ae426082", "hex");

async function sessionCtx(userId: string): Promise<Ctx> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const a = await accessFor(u);
  return { organizationId: u.organizationId, userId: u.id, role: u.role, profile: u.profile, permissions: a.permissions, projectScope: a.projectScope };
}

async function scenario() {
  const org = await makeOrg("Portal");
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const other = await createProject(org.admin, { ...projectPayload(client.id), code: "OUTRO", name: "Outro" });
  const b = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f = await createLocation(org.admin, project.id, floorPayload(b.id, "T", { name: "Térreo", floorOrder: 0 }));
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  const comp = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro geral", locationId: f.id });
  const c = await createCampaign(org.admin, project.id, { title: "Inspeção 2026", scopeDescription: "x", plannedStart: "2026-12-01", plannedEnd: "2026-12-10", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [ele.id] });
  await generateRoute(org.admin, c.id);
  const pkg = await campaignPackage(org.editor, c.id);
  const rec = pkg.records.find((r) => r.componentId === comp.id)!.id;
  const o1 = uid(); const o2 = uid(); const ph1 = uid(); const ph2 = uid();
  await syncOps(org.editor, c.id, { ops: [
    { opId: uid(), kind: "occurrence.set", at: now(), id: o1, recordId: rec, base: null, changes: { title: "Corrosão na porta do quadro", description: "Dobradiças corroídas." } },
    { opId: uid(), kind: "occurrence.set", at: now(), id: o2, recordId: rec, base: null, changes: { title: "Rascunho não publicado" } },
  ] });
  for (const id of [ph1, ph2]) await syncFile(org.editor, c.id, { opId: uid(), kind: "photo.add", at: now(), id, recordId: rec, fileName: `${id}.png`, mimeType: "image/png", caption: id === ph1 ? "Porta" : "Interna" }, { data: png });
  for (const id of [ph1, ph2]) await setEvidence(org.editor, o1, { kind: "photo", itemId: id, linked: true });
  const rv = await adminCreateUser(org.admin, { name: "Revisora", email: `r-${uid()}@t.test`, password: "senha-de-teste-123", profile: "REVIEWER", professionalRegistry: "CREA 1" });
  const reviewer = await sessionCtx(rv.id);
  const crit = await listPriorityCriteria(org.viewer);
  const a = await createAssessment(org.editor, o1, { priority: "P1", criterionId: crit[0].id, justification: "Partes energizadas.", treatmentDeadline: "2027-01-10", immediateRisk: true, immediateMeasures: "Isolar." });
  await validateAssessment(reviewer, a.id);
  await createRecommendation(org.editor, o1, { kind: "CORRECTIVE", title: "Trocar dobradiças", description: "Trocar e repintar." });
  const resp = await createResponsible(org.admin, { name: "Elétrica Silva" });
  await createPlan(org.editor, project.id, { title: "Plano", occurrenceIds: [o1, o2], defaultResponsibleId: resp.id, defaultDueDate: "2026-01-15" });
  await db.$executeRaw`UPDATE action_items SET due_date = '2026-01-15' WHERE plan_id IN (SELECT id FROM action_plans WHERE project_id = ${project.id}::uuid)`;
  const cu = await adminCreateUser(org.admin, { name: "Síndica", email: `c-${uid()}@t.test`, password: "senha-de-teste-123", profile: "CLIENT", projectIds: [project.id] });
  const clientCtx = await sessionCtx(cu.id);
  const publish = async (entityType: "OCCURRENCE" | "PHOTO" | "ACTION" | "REPORT_REVISION", entityId: string) => {
    const p = await requestPublication(org.editor, { entityType, entityId });
    await decidePublication(reviewer, p.id, "approve", {});
  };
  return { org, project, other, c, o1, o2, ph1, ph2, reviewer, clientCtx, cu, publish, comp, resp };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-13 portal do cliente", () => {
  let s: S;
  beforeAll(async () => { s = await scenario(); });

  it("o cliente só consulta empreendimentos autorizados, também pela API (RF-137)", async () => {
    expect((await portalProjects(s.clientCtx)).map((p) => p.id)).toEqual([s.project.id]);
    expect((await err(portalDashboard(s.clientCtx, s.other.id))).status).toBe(404);
    expect((await err(portalOccurrences(s.clientCtx, s.other.id, {}))).status).toBe(404);
    await authorizeRoute(new NextRequest(`http://x/api/portal/projects/${s.project.id}`), s.clientCtx);
    expect((await err(authorizeRoute(new NextRequest(`http://x/api/projects/${s.project.id}/occurrences`), s.clientCtx))).status).toBe(403);
    const intrusa = await makeOrg("Intrusa");
    expect((await err(portalDashboard(intrusa.viewer, s.project.id))).status).toBe(404);
  });

  it("ocorrência em rascunho não aparece; após publicação autorizada passa a ser consultável (RF-139 a RF-142)", async () => {
    expect(await portalOccurrences(s.clientCtx, s.project.id, {})).toEqual([]);
    expect((await err(portalOccurrence(s.clientCtx, s.o1))).status).toBe(404);
    const p = await requestPublication(s.org.editor, { entityType: "OCCURRENCE", entityId: s.o1 });
    expect(await portalOccurrences(s.clientCtx, s.project.id, {})).toEqual([]); // só pedida, não aprovada
    await decidePublication(s.reviewer, p.id, "approve", {});
    expect((await listNotifications(s.clientCtx)).items[0]).toMatchObject({ kind: "PORTAL_UPDATE", title: "Nova ocorrência publicada" }); // RF-147
    const [o] = await portalOccurrences(s.clientCtx, s.project.id, {});
    expect(o).toMatchObject({ publicCode: expect.stringMatching(/^OCR-/), title: "Corrosão na porta do quadro", system: "Elétrica", priority: { level: "P1", deadline: "2027-01-10" }, immediateRisk: true });
    expect(o.location).toMatchObject({ floor: "Térreo", component: expect.stringContaining("Quadro geral") });
    expect(o.recommendations[0].title).toBe("Trocar dobradiças");
    expect(o.photos).toEqual([]); // fotos não liberadas
    await s.publish("PHOTO", s.ph1);
    const d = await portalOccurrence(s.clientCtx, s.o1);
    expect(d.photos.map((f) => f.id)).toEqual([s.ph1]);
    expect((await portalPhoto(s.clientCtx, s.ph1)).data.equals(png)).toBe(true);
    expect((await err(portalPhoto(s.clientCtx, s.ph2))).status).toBe(404);
    expect((await err(portalOccurrence(s.clientCtx, s.o2))).status).toBe(404);
    expect((await portalOccurrences(s.clientCtx, s.project.id, { priority: "P2" }))).toEqual([]);
  });

  it("ações publicadas com prazos e atrasos; laudo publicado para baixar (RF-143 a RF-145)", async () => {
    const acts = await listActions(s.org.viewer, s.project.id, {});
    expect(await portalActions(s.clientCtx, s.project.id)).toEqual([]);
    await s.publish("ACTION", acts.find((a) => a.occurrence.id === s.o1)!.id);
    const [a] = await portalActions(s.clientCtx, s.project.id);
    expect(a).toMatchObject({ dueDate: "2026-01-15", overdue: true, status: "PENDING", priority: "Prioridade 1", occurrence: { id: s.o1 } });
    expect(a.daysLate).toBeGreaterThan(0);
    // Laudo
    const r = await createReport(s.org.editor, s.project.id, { campaignId: s.c.id, title: "Laudo 2026" });
    const eng = await adminCreateUser(s.org.admin, { name: "Eng", email: `e-${uid()}@t.test`, password: "senha-de-teste-123", profile: "ENGINEER", professionalRegistry: "CREA 9" });
    const tpl = (await listReportTemplates(s.org.viewer))[0];
    await updateRevision(s.org.editor, r.revisionId, { templateId: tpl.id, methodology: "Visual.", conclusion: "Regular.", technicalLeadId: eng.id, responsibilityKind: "ART", responsibilityNumber: "123", occurrenceIds: [s.o1], photoIds: [], anamnesisIds: [], evaluationIds: [] });
    expect((await err(requestPublication(s.org.editor, { entityType: "REPORT_REVISION", entityId: r.revisionId }))).status).toBe(422); // minuta não é publicável
    await issueRevision(await sessionCtx(eng.id), r.revisionId);
    expect(await portalReports(s.clientCtx, s.project.id)).toEqual([]);
    expect((await err(portalReportFile(s.clientCtx, r.revisionId, "pdf"))).status).toBe(404);
    await s.publish("REPORT_REVISION", r.revisionId);
    expect((await portalReports(s.clientCtx, s.project.id))[0]).toMatchObject({ revision: 0, state: "ISSUED", campaign: { id: s.c.id } });
    const pdf = await portalReportFile(s.clientCtx, r.revisionId, "pdf");
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("resumo e histórico só com dados publicados; relatório gerencial exportável (RF-138, RF-146, RF-150)", async () => {
    const d = await portalDashboard(s.clientCtx, s.project.id);
    expect(d.occurrences).toMatchObject({ total: 1, byPriority: { P1: 1 } });
    expect(d.occurrences.immediate).toHaveLength(1);
    expect(d.actions).toMatchObject({ total: 1, overdue: 1, done: 0 });
    expect(d.inspections).toEqual([expect.objectContaining({ id: s.c.id, occurrences: 1 })]);
    for (const f of ["pdf", "docx"]) {
      const r = await managementReport(s.clientCtx, s.project.id, f);
      expect(r.data.length).toBeGreaterThan(1000);
      expect(r.name).toBe(`relatorio-gerencial-${s.project.code}.${f}`);
    }
    expect((await err(managementReport(s.clientCtx, s.other.id, "pdf"))).status).toBe(404);
  });

  it("solicitações vão para triagem sem virar ocorrência validada; comentários entre cliente e engenharia (RF-148, RF-149)", async () => {
    expect(fields(await err(createRequest(s.clientCtx, s.project.id, { title: "", description: "x" }, null))).title).toBeTruthy();
    const r = await createRequest(s.clientCtx, s.project.id, { title: "Infiltração no hall", description: "Mancha no teto do hall após chuva.", locationText: "Hall do bloco 1" }, { name: "mancha.png", type: "image/png", data: png });
    expect(r.publicCode).toMatch(/^SOL-\d{6}$/);
    expect((await listNotifications(s.org.editor)).items.some((n) => n.kind === "CLIENT_REQUEST")).toBe(true);
    const occBefore = await db.fieldOccurrence.count({ where: { organizationId: s.org.orgId } });
    let [q] = await listRequests(s.clientCtx, s.project.id);
    expect(q).toMatchObject({ status: "RECEIVED", hasFile: true, linkedOccurrence: null });
    expect(await db.fieldOccurrence.count({ where: { organizationId: s.org.orgId } })).toBe(occBefore);
    await expect(db.clientRequest.create({ data: { organizationId: s.org.orgId, projectId: s.project.id, title: "x", description: "y", requestStatus: "ACCEPTED", createdById: s.cu.id } })).rejects.toThrow(/triagem/);
    expect((await err(triageRequest(s.clientCtx, r.id, { decision: "DISMISSED", note: "x" }))).status).toBe(403);
    expect(fields(await err(triageRequest(s.org.editor, r.id, { decision: "LINKED", note: "Mesma ocorrência." }))).occurrenceId).toBeTruthy();
    await triageRequest(s.org.editor, r.id, { decision: "LINKED", note: "É a mesma ocorrência já registrada.", occurrenceId: s.o2 });
    [q] = await listRequests(s.clientCtx, s.project.id);
    expect(q).toMatchObject({ status: "LINKED", linkedOccurrence: null }); // ocorrência ligada não publicada fica oculta ao cliente
    expect((await listRequests(s.org.editor, s.project.id))[0].linkedOccurrence).toMatchObject({ id: s.o2 });
    expect((await listNotifications(s.clientCtx)).items[0].title).toContain("foi analisada");
    expect((await err(triageRequest(s.org.editor, r.id, { decision: "DISMISSED", note: "x" }))).code).toBe("TRIAGED");
    // Comentários
    await addComment(s.clientCtx, { entityType: "OCCURRENCE", entityId: s.o1, body: "Quando a porta será trocada?" });
    await addComment(s.org.editor, { entityType: "OCCURRENCE", entityId: s.o1, body: "Prevista para janeiro." });
    const cs = await commentsOf(s.clientCtx, "OCCURRENCE", s.o1);
    expect(cs.map((c) => [c.body, c.fromClient])).toEqual([["Quando a porta será trocada?", true], ["Prevista para janeiro.", false]]);
    expect((await err(addComment(s.clientCtx, { entityType: "OCCURRENCE", entityId: s.o2, body: "x" }))).status).toBe(404); // não publicada
    expect((await err(addComment(s.org.viewer, { entityType: "OCCURRENCE", entityId: s.o1, body: "x" }))).status).toBe(403);
    await expect(db.portalComment.updateMany({ where: { entityId: s.o1 }, data: { body: "outro" } })).rejects.toThrow(/integrity/);
  });

  it("manutenção no portal: só plano com versão publicada, com as atividades dessa versão, calendário e programa para baixar", async () => {
    const shift = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const plan = await createMaintenancePlan(s.org.editor, s.project.id, { title: "Plano de manutenção", startDate: shift(-60), horizonMonths: 12 });
    const base = {
      target: "COMPONENT", componentId: s.comp.id, title: "Reaperto do quadro geral", maintenanceType: "PREVENTIVE", frequencyUnit: "MONTHS", frequencyValue: 1,
      periodicityBasis: "ABNT NBR 5674", firstDueDate: shift(-45), procedure: "Reapertar bornes.", verification: "Checklist assinado.", responsibleId: s.resp.id,
      documentIds: [], normSectionIds: [], estimatedCost: "300,00", costBasis: "Contrato interno",
    };
    const act = await createActivity(s.org.editor, plan.id, base);
    // Sem versão publicada, o plano não existe para o portal.
    expect(await portalMaintenance(s.clientCtx, s.project.id)).toEqual([]);
    expect((await err(portalMaintenanceFile(s.clientCtx, plan.id, "pdf"))).status).toBe(404);
    expect((await portalDashboard(s.clientCtx, s.project.id)).maintenance).toBeNull();

    await publishRevision(s.org.editor, plan.id, { source: "INITIAL", reason: "Primeira versão." });
    const first = (await portalMaintenance(s.clientCtx, s.project.id))[0];
    const dueBefore = first.items.find((i) => i.state === "OVERDUE")!.dueDate;
    await recordExecution(s.org.editor, act.id, { dueDate: dueBefore, executedOn: shift(-1), executedBy: "Elétrica Silva", notes: null, actualCost: null });
    // Alteração ainda não publicada não aparece para o cliente.
    await updateActivity(s.org.editor, act.id, { ...base, title: "Título interno não publicado" });

    const [m] = await portalMaintenance(s.clientCtx, s.project.id);
    expect(m).toMatchObject({ publicCode: plan.publicCode, version: 1 });
    expect(m.activities.map((a) => a.title)).toEqual(["Reaperto do quadro geral"]);
    expect(m.items.find((i) => i.dueDate === dueBefore)).toMatchObject({ state: "DONE", executedOn: shift(-1) });
    expect(m.summary.DONE).toBe(1);
    expect(m.summary.OVERDUE).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(m)).not.toMatch(/estimatedCost|actualCost|300/); // sem custos no portal
    expect(m.next.every((i) => i.state !== "DONE")).toBe(true);
    const dash = await portalDashboard(s.clientCtx, s.project.id);
    expect(dash.maintenance).toMatchObject({ plans: 1, done: 1 });

    const pdf = await portalMaintenanceFile(s.clientCtx, plan.id, "pdf");
    expect(pdf.data.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.name).toBe(`${plan.publicCode}-programa-manutencao-rev01.pdf`);
    const docx = await portalMaintenanceFile(s.clientCtx, plan.id, "docx");
    expect(docx.data.subarray(0, 2).toString()).toBe("PK");
    const xml = docXml(docx.data);
    expect(xml).toContain("Reaperto do quadro geral");
    expect(xml).not.toContain("Título interno não publicado");
    expect(xml).not.toContain("não publicado)"); // o programa do portal é sempre a versão publicada
    // A equipe, no sistema, continua exportando o conteúdo atual.
    const internal = docXml((await exportMaintenancePlan(s.org.editor, plan.id, "docx")).data);
    expect(internal).toContain("Título interno não publicado");
    // Plano de empreendimento não liberado para o cliente: 404.
    const otherPlan = await createMaintenancePlan(s.org.editor, s.other.id, { title: "Outro", startDate: shift(0), horizonMonths: 12 });
    expect((await err(portalMaintenanceFile(s.clientCtx, otherPlan.id, "pdf"))).status).toBe(404);
    expect((await err(portalMaintenance(s.clientCtx, s.other.id))).status).toBe(404);
  });

  it("retirar a publicação tira o item do portal na hora", async () => {
    const pub = await db.publication.findFirstOrThrow({ where: { entityId: s.o1, state: "PUBLISHED" } });
    await db.publication.update({ where: { id: pub.id }, data: { state: "WITHDRAWN", withdrawnAt: new Date(), withdrawnById: s.org.editor.userId, withdrawReason: "Reclassificação." } });
    expect(await portalOccurrences(s.clientCtx, s.project.id, {})).toEqual([]);
    expect((await err(portalPhoto(s.clientCtx, s.ph1))).status).toBe(404); // foto de ocorrência retirada também sai
  });
});
