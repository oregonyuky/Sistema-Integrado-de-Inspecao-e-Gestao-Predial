import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent, getComponent } from "@/server/services/components";
import { createResponsible } from "@/server/services/responsibles";
import { listAudit } from "@/server/services/history";
import {
  addAnalysis, addDocumentLink, addDocumentVersion, applyDefaultChecklist, createDocument, createDocumentType, createRequirement, getDocument,
  getVersionFile, listDocumentTypes, listDocuments, listRequirements, removeDocumentLink, setDocumentStatus, setDocumentTypeStatus,
  setRequirementStatus, updateDocument, updateDocumentType, validityOf, voidAnalysis,
} from "@/server/services/documents";
import { createAnamnesis, listAnamnesis, setAnamnesisStatus, updateAnamnesis } from "@/server/services/anamnesis";
import { createEvaluation, finalizeEvaluation, getEvaluation, listEvaluations, setEvaluationStatus, updateEvaluation } from "@/server/services/evaluations";
import { toDate } from "@/server/validation";
import { todayISO } from "@/lib/dates";
import { clientPayload, err, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const pdf = (n = 1) => ({ name: `doc-${n}.pdf`, type: "application/pdf", data: Buffer.from(`%PDF-1.4\n% versão ${n}\n`) });
const xlsx = { name: "planilha.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", data: Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(40)]) };
const png = { name: "foto.png", type: "image/png", data: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]) };
const shift = (days: number) => { const d = toDate(todayISO()); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const types = await listDocumentTypes(org.admin);
  const t = (code: string) => types.find((x) => x.code === code)!;
  return { org, project, types, t };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("RF-026 tipos de documento (classificação)", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("DocTipos"); });

  it("vem com tipos prontos para projetos, manuais, laudos, ART, RRT e certificados", () => {
    const cats = new Set(s.types.map((x) => x.category));
    for (const c of ["PROJECT", "MANUAL", "REPORT", "ART", "RRT", "CERTIFICATE"]) expect(cats.has(c as never)).toBe(true);
    expect(s.t("CERT_BOMBEIROS")).toMatchObject({ requiresExpiry: true, inDefaultChecklist: true, builtin: true });
  });

  it("o usuário acrescenta e ajusta tipos; viewer não", async () => {
    const n = await createDocumentType(s.org.editor, { name: "Laudo de estanqueidade de gás", category: "REPORT", requiresExpiry: true });
    expect(n).toMatchObject({ code: "LAUDO_DE_ESTANQUEIDADE_DE_GAS", builtin: false });
    expect((await err(createDocumentType(s.org.editor, { name: "laudo de estanqueidade de gás", category: "REPORT" }))).status).toBe(409);
    expect((await err(createDocumentType(s.org.viewer, { name: "X", category: "OTHER" }))).status).toBe(403);
    const u = await updateDocumentType(s.org.editor, s.t("ART").id, { name: "ART", category: "ART", inDefaultChecklist: true });
    expect(u).toMatchObject({ name: "ART", code: "ART", inDefaultChecklist: true });
    expect((await err(createDocumentType(s.org.editor, { name: "Sem classe" }))).status).toBe(422);
  });

  it("isola por organização", async () => {
    const other = await scenario("DocTiposOutra");
    expect(other.types.find((x) => x.code === "LAUDO_DE_ESTANQUEIDADE_DE_GAS")).toBeUndefined();
    expect((await err(createRequirement(other.org.admin, other.project.id, { documentTypeId: s.t("ART").id }))).status).toBe(422);
  });
});

