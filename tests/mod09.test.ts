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
import { createResponsible } from "@/server/services/responsibles";
import { createDocument, listDocumentTypes } from "@/server/services/documents";
import { createEdition, createNorm, createSection } from "@/server/services/norms";
import { createIntervention } from "@/server/services/interventions";
import { listOptions } from "@/server/services/options";
import { createCampaign } from "@/server/services/campaigns";
import {
  addMaintenanceEvidence, createActivity, createMaintenancePlan, getActivity, getMaintenanceEvidenceFile, getMaintenancePlan, getPlanRevision, listMaintenancePlans,
  exportMaintenancePlan, maintenanceCalendar, publishRevision, recordExecution, updateActivity, voidExecution,
} from "@/server/services/maintenance";
import { addMonths, dueDates, nthDue, stateOf } from "@/lib/maintenance";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const today = () => new Date().toISOString().slice(0, 10);
const shift = (days: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
/** Texto de um DOCX: extrai word/document.xml do ZIP (deflate). */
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
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const hid = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "HID", name: "Hidráulica" });
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const bomba = await createCatalogItem(org.admin, { kind: "TYPE", parentId: hid.id, code: "BOMBA", name: "Bomba" });
  await selectProjectSystem(org.admin, project.id, { systemId: hid.id });
  const pump = await createComponent(org.admin, project.id, { typeId: bomba.id, name: "Bomba de recalque 1", locationId: f1.id });
  const resp = await createResponsible(org.admin, { name: "HidroServ Ltda", companyName: "HidroServ" });
  const types = await listDocumentTypes(org.admin);
  const manual = await createDocument(org.editor, project.id, { documentTypeId: types[0].id, title: "Manual da bomba" }, { name: "manual.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4\n%manual\n") });
  const n = await createNorm(org.editor, { code: "ABNT NBR 5674", title: "Manutenção de edificações", issuer: "ABNT" });
  const e = await createEdition(org.editor, n.id, { edition: "2012", isCurrent: true });
  const sec = await createSection(org.editor, e.id, { ref: "5", title: "Programa de manutenção" });
  return { org, project, hid, ele, pump, resp, manual, sec };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-09 calendário (funções puras)", () => {
  it("gera datas pela periodicidade, mantendo o dia de referência no fim do mês (RF-111)", () => {
    expect(dueDates("2027-01-31", "MONTHS", 1, "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(dueDates("2027-01-01", "WEEKS", 2, "2027-01-01", "2027-02-01")).toEqual(["2027-01-01", "2027-01-15", "2027-01-29"]);
    expect(dueDates("2027-03-10", "ONCE", null, "2027-01-01", "2027-12-31")).toEqual(["2027-03-10"]);
    expect(nthDue("2024-02-29", "YEARS", 1, 1)).toBe("2025-02-28");
    expect(addMonths("2026-12-15", 12)).toBe("2027-12-15");
    expect(stateOf("2026-01-01", false, "2026-06-01")).toBe("OVERDUE");
    expect(stateOf("2026-06-20", false, "2026-06-01")).toBe("PENDING");
    expect(stateOf("2026-09-01", false, "2026-06-01")).toBe("PLANNED");
    expect(stateOf("2026-01-01", true, "2026-06-01")).toBe("DONE");
  });
});

