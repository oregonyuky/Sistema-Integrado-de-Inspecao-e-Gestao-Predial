import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import type { Ctx } from "@/server/context";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncOps } from "@/server/services/field-sync";
import { adminCreateUser, createDiagnosis, updateOccurrenceAnalysis } from "@/server/services/occurrences";
import { createAssessment, listPriorityCriteria, validateAssessment } from "@/server/services/priorities";
import { createResponsible } from "@/server/services/responsibles";
import { addEvidence, createPlan, listActions, reviewAction, requestValidation, setActionStatus } from "@/server/services/actions";
import { createRequirement, listDocumentTypes, setRequirementStatus } from "@/server/services/documents";
import { listOptions } from "@/server/services/options";
import { dashboard } from "@/server/services/dashboard";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});

/** Empreendimento com 2 blocos, 2 sistemas, 4 componentes; campanha 1 (3 ocorrências) e campanha 2 (2 ocorrências, 1 persistente). */
async function scenario() {
  const org = await makeOrg("Dash");
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const b2 = await createBuilding(org.admin, project.id, buildingPayload("B2"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const f2 = await createLocation(org.admin, project.id, floorPayload(b2.id, "T", { name: "Térreo B2", floorOrder: 0 }));
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const hid = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "HID", name: "Hidráulica" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
  const bo = await createCatalogItem(org.admin, { kind: "TYPE", parentId: hid.id, code: "BO", name: "Bomba" });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  await selectProjectSystem(org.admin, project.id, { systemId: hid.id });
  const c1 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro B1", locationId: f1.id });
  const c2 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro B2", locationId: f2.id });
  const c3 = await createComponent(org.admin, project.id, { typeId: bo.id, name: "Bomba 1", locationId: f1.id });
  const c4 = await createComponent(org.admin, project.id, { typeId: bo.id, name: "Bomba 2", locationId: f1.id });
  const rv = await adminCreateUser(org.admin, { name: "Revisora", email: `r-${uid()}@t.test`, role: "EDITOR", password: "senha-de-teste-123", technicalReviewer: true, professionalRegistry: "CREA 1" });
  const reviewer: Ctx = { organizationId: org.orgId, userId: rv.id, role: "EDITOR" };
  const camp = async (title: string, start: string) => {
    const c = await createCampaign(org.admin, project.id, { title, scopeDescription: "x", plannedStart: start, plannedEnd: start, members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [ele.id, hid.id] });
    await generateRoute(org.admin, c.id);
    const pkg = await campaignPackage(org.editor, c.id);
    const rec = (comp: string) => pkg.records.find((r) => r.componentId === comp)!;
    return { c, rec };
  };
  const C1 = await camp("Inspeção 2025", "2025-12-01");
  const C2 = await camp("Inspeção 2026", "2026-12-01");
  const op = (c: Awaited<ReturnType<typeof camp>>, comp: string, changes: Record<string, unknown>) => ({ opId: uid(), kind: "record.set", at: now(), id: c.rec(comp).id, base: c.rec(comp).fields, changes });
  const occ = (c: Awaited<ReturnType<typeof camp>>, comp: string, title: string) => { const id = uid(); return { id, op: { opId: uid(), kind: "occurrence.set", at: now(), id, recordId: c.rec(comp).id, base: null, changes: { title } } }; };
  // Campanha 1: 3 inspecionados (1 parcial), 1 sem acesso; 3 ocorrências.
  const o1 = occ(C1, c1.id, "Corrosão no quadro B1"); const o2 = occ(C1, c2.id, "Disjuntor aquecido B2"); const o3 = occ(C1, c3.id, "Vazamento na bomba");
  await syncOps(org.editor, C1.c.id, { ops: [op(C1, c1.id, { coverage: "COMPLETE", condition: "POOR" }), op(C1, c2.id, { coverage: "COMPLETE", condition: "CRITICAL" }), op(C1, c3.id, { coverage: "PARTIAL", condition: "FAIR", evaluatedParts: "Carcaça", coverageLimitations: "Motor sem acesso" }), op(C1, c4.id, { coverage: "INACCESSIBLE", coverageJustification: "Trancado" }), o1.op, o2.op, o3.op] });
  // Campanha 2: 1 inspecionado bom, 3 pendentes; 2 ocorrências (uma persistente de o1).
  const p1 = occ(C2, c1.id, "Corrosão no quadro B1 (persiste)"); const p2 = occ(C2, c4.id, "Ruído na bomba 2");
  await syncOps(org.editor, C2.c.id, { ops: [op(C2, c1.id, { coverage: "COMPLETE", condition: "FAIR" }), p1.op, p2.op] });
  await updateOccurrenceAnalysis(org.editor, p1.id, { previousOccurrenceId: o1.id });
  const types = await listOptions(org.viewer, "IRREGULARITY_TYPE");
  await updateOccurrenceAnalysis(org.editor, o1.id, { irregularityTypeId: types[0].id });
  await updateOccurrenceAnalysis(org.editor, o2.id, { irregularityTypeId: types[0].id });
  // Prioridades validadas: o1 P1, o2 P2.
  const crit = await listPriorityCriteria(org.viewer);
  for (const [id, pr, ci] of [[o1.id, "P1", 0], [o2.id, "P2", 1]] as const) {
    const a = await createAssessment(org.editor, id, { priority: pr, criterionId: crit[ci].id, justification: "j", treatmentDeadline: "2027-01-01" });
    await validateAssessment(reviewer, a.id);
  }
  await createDiagnosis(org.editor, o3.id, { outcome: "CONCLUSIVE", conclusion: "rascunho" });
  // Ações: 3 (uma concluída, uma atrasada).
  const resp = await createResponsible(org.admin, { name: "Empresa" });
  await createPlan(org.editor, project.id, { title: "Plano", occurrenceIds: [o1.id, o2.id, o3.id], defaultResponsibleId: resp.id, defaultDueDate: "2027-06-01" });
  const acts = await listActions(org.viewer, project.id, {});
  await db.$executeRaw`UPDATE action_items SET due_date = '2026-01-01' WHERE id = ${acts.find((a) => a.occurrence.id === o2.id)!.id}::uuid`;
  const done = acts.find((a) => a.occurrence.id === o3.id)!;
  await setActionStatus(org.editor, done.id, { status: "IN_PROGRESS" });
  await addEvidence(org.editor, done.id, "Foto", null);
  await requestValidation(org.editor, done.id);
  await reviewAction(reviewer, done.id, { decision: "APPROVE" });
  await setActionStatus(org.editor, done.id, { status: "DONE" });
  // Documentos: 3 itens (1 recebido, 1 solicitado, 1 pendente).
  const dt = await listDocumentTypes(org.admin);
  const r1 = await createRequirement(org.editor, project.id, { documentTypeId: dt[0].id, title: "Projeto elétrico" });
  const r2 = await createRequirement(org.editor, project.id, { documentTypeId: dt[1].id, title: "Manual" });
  await createRequirement(org.editor, project.id, { documentTypeId: dt[2].id, title: "ART" });
  await setRequirementStatus(org.editor, r1.id, { requestStatus: "RECEIVED", date: "2026-12-01" });
  await setRequirementStatus(org.editor, r2.id, { requestStatus: "REQUESTED", date: "2026-12-01", requestedFrom: "Síndica" });
  const other = await createProject(org.admin, { ...projectPayload(client.id), code: "OUT", name: "Outro" });
  await createComponent(org.admin, other.id, { typeId: qd.id, name: "Quadro do outro" }).catch(() => null);
  return { org, project, other, C1, C2, b1, b2, o1, o2, o3 };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-12 dashboard técnico (RF-169)", () => {
  let s: S;
  beforeAll(async () => { s = await scenario(); });

  it("calcula os 15 indicadores para a campanha escolhida (campanha 1)", async () => {
    const d = await dashboard(s.org.viewer, { projectId: s.project.id, campaignId: s.C1.c.id });
    const k = d.kpis;
    expect(Object.keys(k)).toHaveLength(15);
    expect(k["KPI-001"]).toEqual({ components: 4 });
    expect(k["KPI-002"]).toMatchObject({ inScope: 4, inspected: 3, inspectedPct: 75 });
    expect(k["KPI-003"]).toMatchObject({ total: 1, INACCESSIBLE: 1, PENDING: 0 });
    expect(k["KPI-004"]).toEqual({ total: 3 });
    expect(k["KPI-005"].map((b) => [b.label, b.value])).toEqual([["Elétrica", 2], ["Hidráulica", 1]]);
    expect(Object.fromEntries(k["KPI-006"].map((b) => [b.label, b.value]))).toEqual({ [s.b1.name]: 2, [s.b2.name]: 1 });
    expect(k["KPI-007"]).toEqual({ P1: 1, P2: 1, P3: 0, NONE: 1 });
    expect(k["KPI-008"].find((b) => b.label === "Não classificada")!.value).toBe(1);
    expect(k["KPI-009"]).toMatchObject({ pending: 3, NONE: 2, DRAFT: 1 });
    expect(k["KPI-010"]).toMatchObject({ pending: 2 });
    expect(k["KPI-011"]).toEqual({ overdue: 1 });
    expect(k["KPI-012"]).toMatchObject({ done: 1, total: 3 });
    expect(k["KPI-013"]).toMatchObject({ total: 3, RECEIVED: 1, REQUESTED: 1, PENDING: 1 });
    expect(k["KPI-014"][0]).toMatchObject({ current: { code: s.C1.c.code, occurrences: 3 }, previous: null });
    const ele = k["KPI-015"].find((x) => x.label === "Elétrica")!;
    expect(ele).toMatchObject({ POOR: 1, CRITICAL: 1, total: 2 });
  });

  it("sem campanha, usa a mais recente; compara com a anterior e atualiza ao filtrar (KPI-014)", async () => {
    const d = await dashboard(s.org.viewer, { projectId: s.project.id });
    expect(d.scope.campaigns.map((c) => c.id)).toEqual([s.C2.c.id]);
    expect(d.kpis["KPI-004"].total).toBe(2);
    expect(d.kpis["KPI-002"]).toMatchObject({ inScope: 4, inspected: 1, inspectedPct: 25 });
    expect(d.kpis["KPI-003"]).toMatchObject({ PENDING: 3 });
    expect(d.kpis["KPI-014"][0]).toMatchObject({ current: { code: s.C2.c.code, occurrences: 2, inspectedPct: 25 }, previous: { code: s.C1.c.code, occurrences: 3, inspectedPct: 75 }, persistent: 1, new: 1, notFoundAgain: 2 });
    expect(d.kpis["KPI-015"].find((x) => x.label === "Elétrica")).toMatchObject({ FAIR: 1, total: 1 });
  });

  it("respeita os registros autorizados e valida os filtros", async () => {
    const all = await dashboard(s.org.viewer, {});
    expect(all.scope.projects).toBe(2);
    const ctx: Ctx = { ...s.org.viewer, projectScope: [s.other.id] };
    const lim = await dashboard(ctx, {});
    expect(lim.scope.projects).toBe(1);
    expect(lim.kpis["KPI-004"].total).toBe(0);
    expect((await err(dashboard(ctx, { projectId: s.project.id }))).status).toBe(404);
    expect(fields(await err(dashboard(s.org.viewer, { campaignId: s.C1.c.id }))).campaignId).toBeTruthy();
    expect((await err(dashboard(s.org.viewer, { projectId: s.other.id, campaignId: s.C1.c.id }))).status).toBe(422);
    const other = await makeOrg("Fora");
    expect((await err(dashboard(other.viewer, { projectId: s.project.id }))).status).toBe(404);
  });
});