describe("RF-023/025 checklist documental e controle de recebimento", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Checklist"); });

  it("aplica o checklist padrão uma vez e permite itens próprios", async () => {
    const r = await applyDefaultChecklist(s.org.editor, s.project.id);
    expect(r.added).toBe(s.types.filter((x) => x.inDefaultChecklist).length);
    expect((await applyDefaultChecklist(s.org.editor, s.project.id)).added).toBe(0);
    const own = await createRequirement(s.org.editor, s.project.id, { documentTypeId: s.t("LAUDO").id, title: "Laudo de fachada 2024", mandatory: false });
    expect(own).toMatchObject({ title: "Laudo de fachada 2024", mandatory: false, requestStatus: "PENDING" });
    expect((await err(createRequirement(s.org.editor, s.project.id, { documentTypeId: s.t("LAUDO").id, title: "laudo de fachada 2024" }))).status).toBe(409);
  });

  it("registra solicitado, recebido, pendente e indisponível com datas e motivo", async () => {
    const { items } = await listRequirements(s.org.viewer, s.project.id);
    const [a, b, c] = items;
    const ra = await setRequirementStatus(s.org.editor, a.id, { requestStatus: "REQUESTED", requestedFrom: "Síndico", dueDate: shift(10) });
    expect(ra).toMatchObject({ requestStatus: "REQUESTED", requestedFrom: "Síndico", requestedAt: todayISO(), dueDate: shift(10) });
    expect((await setRequirementStatus(s.org.editor, b.id, { requestStatus: "RECEIVED", date: shift(-2) })).receivedAt).toBe(shift(-2));
    expect(fields(await err(setRequirementStatus(s.org.editor, c.id, { requestStatus: "UNAVAILABLE" }))).reason).toBeTruthy();
    expect((await setRequirementStatus(s.org.editor, c.id, { requestStatus: "UNAVAILABLE", reason: "Construtora não localizou o projeto" })).unavailableReason).toMatch(/Construtora/);
    expect((await err(setRequirementStatus(s.org.editor, a.id, { requestStatus: "RECEIVED", date: shift(5) }))).status).toBe(422);
    const back = await setRequirementStatus(s.org.editor, c.id, { requestStatus: "PENDING" });
    expect(back).toMatchObject({ requestStatus: "PENDING", unavailableReason: null });
    const sum = (await listRequirements(s.org.viewer, s.project.id)).summary;
    expect(sum).toMatchObject({ REQUESTED: 1, RECEIVED: 1 });
    expect(sum.PENDING).toBe(sum.total - 2);
    const audits = await db.auditLog.count({ where: { entityType: "document_requirement", entityId: c.id, action: "STATUS" } });
    expect(audits).toBe(2);
  });

  it("solicitação com prazo vencido aparece como atrasada", async () => {
    const r = await createRequirement(s.org.editor, s.project.id, { documentTypeId: s.t("RRT").id });
    await db.documentRequirement.update({ where: { id: r.id }, data: { requestStatus: "REQUESTED", requestedAt: toDate(shift(-20)), dueDate: toDate(shift(-1)) } });
    expect((await listRequirements(s.org.viewer, s.project.id)).items.find((x) => x.id === r.id)?.overdue).toBe(true);
  });

  it("o banco exige motivo para indisponível e data para recebido", async () => {
    const r = await createRequirement(s.org.editor, s.project.id, { documentTypeId: s.t("CERT_ELEVADOR").id });
    await expect(db.documentRequirement.update({ where: { id: r.id }, data: { requestStatus: "UNAVAILABLE" } })).rejects.toThrow();
    await expect(db.documentRequirement.update({ where: { id: r.id }, data: { requestStatus: "RECEIVED" } })).rejects.toThrow();
  });
});

