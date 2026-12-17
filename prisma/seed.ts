/**
 * Seed. Sem argumentos: cria a organização e o administrador definidos no .env.
 * Com --demo: cria também dados fictícios de demonstração (Condomínio Residencial Atenas).
 */
import "dotenv/config";
import { db } from "../src/server/db";
import { hashPassword } from "../src/server/auth/password";
import type { Ctx } from "../src/server/context";
import { createClient } from "../src/server/services/clients";
import { createProject } from "../src/server/services/projects";
import { createBuilding } from "../src/server/services/buildings";
import { createLocation } from "../src/server/services/locations";
import { createAssignment } from "../src/server/services/responsibles";
import { createHistory } from "../src/server/services/history";
import { addAnalysis, applyDefaultChecklist, createDocument, listDocumentTypes, listRequirements, setRequirementStatus } from "../src/server/services/documents";
import { createAnamnesis } from "../src/server/services/anamnesis";
import { createEvaluation } from "../src/server/services/evaluations";
import { todayISO } from "../src/lib/dates";
import { createInstrument } from "../src/server/services/campaigns";

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

async function main() {
  const orgName = process.env.SEED_ORG_NAME || "Minha Organização";
  const email = (process.env.SEED_ADMIN_EMAIL || "admin@example.com").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "";
  if (!password && !process.argv.includes("--demo") && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) > 0) {
    console.log("Já existe um administrador e SEED_ADMIN_PASSWORD está vazia: nada a criar.");
    return;
  }
  if (password.length < 12) throw new Error("Defina SEED_ADMIN_PASSWORD com pelo menos 12 caracteres.");

  const org = await db.organization.upsert({
    where: { slug: slug(orgName) },
    update: {},
    create: { name: orgName, slug: slug(orgName) },
  });
  let admin = await db.user.findUnique({ where: { email } });
  if (!admin) {
    admin = await db.user.create({
      data: { organizationId: org.id, name: process.env.SEED_ADMIN_NAME || "Administrador", email, passwordHash: await hashPassword(password), role: "ADMIN" },
    });
    console.log(`Administrador criado: ${email}`);
  } else console.log(`Administrador já existe: ${email}`);

  if (!process.argv.includes("--demo")) return;

  const ctx: Ctx = { organizationId: org.id, userId: admin.id, role: "ADMIN" };
  const existing = await db.project.findFirst({ where: { organizationId: org.id, code: "ATENAS" } });
  if (existing) {
    console.log("Dados de demonstração já existem.");
    await demoMod03(ctx, existing.id);
    await demoMod04(ctx);
    await demoMod05(ctx, password);
    await demoMod14(ctx, password);
    return;
  }
  const client = await createClient(ctx, { personType: "LEGAL_ENTITY", name: "Construtora Atenas Ltda", tradeName: "Atenas", document: "11222333000181", email: "contato@atenas.example", city: "São Paulo", state: "SP" });
  const project = await createProject(ctx, {
    clientId: client.id, code: "ATENAS", name: "Condomínio Residencial Atenas", projectType: "RESIDENTIAL_VERTICAL",
    addressLine: "Rua das Palmeiras", addressNumber: "250", district: "Jardim Europa", city: "São Paulo", state: "SP", zipCode: "01450-000",
    characteristics: { constructionYear: 2008, landAreaM2: 8200, builtAreaM2: 14500, useType: "RESIDENTIAL", constructionTypology: "Concreto armado com vedação em alvenaria" },
  });
  const b1 = await createBuilding(ctx, project.id, { code: "B01", name: "Bloco 01", buildingType: "BLOCK" });
  const b2 = await createBuilding(ctx, project.id, { code: "B02", name: "Bloco 02", buildingType: "BLOCK" });
  const aux = await createBuilding(ctx, project.id, { code: "PORT", name: "Portaria principal", buildingType: "AUXILIARY" });

  const floor = (buildingId: string, code: string, name: string, floorKind: string, floorOrder: number) =>
    createLocation(ctx, project.id, { buildingId, code, name, locationType: "FLOOR", floorKind, floorOrder });
  const sub = await floor(b1.id, "SS1", "Subsolo", "BASEMENT", -1);
  const ter = await floor(b1.id, "T", "Térreo", "GROUND", 0);
  const p1 = await floor(b1.id, "P1", "1º pavimento", "STANDARD", 1);
  const cob = await floor(b1.id, "COB", "Cobertura", "ROOF", 99);
  await createLocation(ctx, project.id, { parentLocationId: sub.id, code: "GAR", name: "Garagem", locationType: "ROOM", areaClass: "COMMON" });
  await createLocation(ctx, project.id, { parentLocationId: sub.id, code: "BOMBAS", name: "Sala de bombas", locationType: "TECHNICAL_AREA", areaClass: "COMMON" });
  await createLocation(ctx, project.id, { parentLocationId: ter.id, code: "HALL", name: "Hall de entrada", locationType: "ROOM", areaClass: "COMMON" });
  await createLocation(ctx, project.id, { parentLocationId: p1.id, code: "AP101", name: "Apartamento 101", locationType: "UNIT", unit: { unitType: "RESIDENTIAL", privateAreaM2: 78.5 } });
  await createLocation(ctx, project.id, { parentLocationId: p1.id, code: "AP102", name: "Apartamento 102", locationType: "UNIT", unit: { unitType: "RESIDENTIAL", privateAreaM2: 64 } });
  await createLocation(ctx, project.id, { parentLocationId: cob.id, code: "BARR", name: "Barrilete", locationType: "TECHNICAL_AREA", areaClass: "COMMON" });
  await createLocation(ctx, project.id, { parentLocationId: cob.id, code: "CASAMAQ", name: "Casa de máquinas", locationType: "TECHNICAL_AREA", areaClass: "COMMON" });
  await floor(b2.id, "T", "Térreo", "GROUND", 0);
  await floor(b2.id, "P1", "1º pavimento", "STANDARD", 1);
  await floor(b2.id, "P2", "2º pavimento", "STANDARD", 2);
  for (const [code, name] of [["PISCINA", "Piscina"], ["JARDINS", "Jardins"], ["ESTAC", "Estacionamento"], ["PLAY", "Playground"]])
    await createLocation(ctx, project.id, { code, name, locationType: "EXTERNAL_AREA", areaClass: "COMMON" });
  await createLocation(ctx, project.id, { buildingId: aux.id, code: "GAS", name: "Casa de gás", locationType: "TECHNICAL_AREA", areaClass: "COMMON" });

  await createAssignment(ctx, project.id, { responsible: { name: "Maria Souza", email: "maria@example.com", phone: "11 91234-5678" }, role: "SYNDIC", startDate: "2024-01-01" });
  await createAssignment(ctx, project.id, { responsible: { name: "Boa Vista Administradora", companyName: "Boa Vista Adm. Ltda" }, role: "ADMINISTRATOR", startDate: "2022-03-15" });
  await createHistory(ctx, project.id, { category: "CONSTRUCTION", title: "Habite-se emitido", occurredOn: "2008-11-20", description: "Conclusão da obra e entrega das unidades." });
  await createHistory(ctx, project.id, { category: "RENOVATION", title: "Pintura das fachadas", occurredOn: "2019-05-10" });
  await demoMod03(ctx, project.id);
  await demoMod04(ctx);
  await demoMod05(ctx, password);
  await demoMod14(ctx, password);
  console.log("Dados de demonstração criados (organização:", org.name + ").");
}