describe("MOD-09 plano de manutenção", () => {
  let s: S; let planId = ""; let monthly = ""; let yearly = "";
  beforeAll(async () => { s = await scenario("Mnt"); });

  it("cria atividades por sistema ou componente com tipo, periodicidade fundamentada, procedimento, verificação e responsável (RF-103 a RF-107)", async () => {
    const p = await createMaintenancePlan(s.org.editor, s.project.id, { title: "Plano de manutenção 2027", startDate: shift(-60), horizonMonths: 12 });
    expect(p.publicCode).toMatch(/^PMP-\d{6}$/);
    planId = p.id;
    const base = {
      target: "COMPONENT", componentId: s.pump.id, title: "Inspeção e lubrificação da bomba", maintenanceType: "PREVENTIVE", frequencyUnit: "MONTHS", frequencyValue: 1,
      periodicityBasis: "Manual do fabricante (item 7) e ABNT NBR 5674", firstDueDate: shift(-45), procedure: "Verificar ruído, vibração e vazamentos; lubrificar mancais.",
      verification: "Checklist assinado e leitura do horímetro.", responsibleId: s.resp.id, documentIds: [s.manual.id], normSectionIds: [s.sec.id],
      materials: "Graxa", equipment: "Engraxadeira", labor: "1 técnico, 1 h", estimatedCost: "150,00", costBasis: "Contrato 2026",
    };
    let e = await err(createActivity(s.org.editor, planId, { ...base, periodicityBasis: "" }));
    expect(fields(e).periodicityBasis).toBeTruthy();
    e = await err(createActivity(s.org.editor, planId, { ...base, frequencyValue: null }));
    expect(fields(e).frequencyValue).toBeTruthy();
    e = await err(createActivity(s.org.editor, planId, { ...base, target: "SYSTEM", systemId: s.ele.id }));
    expect(fields(e).systemId).toBeTruthy(); // sistema não selecionado no empreendimento
    expect(fields(await err(createActivity(s.org.editor, planId, { ...base, verification: "" }))).verification).toBeTruthy();
    const a = await createActivity(s.org.editor, planId, base);
    expect(a.publicCode).toMatch(/^MNT-\d{6}$/);
    monthly = a.id;
    const y = await createActivity(s.org.editor, planId, { ...base, target: "SYSTEM", systemId: s.hid.id, componentId: null, title: "Limpeza dos reservatórios", maintenanceType: "ROUTINE", frequencyUnit: "MONTHS", frequencyValue: 6, firstDueDate: shift(10), documentIds: [], normSectionIds: [], estimatedCost: 800 });
    yearly = y.id;
    const g = await getActivity(s.org.viewer, monthly);
    expect(g).toMatchObject({ maintenanceType: "PREVENTIVE", frequency: "A cada mês", target: "COMPONENT", responsible: { name: "HidroServ Ltda" }, estimatedCost: 150, materials: "Graxa" });
    expect(g.documents[0].title).toBe("Manual da bomba");
    expect(g.norms[0].label).toContain("ABNT NBR 5674");
    await expect(db.maintenanceActivity.update({ where: { id: monthly }, data: { systemId: s.hid.id } })).rejects.toThrow(/target/);
    await expect(db.maintenanceActivity.update({ where: { id: monthly }, data: { frequencyUnit: "ONCE" } })).rejects.toThrow(/frequency/);
  });

  it("gera o calendário e controla previstas, realizadas, atrasadas e pendentes (RF-111, RF-113)", async () => {
    const cal = await maintenanceCalendar(s.org.viewer, planId, {});
    const pump = cal.items.filter((i) => i.activityId === monthly);
    expect(pump.length).toBeGreaterThanOrEqual(11);
    expect(pump[0]).toMatchObject({ dueDate: shift(-45), state: "OVERDUE" });
    expect(pump[1].state).toBe("OVERDUE"); // ~15 dias atrás
    expect(pump[2].state).toBe("PENDING"); // nos próximos 30 dias
    expect(pump.at(-1)!.state).toBe("PLANNED");
    expect(cal.summary.OVERDUE).toBe(2);
    expect(cal.summary.estimatedCost).toBeGreaterThan(0);
    expect((await maintenanceCalendar(s.org.viewer, planId, { state: "OVERDUE" })).items).toHaveLength(2);
    const list = await listMaintenancePlans(s.org.viewer, s.project.id);
    expect(list[0].summary.OVERDUE).toBe(2);
  });

  it("registra a execução na data prevista, com comprovação; não aceita data fora da série nem execução futura (RF-112)", async () => {
    const due = shift(-45);
    expect(fields(await err(recordExecution(s.org.editor, monthly, { dueDate: shift(-44), executedOn: today(), executedBy: "HidroServ" }))).dueDate).toBeTruthy();
    expect(fields(await err(recordExecution(s.org.editor, monthly, { dueDate: due, executedOn: shift(2), executedBy: "HidroServ" }))).executedOn).toBeTruthy();
    const ex = await recordExecution(s.org.editor, monthly, { dueDate: due, executedOn: shift(-40), executedBy: "HidroServ — técnico João", notes: "Mancal ruidoso, lubrificado.", actualCost: "180" });
    expect((await err(recordExecution(s.org.editor, monthly, { dueDate: due, executedOn: shift(-40), executedBy: "x" }))).code).toBe("ALREADY_DONE");
    expect(fields(await err(addMaintenanceEvidence(s.org.editor, ex.id, "", null))).description).toBeTruthy();
    const ev = await addMaintenanceEvidence(s.org.editor, ex.id, "Checklist assinado", { name: "checklist.png", type: "image/png", data: png });
    expect((await getMaintenanceEvidenceFile(s.org.viewer, ev.id)).data.equals(png)).toBe(true);
    const cal = await maintenanceCalendar(s.org.viewer, planId, {});
    expect(cal.items.find((i) => i.activityId === monthly && i.dueDate === due)).toMatchObject({ state: "DONE", execution: { executedBy: "HidroServ — técnico João", evidences: 1, actualCost: 180 } });
    expect(cal.summary).toMatchObject({ OVERDUE: 1, DONE: 1, actualCost: 180 });
    // Anular volta a ocorrência para atrasada; a execução anulada continua registrada.
    const ex2 = await recordExecution(s.org.editor, monthly, { dueDate: nthDue(shift(-45), "MONTHS", 1, 1)!, executedOn: today(), executedBy: "HidroServ" });
    expect(fields(await err(voidExecution(s.org.editor, ex2.id, {}))).reason).toBeTruthy();
    await voidExecution(s.org.editor, ex2.id, { reason: "Lançada na atividade errada." });
    const g = await getActivity(s.org.viewer, monthly);
    expect(g.executions.map((x) => x.status)).toEqual(expect.arrayContaining(["ACTIVE", "INACTIVE"]));
    await expect(db.maintenanceExecution.update({ where: { id: ex.id }, data: { executedBy: "outro" } })).rejects.toThrow(/integrity/);
    await expect(db.maintenanceEvidence.delete({ where: { id: ev.id } })).rejects.toThrow(/integrity/);
  });

  it("publica versões do plano conforme inspeções e intervenções, preservando as anteriores (RF-114)", async () => {
    let g = await getMaintenancePlan(s.org.viewer, planId);
    expect(g.unpublishedChanges).toBe(true);
    const r1 = await publishRevision(s.org.editor, planId, { source: "INITIAL", reason: "Primeira versão do plano." });
    expect(r1.version).toBe(1);
    expect((await err(publishRevision(s.org.editor, planId, { source: "OTHER", reason: "x" }))).code).toBe("NO_CHANGES");
    // Revisão após inspeção: muda a periodicidade da bomba.
    const cur = await getActivity(s.org.viewer, monthly);
    await updateActivity(s.org.editor, monthly, {
      target: "COMPONENT", componentId: s.pump.id, title: cur.title, maintenanceType: "PREVENTIVE", frequencyUnit: "WEEKS", frequencyValue: 2, periodicityBasis: "Inspeção 2027 constatou desgaste; manual (item 7.2).",
      firstDueDate: cur.firstDueDate, procedure: cur.procedure, verification: cur.verification, responsibleId: s.resp.id, documentIds: [s.manual.id], normSectionIds: [], estimatedCost: 150,
    });
    expect((await getMaintenancePlan(s.org.viewer, planId)).unpublishedChanges).toBe(true);
    expect(fields(await err(publishRevision(s.org.editor, planId, { source: "INSPECTION", reason: "Inspeção 2027." }))).campaignId).toBeTruthy();
    const camp = await createCampaign(s.org.admin, s.project.id, { title: "Inspeção 2027", scopeDescription: "Tudo", plannedStart: "2027-01-01", plannedEnd: "2027-01-10", members: [{ userId: s.org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [s.hid.id] });
    const r2 = await publishRevision(s.org.editor, planId, { source: "INSPECTION", campaignId: camp.id, reason: "Inspeção 2027: desgaste na bomba exige intervalo menor." });
    expect(r2.version).toBe(2);
    const v1 = await getPlanRevision(s.org.viewer, r1.id);
    const v2 = await getPlanRevision(s.org.viewer, r2.id);
    expect(v1.snapshot.activities.find((a) => a.id === monthly)!.frequency).toBe("A cada mês");
    expect(v2.snapshot.activities.find((a) => a.id === monthly)!.frequency).toBe("A cada 2 semanas");
    await expect(db.maintenancePlanRevision.update({ where: { id: r1.id }, data: { reason: "x" } })).rejects.toThrow(/integrity/);
    // Revisão após intervenção.
    const [itype] = await listOptions(s.org.viewer, "INTERVENTION_TYPE");
    const iv = await createIntervention(s.org.editor, s.project.id, { typeId: itype.id, name: "Troca da bomba 2", componentIds: [s.pump.id] });
    await updateActivity(s.org.editor, yearly, { ...(await getActivity(s.org.viewer, yearly)), target: "SYSTEM", systemId: s.hid.id, responsibleId: s.resp.id, documentIds: [], normSectionIds: [], frequencyValue: 12 });
    const r3 = await publishRevision(s.org.editor, planId, { source: "INTERVENTION", interventionId: iv.id, reason: "Após a troca da bomba." });
    g = await getMaintenancePlan(s.org.viewer, planId);
    expect(g.revisions.map((r) => [r.version, r.source])).toEqual([[3, "INTERVENTION"], [2, "INSPECTION"], [1, "INITIAL"]]);
    expect(g.revisions[0].intervention).toMatchObject({ name: "Troca da bomba 2" });
    expect(g.unpublishedChanges).toBe(false);
    expect(r3.version).toBe(3);
    // Histórico da atividade preserva valores anteriores.
    const h = (await getActivity(s.org.viewer, monthly)).history.find((x) => x.action === "UPDATE")!;
    expect(h.changes).toMatchObject({ frequencyUnit: { from: "MONTHS", to: "WEEKS" } });
  });

  it("exporta o Programa de Manutenção Predial (NBR 5674) em PDF e DOCX, com as atividades, o cronograma, os custos e os indicadores", async () => {
    const pdf = await exportMaintenancePlan(s.org.viewer, planId, "pdf");
    expect(pdf.name).toMatch(/^PMP-\d{6}-programa-manutencao-rev\d{2}\.pdf$/);
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect((pdf.data.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(5);
    const docx = await exportMaintenancePlan(s.org.viewer, planId, "docx");
    expect(docx.data.subarray(0, 2).toString()).toBe("PK");
    const xml = docxXml(docx.data);
    for (const t of ["PROGRAMA DE MANUTENÇÃO PREDIAL", "CONTROLE DO DOCUMENTO", "Histórico de revisões", "SUMÁRIO", "1. APRESENTAÇÃO", "Inventário dos sistemas", "Modalidades de manutenção",
      "6. PROGRAMA DE MANUTENÇÃO PREVENTIVA", "7. PROGRAMA DE MANUTENÇÃO ROTINEIRA", "Cronograma anual", "Previsão orçamentária", "9. PRIORIZAÇÃO DAS INTERVENÇÕES", "Fluxo de atendimento",
      "14. INDICADORES DE DESEMPENHO", "Cumprimento do programa", "18. APROVAÇÃO DO DOCUMENTO", "ANEXO I — CHECKLIST DE MANUTENÇÃO PREVENTIVA", "ANEXO II — MODELO DE ORDEM DE SERVIÇO",
      "ANEXO III — LIVRO DE REGISTRO DE MANUTENÇÃO", "ANEXO IV — CADASTRO DE EQUIPAMENTOS", "ANEXO V — MATRIZ DE CONTROLE DA MANUTENÇÃO", "ANEXO VI — MATRIZ DE RASTREABILIDADE DOCUMENTAL",
      "Inspeção e lubrificação da bomba", "Limpeza dos reservatórios", "Hidráulica", "HidroServ Ltda"])
      expect(xml).toContain(t);
    expect((await err(exportMaintenancePlan(s.org.viewer, planId, "xls"))).status).toBe(422);
    const other = await makeOrg("OutraExport");
    expect((await err(exportMaintenancePlan(other.admin, planId, "pdf"))).status).toBe(404);
  });

  it("isola organizações", async () => {
    const other = await makeOrg("Outra");
    expect((await err(getMaintenancePlan(other.admin, planId))).status).toBe(404);
    expect((await err(createActivity(other.admin, planId, {}))).status).toBe(404);
  });
});