describe("RF-024/028/030 documentos, validade e versões", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Docs"); });

  it("anexa PDF, imagem e planilha; recusa outros formatos e conteúdo falso", async () => {
    const t = s.t("LAUDO").id;
    for (const f of [pdf(), png, xlsx]) expect((await createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: f.name }, f)).currentVersion?.fileName).toBe(f.name);
    expect((await err(createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "x" }, { name: "a.exe", type: "application/x-msdownload", data: Buffer.from("MZ") }))).status).toBe(422);
    expect((await err(createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "x" }, { name: "falso.pdf", type: "application/pdf", data: Buffer.from("não é pdf") }))).status).toBe(422);
    expect((await err(createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "x" }, null))).status).toBe(422);
    expect((await err(createDocument(s.org.viewer, s.project.id, { documentTypeId: t, title: "x" }, pdf()))).status).toBe(403);
  });

  it("enviar o documento de um item do checklist marca o item como recebido", async () => {
    const r = await createRequirement(s.org.editor, s.project.id, { documentTypeId: s.t("CERT_BOMBEIROS").id });
    await setRequirementStatus(s.org.editor, r.id, { requestStatus: "REQUESTED" });
    const d = await createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("CERT_BOMBEIROS").id, requirementId: r.id, title: "AVCB", expiryDate: shift(200) }, pdf());
    expect(d.requirement?.id).toBe(r.id);
    const after = (await listRequirements(s.org.viewer, s.project.id)).items.find((x) => x.id === r.id)!;
    expect(after).toMatchObject({ requestStatus: "RECEIVED", receivedAt: todayISO() });
    expect(after.documents.map((x) => x.id)).toEqual([d.id]);
  });

  it("calcula a validade: vencido, a vencer, válido, sem data quando exigida", async () => {
    expect(validityOf(toDate(shift(-1)), true).state).toBe("EXPIRED");
    expect(validityOf(toDate(shift(10)), true)).toEqual({ state: "EXPIRING", daysLeft: 10 });
    expect(validityOf(toDate(shift(90)), false).state).toBe("VALID");
    expect(validityOf(null, true).state).toBe("MISSING");
    expect(validityOf(null, false).state).toBe("NONE");
    const t = s.t("LAUDO_SPDA").id;
    await createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "SPDA vencido", issueDate: shift(-400), expiryDate: shift(-5) }, pdf());
    await createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "SPDA sem data" }, pdf());
    const { summary } = await listDocuments(s.org.viewer, s.project.id, {});
    expect(summary).toMatchObject({ EXPIRED: 1, MISSING: 1 });
    expect((await listDocuments(s.org.viewer, s.project.id, { validity: "EXPIRED" })).items.map((d) => d.title)).toEqual(["SPDA vencido"]);
    expect(fields(await err(createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "x", issueDate: shift(-1), expiryDate: shift(-2) }, pdf()))).expiryDate).toBeTruthy();
  });

  it("preserva todas as versões e o banco impede alterá-las", async () => {
    const d = await createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("PROJ_EST").id, title: "Projeto estrutural" }, pdf(1));
    const v2 = await addDocumentVersion(s.org.editor, d.id, pdf(2), "Revisão R1 do calculista");
    expect(v2.versions.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect(v2.currentVersion).toMatchObject({ versionNumber: 2, changeNote: "Revisão R1 do calculista" });
    const old = await getVersionFile(s.org.viewer, v2.versions[1].id);
    expect(old.data.toString()).toContain("versão 1");
    await expect(db.documentVersion.update({ where: { id: v2.versions[1].id }, data: { fileName: "x.pdf" } })).rejects.toThrow(/integrity/);
    await expect(db.documentVersion.delete({ where: { id: v2.versions[1].id } })).rejects.toThrow(/integrity/);
    const other = await makeOrg("DocsOutra");
    expect((await err(getVersionFile(other.admin, v2.versions[0].id))).status).toBe(404);
  });

  it("edita os dados e desativa sem apagar; tudo vai para a auditoria", async () => {
    const d = await createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("ART").id, title: "ART projeto" }, pdf());
    const u = await updateDocument(s.org.editor, d.id, { documentTypeId: s.t("ART").id, title: "ART do projeto estrutural", documentNumber: "SP2024-000123" });
    expect(u).toMatchObject({ title: "ART do projeto estrutural", documentNumber: "SP2024-000123" });
    await setDocumentStatus(s.org.editor, d.id, "INACTIVE");
    expect((await listDocuments(s.org.viewer, s.project.id, {})).items.map((x) => x.id)).not.toContain(d.id);
    expect((await getDocument(s.org.viewer, d.id)).versions).toHaveLength(1);
    expect((await err(addDocumentVersion(s.org.editor, d.id, pdf(2), null))).status).toBe(409);
    const actions = (await listAudit(s.org.admin, "document", d.id)).map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["CREATE", "UPDATE", "DEACTIVATE"]));
  });
});