/** PDF mínimo e válido, com uma linha de texto, para os documentos de demonstração. */
function demoPdf(text: string) {
  const content = `BT /F1 14 Tf 72 760 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n"; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** MOD-03: checklist, alguns documentos, anamnese e uma avaliação em rascunho. Só roda uma vez por empreendimento. */
async function demoMod03(ctx: Ctx, projectId: string) {
  if ((await db.anamnesisEntry.count({ where: { projectId } })) || (await db.document.count({ where: { projectId } }))) return;
  await applyDefaultChecklist(ctx, projectId);
  const types = await listDocumentTypes(ctx, { status: "ACTIVE" });
  const typeId = (code: string) => types.find((t) => t.code === code)!.id;
  const reqs = (await listRequirements(ctx, projectId)).items;
  const req = (code: string) => reqs.find((r) => r.documentType.id === typeId(code));
  const t0 = todayISO();
  const plus = (days: number) => new Date(Date.parse(t0 + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);

  const manual = await createDocument(ctx, projectId, { documentTypeId: typeId("MANUAL_USO"), requirementId: req("MANUAL_USO")?.id ?? null, title: "Manual de uso, operação e manutenção", issuer: "Construtora Atenas Ltda", issueDate: "2008-11-01" },
    { name: "manual-uso-operacao.pdf", type: "application/pdf", data: demoPdf("Manual de uso, operacao e manutencao - demonstracao") });
  await addAnalysis(ctx, manual.id, { result: "CONFORMING_WITH_RESERVATIONS", analyzedOn: t0, analystName: "Eng. responsável", summary: "Manual apresentado e coerente com os sistemas existentes.", reservations: "Não contempla o sistema de automação do portão instalado em 2021." });
  const avcb = req("CERT_BOMBEIROS");
  await createDocument(ctx, projectId, { documentTypeId: typeId("CERT_BOMBEIROS"), requirementId: avcb?.id ?? null, title: "AVCB — Auto de Vistoria do Corpo de Bombeiros", documentNumber: "AVCB 000000-0", issueDate: plus(-1080), expiryDate: plus(20) },
    { name: "avcb.pdf", type: "application/pdf", data: demoPdf("AVCB - documento de demonstracao") });
  const spda = req("LAUDO_SPDA");
  if (spda) await setRequirementStatus(ctx, spda.id, { requestStatus: "REQUESTED", date: t0, requestedFrom: "Boa Vista Administradora", dueDate: plus(15) });
  const ele = req("PROJ_ELE");
  if (ele) await setRequirementStatus(ctx, ele.id, { requestStatus: "UNAVAILABLE", reason: "A administradora informou que o projeto elétrico original não foi entregue pela construtora." });

  await createAnamnesis(ctx, projectId, { category: "MAINTENANCE", source: "INTERVIEW", title: "Limpeza dos reservatórios", description: "A síndica informou que a limpeza dos reservatórios é feita a cada seis meses por empresa contratada, com comprovantes guardados na administração.", periodText: "desde 2022", informantName: "Maria Souza", informantRole: "Síndica" });
  await createAnamnesis(ctx, projectId, { category: "USE", source: "SITE_VISIT", title: "Salão de festas usado como academia", description: "O antigo salão de festas do Bloco 01 passou a ser usado como academia, com equipamentos sobre o piso original.", periodText: "desde 2023" });
  await createAnamnesis(ctx, projectId, { category: "RENOVATION", source: "INTERVIEW", title: "Troca de revestimento em apartamentos", description: "Moradores relatam reformas internas com troca de piso em vários apartamentos, sem registro de ART/RRT na administração.", informantName: "Zelador", informantRole: "Zelador" });
  await createEvaluation(ctx, projectId, { kind: "MAINTENANCE", title: "Avaliação da manutenção — demonstração", evaluatedOn: t0, campaignRef: "Inspeção predial (demonstração)",
    basis: "Analisados o manual de uso e os relatos da síndica sobre a rotina de manutenção.", unavailableInfo: "Projeto elétrico original e plano de manutenção formal.", limitations: "Unidades privativas não vistoriadas.",
    recommendations: [{ text: "Elaborar plano de manutenção conforme a ABNT NBR 5674.", priority: "HIGH" }, { text: "Renovar o AVCB antes do vencimento.", priority: "HIGH" }] });
  console.log("Dados de demonstração do MOD-03 criados.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

/** MOD-04: instrumentos de exemplo (a campanha é criada pela tela, para gerar o roteiro com o catálogo atual). */
async function demoMod04(ctx: Ctx) {
  if (await db.instrument.count({ where: { organizationId: ctx.organizationId } })) return;
  await createInstrument(ctx, { code: "TERM-01", name: "Termômetro infravermelho (demonstração)", manufacturer: "Exemplo", serialNumber: "DEMO-001", calibratedOn: "2026-03-01", calibrationDueOn: "2027-03-01" });
  await createInstrument(ctx, { code: "UMID-01", name: "Medidor de umidade de contato (demonstração)", serialNumber: "DEMO-002" });
  console.log("Instrumentos de demonstração do MOD-04 criados.");
}

/** MOD-14: um inspetor e um cliente de demonstração, com acesso só ao empreendimento ATENAS. */
async function demoMod14(ctx: Ctx, password: string) {
  await db.user.updateMany({ where: { organizationId: ctx.organizationId, email: "revisor.demo@example.com", profile: "ENGINEER" }, data: { profile: "REVIEWER" } });
  const atenas = await db.project.findFirst({ where: { organizationId: ctx.organizationId, code: "ATENAS" } });
  if (!atenas) return;
  for (const [email, name, profile, role] of [["inspetor.demo@example.com", "Inspetor (demonstração)", "INSPECTOR", "EDITOR"], ["cliente.demo@example.com", "Síndica Maria Souza (cliente, demonstração)", "CLIENT", "VIEWER"]] as const) {
    if (await db.user.findUnique({ where: { email } })) continue;
    const u = await db.user.create({ data: { organizationId: ctx.organizationId, name, email, passwordHash: await hashPassword(password), role, profile, allProjects: false } });
    await db.projectMembership.create({ data: { organizationId: ctx.organizationId, projectId: atenas.id, userId: u.id, createdById: ctx.userId } });
    console.log(`Usuário de demonstração criado: ${email} (${profile}, só ATENAS; mesma senha do administrador).`);
  }
}

/** MOD-05: um revisor técnico de demonstração (a aprovação exige alguém diferente de quem enviou o diagnóstico). */
async function demoMod05(ctx: Ctx, password: string) {
  const email = "revisor.demo@example.com";
  if (await db.user.findUnique({ where: { email } })) return;
  await db.user.create({ data: { organizationId: ctx.organizationId, name: "Revisora técnica (demonstração)", email, passwordHash: await hashPassword(password), role: "EDITOR", profile: "REVIEWER", technicalReviewer: true, professionalRegistry: "CREA-DEMO 000000" } });
  console.log(`Revisor técnico de demonstração criado: ${email} (mesma senha do administrador). Desative-o fora de demonstrações.`);
}
