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
import { createRecommendation } from "@/server/services/occurrences";
import { createResponsible } from "@/server/services/responsibles";
import { createDocument, listDocumentTypes } from "@/server/services/documents";
import {
  acceptRenovation, addProgress, addProgressEvidence, addRenovationResponsible, createRenovation, deleteStage, getRenovation, getRenovationEvidenceFile, linkRenovationDocument,
  listRenovations, physicalProgress, saveBudgetItem, saveProposal, saveStage, selectProposal, setProposalStatus, setRenovationPhase, updateRenovation,
} from "@/server/services/renovations";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const shift = (days: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const fac = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "FAC", name: "Fachada" });
  const rev = await createCatalogItem(org.admin, { kind: "TYPE", parentId: fac.id, code: "REV", name: "Revestimento" });
  await selectProjectSystem(org.admin, project.id, { systemId: fac.id });
  const comp = await createComponent(org.admin, project.id, { typeId: rev.id, name: "Fachada norte", locationId: f1.id });
  const c = await createCampaign(org.admin, project.id, { title: "Inspeção", scopeDescription: "Fachadas", plannedStart: "2026-12-01", plannedEnd: "2026-12-20", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [fac.id] });
  await generateRoute(org.admin, c.id);
  const pkg = await campaignPackage(org.editor, c.id);
  const occ = uid();
  await syncOps(org.editor, c.id, { ops: [{ opId: uid(), kind: "occurrence.set", at: new Date().toISOString(), id: occ, recordId: pkg.records[0].id, base: null, changes: { title: "Destacamento de pastilhas" } }] });
  const rec = await createRecommendation(org.editor, occ, { kind: "CORRECTIVE", title: "Recuperar o revestimento da fachada norte", description: "Remover pastilhas soltas e reassentar." });
  const resp = await createResponsible(org.admin, { name: "Eng. Ana Lima", companyName: "Lima Engenharia", professionalRegistration: "CREA-SP 99999" });
  const types = await listDocumentTypes(org.admin);
  const doc = (title: string) => createDocument(org.editor, project.id, { documentTypeId: types[0].id, title }, { name: `${title}.pdf`, type: "application/pdf", data: Buffer.from(`%PDF-1.4\n%${title}\n`) });
  return { org, project, rec, resp, doc };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-10 plano de reforma", () => {
  let s: S; let id = "";
  beforeAll(async () => { s = await scenario("Ref"); });

  it("registra a necessidade ligada às recomendações, com escopo, limites e memorial (RF-115 a RF-117)", async () => {
    expect(fields(await err(createRenovation(s.org.editor, s.project.id, { title: "Fachada", need: "" }))).need).toBeTruthy();
    const r = await createRenovation(s.org.editor, s.project.id, { title: "Recuperação da fachada norte", need: "Destacamento de pastilhas com risco de queda.", recommendationIds: [s.rec.id] });
    expect(r.publicCode).toMatch(/^REF-\d{6}$/);
    id = r.id;
    await updateRenovation(s.org.editor, id, { title: "Recuperação da fachada norte", need: "Destacamento de pastilhas com risco de queda.", scope: "Remoção das pastilhas soltas, regularização da base e reassentamento.", limits: "Somente a fachada norte, do 1º ao 4º pavimento.", memorial: "Argamassa colante AC-III; rejunte flexível; juntas de movimentação a cada 3 m.", recommendationIds: [s.rec.id] });
    const g = await getRenovation(s.org.viewer, id);
    expect(g).toMatchObject({ phase: "PLANNING", limits: "Somente a fachada norte, do 1º ao 4º pavimento." });
    expect(g.recommendations[0]).toMatchObject({ publicCode: s.rec.publicCode, occurrence: { title: "Destacamento de pastilhas" } });
    const other = await scenario("Outra");
    expect(fields(await err(createRenovation(s.org.editor, s.project.id, { title: "x", need: "x", recommendationIds: [other.rec.id] }))).recommendationIds).toBeTruthy();
  });

  it("projetos, responsáveis com ART/RRT e propostas comparadas (RF-118 a RF-120)", async () => {
    const proj = await s.doc("Projeto de fachada");
    await linkRenovationDocument(s.org.editor, id, { documentId: proj.id, purpose: "PROJECT" });
    expect((await err(linkRenovationDocument(s.org.editor, id, { documentId: proj.id, purpose: "PROJECT" }))).code).toBe("DUPLICATE");
    expect(fields(await err(addRenovationResponsible(s.org.editor, id, { responsibleId: s.resp.id, role: "DESIGNER", documentKind: "ART", documentNumber: "" }))).documentNumber).toBeTruthy();
    await addRenovationResponsible(s.org.editor, id, { responsibleId: s.resp.id, role: "DESIGNER", documentKind: "ART", documentNumber: "2620260000001" });
    const a = await saveProposal(s.org.editor, id, null, { supplier: "Fachadas Brasil", technicalSummary: "Andaime fachadeiro, equipe de 4.", technicalScore: 8, price: "185.000,00", durationDays: 60, warrantyMonths: 60, validUntil: shift(30) });
    const b = await saveProposal(s.org.editor, id, null, { supplier: "Reforma Já", technicalSummary: "Balancim, equipe de 2.", technicalScore: 6, price: 142000, durationDays: 90, warrantyMonths: 24 });
    expect(fields(await err(saveProposal(s.org.editor, id, null, { supplier: "X", technicalSummary: "y", price: "", durationDays: 0 }))).durationDays).toBeTruthy();
    const g = await getRenovation(s.org.viewer, id);
    const pa = g.proposals.find((p) => p.id === a.id)!; const pb = g.proposals.find((p) => p.id === b.id)!;
    expect(pa.price).toBe(185000);
    expect(pa.best).toEqual({ price: false, duration: true, score: true });
    expect(pb.best).toEqual({ price: true, duration: false, score: false });
    expect(fields(await err(selectProposal(s.org.editor, a.id, {}))).selectionReason).toBeTruthy();
    await selectProposal(s.org.editor, b.id, { selectionReason: "Menor preço." });
    await selectProposal(s.org.editor, a.id, { selectionReason: "Melhor técnica e menor prazo; garantia de 5 anos." });
    const g2 = await getRenovation(s.org.viewer, id);
    expect(g2.proposals.filter((p) => p.selected).map((p) => p.id)).toEqual([a.id]);
    expect((await err(setProposalStatus(s.org.editor, a.id, "INACTIVE"))).code).toBe("SELECTED");
    await expect(db.renovationProposal.update({ where: { id: b.id }, data: { selected: true, selectionReason: "x" } })).rejects.toThrow();
  });

  it("cronograma por etapas e orçamento estimado e contratado (RF-121, RF-122)", async () => {
    expect((await err(setRenovationPhase(s.org.editor, id, { phase: "IN_PROGRESS" }))).message).toContain("etapa");
    expect(fields(await err(saveStage(s.org.editor, id, null, { name: "Andaime", plannedStart: "2027-02-10", plannedEnd: "2027-02-01" }))).plannedEnd).toBeTruthy();
    const s1 = await saveStage(s.org.editor, id, null, { name: "Montagem do andaime", plannedStart: "2027-02-01", plannedEnd: "2027-02-05", weight: 1 });
    const s2 = await saveStage(s.org.editor, id, null, { name: "Recuperação do revestimento", plannedStart: "2027-02-06", plannedEnd: "2027-03-20", weight: "3", sortOrder: 1 });
    const tmp = await saveStage(s.org.editor, id, null, { name: "Provisória", plannedStart: "2027-02-01", plannedEnd: "2027-02-02" });
    await deleteStage(s.org.editor, tmp.id);
    await saveBudgetItem(s.org.editor, id, null, { description: "Andaime", stageId: s1.id, estimatedCost: "20000", contractedCost: "18500" });
    await saveBudgetItem(s.org.editor, id, null, { description: "Mão de obra e materiais", stageId: s2.id, estimatedCost: 160000, contractedCost: 166500 });
    expect(fields(await err(saveBudgetItem(s.org.editor, id, null, { description: "Vazio" }))).estimatedCost).toBeTruthy();
    const g = await getRenovation(s.org.viewer, id);
    expect(g.stages.map((x) => x.name)).toEqual(["Montagem do andaime", "Recuperação do revestimento"]);
    expect(g.budget).toMatchObject({ estimated: 180000, contracted: 185000 });
    expect((await listRenovations(s.org.viewer, s.project.id))[0]).toMatchObject({ start: "2027-02-01", end: "2027-03-20", estimated: 180000, contracted: 185000, progress: 0 });
  });

  it("execução com avanço físico ponderado e evidências (RF-123)", async () => {
    const g = await getRenovation(s.org.viewer, id);
    const [st1, st2] = g.stages;
    expect((await err(addProgress(s.org.editor, st1.id, { reportedOn: shift(0), progressPct: 50, notes: "x" }))).code).toBe("NOT_IN_PROGRESS");
    await setRenovationPhase(s.org.editor, id, { phase: "CONTRACTING" });
    await setRenovationPhase(s.org.editor, id, { phase: "IN_PROGRESS" });
    expect(fields(await err(addProgress(s.org.editor, st1.id, { reportedOn: shift(0), progressPct: 120, notes: "x" }))).progressPct).toBeTruthy();
    expect(fields(await err(addProgress(s.org.editor, st1.id, { reportedOn: shift(3), progressPct: 50, notes: "x" }))).reportedOn).toBeTruthy();
    const p1 = await addProgress(s.org.editor, st1.id, { reportedOn: shift(-2), progressPct: 100, notes: "Andaime montado e vistoriado." });
    await addProgress(s.org.editor, st2.id, { reportedOn: shift(-1), progressPct: 40, notes: "Remoção concluída no 1º e 2º pavimentos." });
    expect(fields(await err(addProgressEvidence(s.org.editor, p1.id, "Foto do andaime", null))).file).toBeTruthy();
    const e = await addProgressEvidence(s.org.editor, p1.id, "Foto do andaime montado", { name: "andaime.png", type: "image/png", data: png });
    expect((await getRenovationEvidenceFile(s.org.viewer, e.id)).data.equals(png)).toBe(true);
    const g2 = await getRenovation(s.org.viewer, id);
    expect(g2.progress).toBe(55); // (1×100 + 3×40) / 4
    expect(physicalProgress([{ weight: 1, progressPct: 100 }, { weight: 3, progressPct: 40 }])).toBe(55);
    expect(g2.stages[0]).toMatchObject({ progressPct: 100, actualStart: shift(-2), actualEnd: shift(-2) });
    expect(g2.progressEntries[0].evidences.length + g2.progressEntries[1].evidences.length).toBe(1);
    await expect(db.renovationProgress.update({ where: { id: p1.id }, data: { notes: "y" } })).rejects.toThrow(/integrity/);
    expect((await err(deleteStage(s.org.editor, st1.id))).code).toBe("HAS_PROGRESS");
  });

  it("entrega exige etapas concluídas e documentação final; o aceite encerra a reforma (RF-124)", async () => {
    const g = await getRenovation(s.org.viewer, id);
    const acc = { acceptedAt: shift(0), acceptedByName: "Maria Souza", acceptedByRole: "Síndica", acceptanceNotes: "Recebida sem pendências." };
    let e = await err(acceptRenovation(s.org.editor, id, acc));
    expect(e.message).toContain("Recuperação do revestimento");
    expect(e.message).toContain("documento de entrega");
    await addProgress(s.org.editor, g.stages[1].id, { reportedOn: shift(0), progressPct: 100, notes: "Concluída." });
    const asBuilt = await s.doc("Termo de garantia e as built");
    await linkRenovationDocument(s.org.editor, id, { documentId: asBuilt.id, purpose: "DELIVERY" });
    expect(fields(await err(acceptRenovation(s.org.editor, id, { ...acc, acceptedByName: "" }))).acceptedByName).toBeTruthy();
    await expect(db.renovation.update({ where: { id }, data: { phase: "DELIVERED" } })).rejects.toThrow(/delivery/);
    await acceptRenovation(s.org.editor, id, acc);
    const d = await getRenovation(s.org.viewer, id);
    expect(d).toMatchObject({ phase: "DELIVERED", progress: 100, acceptance: { acceptedByName: "Maria Souza", acceptedByRole: "Síndica" } });
    expect((await err(saveStage(s.org.editor, id, null, { name: "x", plannedStart: "2027-01-01", plannedEnd: "2027-01-02" }))).code).toBe("CLOSED");
    await expect(db.renovation.update({ where: { id }, data: { title: "outro" } })).rejects.toThrow(/entregue/);
    expect(d.history.map((h) => h.action)).toEqual(expect.arrayContaining(["CREATE", "PROPOSAL_SELECT", "PROGRESS", "ACCEPT"]));
    // Cancelamento exige motivo.
    const r2 = await createRenovation(s.org.editor, s.project.id, { title: "Pintura", need: "Desgaste." });
    expect(fields(await err(setRenovationPhase(s.org.editor, r2.id, { phase: "CANCELLED" }))).reason).toBeTruthy();
    await setRenovationPhase(s.org.editor, r2.id, { phase: "CANCELLED", reason: "Adiada para 2028." });
  });

  it("isola organizações", async () => {
    const other = await makeOrg("Intrusa");
    expect((await err(getRenovation(other.admin, id))).status).toBe(404);
  });
});