describe("RF-027 análise documental e RF-029 vínculo técnico", () => {
  let s: S; let docId: string; let sysId: string; let compId: string;
  beforeAll(async () => {
    s = await scenario("Analise");
    const sys = await createCatalogItem(s.org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrico" });
    const typ = await createCatalogItem(s.org.admin, { kind: "TYPE", parentId: sys.id, code: "ELE.QD", name: "Quadro" });
    await selectProjectSystem(s.org.admin, s.project.id, { systemId: sys.id });
    const c = await createComponent(s.org.admin, s.project.id, { typeId: typ.id, name: "QGBT" });
    sysId = sys.id; compId = c.id;
    docId = (await createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("PROJ_ELE").id, title: "Projeto elétrico" }, pdf())).id;
  });

  it("registra resultado e ressalvas da análise, ligado à versão analisada", async () => {
    expect(fields(await err(addAnalysis(s.org.editor, docId, { result: "CONFORMING_WITH_RESERVATIONS", summary: "Ok", analyzedOn: todayISO() }))).reservations).toBeTruthy();
    const d = await addAnalysis(s.org.editor, docId, { result: "CONFORMING_WITH_RESERVATIONS", summary: "Projeto compatível com o executado", reservations: "Quadro do térreo não consta", analyzedOn: todayISO(), analystName: "Eng. Ana" });
    expect(d.latestAnalysis).toMatchObject({ result: "CONFORMING_WITH_RESERVATIONS", reservations: "Quadro do térreo não consta", versionNumber: 1 });
    expect((await err(addAnalysis(s.org.editor, docId, { result: "CONFORMING", summary: "x", analyzedOn: shift(3) }))).status).toBe(422);
  });

  it("análise não é editada: é anulada com motivo e substituída", async () => {
    const d = await getDocument(s.org.viewer, docId);
    expect((await err(voidAnalysis(s.org.editor, d.latestAnalysis!.id, {}))).status).toBe(422);
    const v = await voidAnalysis(s.org.editor, d.latestAnalysis!.id, { reason: "Analisada a versão errada" });
    expect(v.latestAnalysis).toBeNull();
    expect(v.analyses[0]).toMatchObject({ status: "INACTIVE", voidReason: "Analisada a versão errada" });
    await expect(db.documentAnalysis.update({ where: { id: v.analyses[0].id }, data: { versionId: null } })).rejects.toThrow(/integrity/);
  });

  it("vincula o documento a sistemas e componentes; aparece na ficha do componente", async () => {
    await addDocumentLink(s.org.editor, docId, { systemId: sysId });
    const d = await addDocumentLink(s.org.editor, docId, { componentId: compId });
    expect(d.links.map((l) => l.system?.name ?? l.component?.name).sort()).toEqual(["Elétrico", "QGBT"]);
    expect((await err(addDocumentLink(s.org.editor, docId, { systemId: sysId }))).status).toBe(409);
    expect((await err(addDocumentLink(s.org.editor, docId, {}))).status).toBe(422);
    expect((await listDocuments(s.org.viewer, s.project.id, { componentId: compId })).items.map((x) => x.id)).toEqual([docId]);
    const comp = await getComponent(s.org.viewer, compId);
    expect(comp.documents.map((x) => [x.title, x.via])).toEqual([["Projeto elétrico", "COMPONENT"]]);
    const link = d.links.find((l) => l.component)!;
    const after = await removeDocumentLink(s.org.editor, link.id);
    expect(after.links).toHaveLength(1);
    expect((await getComponent(s.org.viewer, compId)).documents[0].via).toBe("SYSTEM");
  });

  it("o banco recusa vínculo com componente de outro empreendimento", async () => {
    const client = await createClient(s.org.admin, clientPayload());
    const p2 = await createProject(s.org.admin, projectPayload(client.id));
    const typ = await db.catalogItem.findFirstOrThrow({ where: { organizationId: s.org.orgId, code: "ELE.QD" } });
    await selectProjectSystem(s.org.admin, p2.id, { systemId: sysId });
    const c2 = await createComponent(s.org.admin, p2.id, { typeId: typ.id, name: "Outro" });
    expect((await err(addDocumentLink(s.org.editor, docId, { componentId: c2.id }))).status).toBe(422);
    await expect(db.documentLink.create({ data: { organizationId: s.org.orgId, documentId: docId, componentId: c2.id } })).rejects.toThrow(/integrity/);
  });
});

describe("RF-031 anamnese", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Anamnese"); });

  it("registra uso, manutenção, reformas e relatos com informante e fonte", async () => {
    const resp = await createResponsible(s.org.admin, { name: "Carlos Síndico", email: "carlos@example.com" });
    const a = await createAnamnesis(s.org.editor, s.project.id, {
      category: "RESPONSIBLE_ACCOUNT", title: "Infiltração recorrente na garagem", description: "Relata manchas após chuvas fortes desde 2022.",
      periodText: "desde 2022", source: "INTERVIEW", responsibleId: resp.id, informantRole: "Síndico",
    });
    expect(a).toMatchObject({ category: "RESPONSIBLE_ACCOUNT", responsible: { name: "Carlos Síndico" }, recordedOn: todayISO() });
    await createAnamnesis(s.org.editor, s.project.id, { category: "MAINTENANCE", title: "Limpeza de reservatórios", description: "Semestral, por empresa terceirizada.", occurredOn: shift(-30), source: "DOCUMENT" });
    await createAnamnesis(s.org.editor, s.project.id, { category: "RENOVATION", title: "Troca do piso do hall", description: "Sem projeto.", occurredOn: shift(-400) });
    await createAnamnesis(s.org.editor, s.project.id, { category: "USE", title: "Salão de festas virou academia", description: "Mudança de uso em 2021." });
    expect((await listAnamnesis(s.org.viewer, s.project.id, {})).length).toBe(4);
    expect((await listAnamnesis(s.org.viewer, s.project.id, { category: "MAINTENANCE" })).map((x) => x.title)).toEqual(["Limpeza de reservatórios"]);
  });

  it("valida relato sem informante, data futura e permissões; edita e desativa", async () => {
    expect(fields(await err(createAnamnesis(s.org.editor, s.project.id, { category: "RESPONSIBLE_ACCOUNT", title: "x", description: "y" }))).informantName).toBeTruthy();
    expect((await err(createAnamnesis(s.org.editor, s.project.id, { category: "USE", title: "x", description: "y", occurredOn: shift(2) }))).status).toBe(422);
    expect((await err(createAnamnesis(s.org.viewer, s.project.id, { category: "USE", title: "x", description: "y" }))).status).toBe(403);
    const [e] = await listAnamnesis(s.org.viewer, s.project.id, { category: "USE" });
    const u = await updateAnamnesis(s.org.editor, e.id, { category: "USE", title: "Salão de festas virou academia", description: "Mudança de uso em 2021, sem reforço do piso.", informantName: "Zelador" });
    expect(u.description).toMatch(/reforço/);
    await setAnamnesisStatus(s.org.editor, e.id, "INACTIVE");
    expect((await listAnamnesis(s.org.viewer, s.project.id, {})).length).toBe(3);
  });
});

describe("RF-170/171 avaliação da manutenção e do uso", () => {
  let s: S; let docId: string; let entryId: string;
  beforeAll(async () => {
    s = await scenario("Avaliacao");
    docId = (await createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("REG_MANUT").id, title: "Ordens de serviço 2025" }, pdf())).id;
    entryId = (await createAnamnesis(s.org.editor, s.project.id, { category: "MAINTENANCE", title: "Sem plano de manutenção", description: "Síndico informa que não há plano formal.", informantName: "Síndico" })).id;
  });

  it("salva rascunho com fundamentação, informações indisponíveis, limitações e recomendações", async () => {
    const e = await createEvaluation(s.org.editor, s.project.id, {
      kind: "MAINTENANCE", title: "Avaliação da manutenção — 2026", campaignRef: "Inspeção predial 2026", evaluatedOn: todayISO(),
      basis: "Registros parciais de 2025; inexistência de plano formal.", unavailableInfo: "Registros anteriores a 2024", limitations: "Sem acesso à casa de máquinas",
      recommendations: [{ text: "Elaborar plano de manutenção conforme norma", priority: "HIGH" }, { text: "Organizar arquivo de ordens de serviço" }],
      documentIds: [docId], anamnesisIds: [entryId],
    });
    expect(e).toMatchObject({ evaluationStatus: "DRAFT", unavailableInfo: "Registros anteriores a 2024", documents: [{ id: docId }], anamnesis: [{ id: entryId }] });
    expect(e.recommendations.map((r) => r.priority)).toEqual(["HIGH", "MEDIUM"]);
  });

  it("finalizar exige conceito, fundamentação e conclusão; depois fica imutável", async () => {
    const [e] = await listEvaluations(s.org.viewer, s.project.id, { kind: "MAINTENANCE" });
    const miss = fields(await err(finalizeEvaluation(s.org.editor, e.id)));
    expect(Object.keys(miss).sort()).toEqual(["conclusion", "rating"]);
    const base = { kind: "MAINTENANCE", title: e.title, evaluatedOn: e.evaluatedOn, basis: e.basis, unavailableInfo: e.unavailableInfo, limitations: e.limitations,
      recommendations: e.recommendations, documentIds: [docId], anamnesisIds: [entryId] };
    await updateEvaluation(s.org.editor, e.id, { ...base, rating: "PARTIALLY_ADEQUATE", conclusion: "Manutenção parcialmente adequada." });
    const f = await finalizeEvaluation(s.org.editor, e.id);
    expect(f).toMatchObject({ evaluationStatus: "FINAL", rating: "PARTIALLY_ADEQUATE" });
    expect((await err(updateEvaluation(s.org.editor, e.id, { ...base, rating: "ADEQUATE", conclusion: "x" }))).status).toBe(409);
    await expect(db.technicalEvaluation.update({ where: { id: e.id }, data: { conclusion: "alterada" } })).rejects.toThrow(/integrity/);
    await expect(db.evaluationRecommendation.deleteMany({ where: { evaluationId: e.id } })).rejects.toThrow(/integrity/);
    expect((await setEvaluationStatus(s.org.editor, e.id, "INACTIVE")).status).toBe("INACTIVE");
  });

  it("avaliação do uso registra ocupação e limitações; ocupação não cabe na de manutenção", async () => {
    const u = await createEvaluation(s.org.editor, s.project.id, {
      kind: "USE", title: "Avaliação do uso", evaluatedOn: todayISO(), rating: "INADEQUATE",
      basis: "Comparação entre o projeto, o manual e a ocupação observada.", occupation: "Salão de festas usado como academia",
      limitations: "Unidades privativas não vistoriadas", conclusion: "Uso em desacordo com o projeto no salão.",
    });
    expect((await finalizeEvaluation(s.org.editor, u.id)).evaluationStatus).toBe("FINAL");
    expect((await getEvaluation(s.org.viewer, u.id)).occupation).toMatch(/academia/);
    expect(fields(await err(createEvaluation(s.org.editor, s.project.id, { kind: "MAINTENANCE", title: "x", evaluatedOn: todayISO(), occupation: "y" }))).occupation).toBeTruthy();
    expect((await err(createEvaluation(s.org.viewer, s.project.id, { kind: "USE", title: "x", evaluatedOn: todayISO() }))).status).toBe(403);
  });

  it("não aceita documentos de outro empreendimento", async () => {
    const other = await scenario("AvaliacaoOutra");
    const d2 = await createDocument(other.org.editor, other.project.id, { documentTypeId: other.t("LAUDO").id, title: "x" }, pdf());
    expect((await err(createEvaluation(s.org.editor, s.project.id, { kind: "USE", title: "x", evaluatedOn: todayISO(), documentIds: [d2.id] }))).status).toBe(422);
  });

  it("isola por organização", async () => {
    const other = await makeOrg("AvaliacaoIso");
    expect((await err(listEvaluations(other.admin, s.project.id, {}))).status).toBe(404);
    expect((await err(listDocuments(other.admin, s.project.id, {}))).status).toBe(404);
    expect((await err(listAnamnesis(other.admin, s.project.id, {}))).status).toBe(404);
  });
});

describe("Tipos inativos", () => {
  it("tipo inativo não entra em novos cadastros, mas documentos antigos continuam", async () => {
    const s = await scenario("TipoInativo");
    const d = await createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("HABITESE").id, title: "Habite-se" }, pdf());
    await setDocumentTypeStatus(s.org.admin, s.t("HABITESE").id, "INACTIVE");
    expect((await err(createDocument(s.org.editor, s.project.id, { documentTypeId: s.t("HABITESE").id, title: "x" }, pdf()))).status).toBe(409);
    expect((await getDocument(s.org.viewer, d.id)).documentType.status).toBe("INACTIVE");
    const before = (await listRequirements(s.org.admin, s.project.id)).items.length;
    await applyDefaultChecklist(s.org.admin, s.project.id);
    const titles = (await listRequirements(s.org.admin, s.project.id)).items.map((x) => x.title);
    expect(titles).not.toContain("Habite-se");
    expect(titles.length).toBeGreaterThan(before);
  });
});
