import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { NextRequest } from "next/server";
import { Client } from "pg";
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
import { adminCreateUser, setEvidence } from "@/server/services/occurrences";
import { createAssessment, listPriorityCriteria, validateAssessment } from "@/server/services/priorities";
import { createResponsible } from "@/server/services/responsibles";
import { createPlan } from "@/server/services/actions";
import { decidePublication, requestPublication } from "@/server/services/users";
import { addDocumentVersion, createDocument, listDocumentTypes } from "@/server/services/documents";
import { exportData, exportPhotos, exportSpreadsheet, generateReport, generatedReportFile, listGeneratedReports, portalSpreadsheet, versionHistory } from "@/server/services/exports";
import { importFile, importTemplate, parseCsv } from "@/server/services/imports";
import { createToken, listTokens, revokeToken, userIdFromToken } from "@/server/services/api-tokens";
import { createBackup, restoreBackup, verifyBackup } from "@/server/backup";
import { applyMigrations } from "../scripts/db-apply";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000008000000060802000000716748ac0000001649444154785e633c9162c4800d3061156560a08b0400cf08016ae900b6f70000000049454e44ae426082", "hex");

async function sessionCtx(userId: string): Promise<Ctx> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const a = await accessFor(u);
  return { organizationId: u.organizationId, userId: u.id, role: u.role, profile: u.profile, permissions: a.permissions, projectScope: a.projectScope };
}
async function workbook(data: Buffer) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(data as unknown as ArrayBuffer); return wb; }
const csv = (rows: string[][]) => ({ name: "dados.csv", data: Buffer.from("﻿" + rows.map((r) => r.join(";")).join("\r\n"), "utf8") });

async function scenario() {
  const org = await makeOrg("Export");
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const other = await createProject(org.admin, { ...projectPayload(client.id), code: "OUTRO", name: "Outro" });
  const b = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const f = await createLocation(org.admin, project.id, floorPayload(b.id, "T", { name: "Térreo", floorOrder: 0 }));
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
  const hid = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "HID", name: "Hidráulica" });
  await createCatalogItem(org.admin, { kind: "TYPE", parentId: hid.id, code: "BOMBA", name: "Bomba" });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  const comp = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro geral", locationId: f.id, tag: "QD-00" });
  const c = await createCampaign(org.admin, project.id, { title: "Inspeção 2026", scopeDescription: "x", plannedStart: "2026-12-01", plannedEnd: "2026-12-10", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [ele.id] });
  await generateRoute(org.admin, c.id);
  const pkg = await campaignPackage(org.editor, c.id);
  const rec = pkg.records.find((r) => r.componentId === comp.id)!.id;
  const o1 = uid(); const o2 = uid(); const ph1 = uid(); const ph2 = uid();
  await syncOps(org.editor, c.id, { ops: [
    { opId: uid(), kind: "occurrence.set", at: now(), id: o1, recordId: rec, base: null, changes: { title: "Corrosão na porta do quadro", description: "Dobradiças corroídas." } },
    { opId: uid(), kind: "occurrence.set", at: now(), id: o2, recordId: rec, base: null, changes: { title: "Fiação exposta" } },
  ] });
  for (const id of [ph1, ph2]) await syncFile(org.editor, c.id, { opId: uid(), kind: "photo.add", at: now(), id, recordId: rec, fileName: `${id}.png`, mimeType: "image/png", caption: id === ph1 ? "Porta" : "Interna" }, { data: png });
  for (const id of [ph1, ph2]) await setEvidence(org.editor, o1, { kind: "photo", itemId: id, linked: true });
  const rv = await adminCreateUser(org.admin, { name: "Revisora", email: `r-${uid()}@t.test`, password: "senha-de-teste-123", profile: "REVIEWER", professionalRegistry: "CREA 1" });
  const reviewer = await sessionCtx(rv.id);
  const crit = await listPriorityCriteria(org.viewer);
  const a = await createAssessment(org.editor, o1, { priority: "P1", criterionId: crit[0].id, justification: "Partes energizadas.", treatmentDeadline: "2027-01-10", immediateRisk: true, immediateMeasures: "Isolar." });
  await validateAssessment(reviewer, a.id);
  const resp = await createResponsible(org.admin, { name: "Elétrica Silva" });
  await createPlan(org.editor, project.id, { title: "Plano", occurrenceIds: [o1, o2], defaultResponsibleId: resp.id, defaultDueDate: "2027-02-01" });
  const ins = await adminCreateUser(org.admin, { name: "Inspetor", email: `i-${uid()}@t.test`, password: "senha-de-teste-123", profile: "INSPECTOR", projectIds: [project.id] });
  const inspector = await sessionCtx(ins.id);
  const cu = await adminCreateUser(org.admin, { name: "Síndica", email: `c-${uid()}@t.test`, password: "senha-de-teste-123", profile: "CLIENT", projectIds: [project.id] });
  const clientCtx = await sessionCtx(cu.id);
  return { org, project, other, f, qd, c, o1, o2, ph1, ph2, comp, reviewer, inspector, clientCtx };
}
type S = Awaited<ReturnType<typeof scenario>>;
let s: S;
beforeAll(async () => { s = await scenario(); });

describe("MOD-15 — exportações (RF-160, RF-163, RF-164)", () => {
  it("RF-160: planilha Excel com ocorrências, ações, componentes e indicadores; só o que o perfil pode ver", async () => {
    const f = await exportSpreadsheet(s.org.admin, s.project.id, {});
    expect(f.name).toMatch(/\.xlsx$/);
    const wb = await workbook(f.data);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Sobre", "Ocorrências", "Ações", "Componentes", "Indicadores"]);
    const occ = wb.getWorksheet("Ocorrências")!;
    expect(occ.rowCount).toBe(3);
    const row = occ.getRow(2).values as unknown[];
    expect(row).toContain("Corrosão na porta do quadro");
    expect(row).toContain("Prioridade 1");
    expect(row).toContain("Elétrica");
    expect(wb.getWorksheet("Componentes")!.getRow(2).values).toContain("QD-00");
    const ind = wb.getWorksheet("Indicadores")!;
    const kpi4 = ind.getRows(2, ind.rowCount - 1)!.find((r) => String(r.getCell(1).value).startsWith("KPI-004"))!;
    expect(kpi4.getCell(3).value).toBe(2);
    // Perfil sem acesso à análise: a planilha de ocorrências não entra.
    const noAnalysis = { ...s.inspector, permissions: { ...s.inspector.permissions!, ANALISE: [] } } as Ctx;
    const wb2 = await workbook((await exportSpreadsheet(noAnalysis, s.project.id, {})).data);
    expect(wb2.worksheets.map((w) => w.name)).not.toContain("Ocorrências");
    // Empreendimento fora do escopo do usuário: não existe para ele.
    expect((await err(exportSpreadsheet(s.inspector, s.other.id, {}))).status).toBe(404);
    // Cliente: a rota interna é bloqueada; no portal, só o que foi publicado.
    const req = (p: string) => new NextRequest(new URL(`http://x/api/projects/${s.project.id}/${p}`));
    expect((await err(authorizeRoute(req("exports/spreadsheet"), s.clientCtx))).status).toBe(403);
    expect((await err(authorizeRoute(req("exports/data"), s.clientCtx))).status).toBe(403);
    expect((await workbook((await portalSpreadsheet(s.clientCtx, s.project.id)).data)).getWorksheet("Ocorrências")!.rowCount).toBe(1);
    const p = await requestPublication(s.org.editor, { entityType: "OCCURRENCE", entityId: s.o1 });
    await decidePublication(s.reviewer, p.id, "approve", {});
    const pw = await workbook((await portalSpreadsheet(s.clientCtx, s.project.id)).data);
    expect(pw.getWorksheet("Ocorrências")!.rowCount).toBe(2);
    expect(pw.getWorksheet("Ocorrências")!.getRow(2).values).toContain("Corrosão na porta do quadro");
  });

  it("RF-163: fotos em pastas por ocorrência, com índice e SHA-256", async () => {
    const f = await exportPhotos(s.org.admin, s.project.id, {});
    expect(f.count).toBe(2);
    const zip = await JSZip.loadAsync(f.data);
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort();
    const occ = await db.fieldOccurrence.findUniqueOrThrow({ where: { id: s.o1 } });
    expect(names).toEqual([`${occ.publicCode} - Corrosão na porta do quadro/01 - Porta.png`, `${occ.publicCode} - Corrosão na porta do quadro/02 - Interna.png`, "indice.csv"]);
    expect(Buffer.compare(await zip.file(names[0])!.async("nodebuffer"), png)).toBe(0);
    const idx = await zip.file("indice.csv")!.async("string");
    expect(idx).toContain(crypto.createHash("sha256").update(png).digest("hex"));
    const noAnalysis = { ...s.inspector, permissions: { ...s.inspector.permissions!, ANALISE: [] } } as Ctx;
    expect((await err(exportPhotos(noAnalysis, s.project.id, {}))).status).toBe(403);
  });

  it("RF-164: dados estruturados em JSON, por seção autorizada", async () => {
    const d = await exportData(s.org.admin, s.project.id);
    expect(d.format).toBe("siigp.project-export/1");
    expect(d.sections).toEqual(["buildings", "locations", "components", "campaigns", "occurrences", "actions", "documents", "reports"]);
    expect((d.occurrences as { title: string; priority: string }[]).find((o) => o.title.startsWith("Corrosão"))!.priority).toBe("Prioridade 1");
    expect(JSON.parse(JSON.stringify(d)).components[0].publicCode).toBe(s.comp.publicCode);
    const ins = await exportData(s.inspector, s.project.id);
    expect(ins.sections).not.toContain("reports"); // inspetor não consulta laudos
  });
});

describe("MOD-15 — relatórios emitidos e versões (RF-161, RF-162, RF-168)", () => {
  it("emite versões sequenciais em PDF e DOCX, preservadas e conferidas pelo hash", async () => {
    const r1 = await generateReport(s.org.editor, s.project.id, { kind: "TECHNICAL", campaignId: s.c.id });
    const r2 = await generateReport(s.org.editor, s.project.id, { kind: "TECHNICAL", note: "Inclusão da fiação exposta" });
    const m1 = await generateReport(s.org.editor, s.project.id, { kind: "MANAGERIAL" });
    expect([r1.version, r2.version, m1.version]).toEqual([1, 2, 1]);
    const pdf = await generatedReportFile(s.org.viewer, r2.id, "pdf");
    expect(pdf.data.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.name).toMatch(/relatorio-tecnico-.*-v2\.pdf$/);
    const docx = await generatedReportFile(s.org.viewer, m1.id, "docx");
    expect(docx.data[0]).toBe(0x50);
    const xml = await (await JSZip.loadAsync(docx.data)).file("word/document.xml")!.async("string");
    expect(xml).toContain("RELATÓRIO GERENCIAL");
    expect(xml).toContain("Versão 1");
    const tdoc = await (await JSZip.loadAsync((await generatedReportFile(s.org.viewer, r2.id, "docx")).data)).file("word/document.xml")!.async("string");
    expect(tdoc).toContain("Corrosão na porta do quadro");
    expect(tdoc).toContain("Inclusão da fiação exposta");
    // Preservação no banco.
    expect((await err(db.generatedReport.update({ where: { id: r1.id }, data: { title: "x" } }))).status).toBe(409);
    expect((await err(db.generatedReport.delete({ where: { id: r1.id } }))).status).toBe(409);
    // Arquivo alterado no armazenamento não é entregue.
    const row = await db.generatedReport.findUniqueOrThrow({ where: { id: r1.id } });
    await fs.appendFile(path.join(process.env.STORAGE_DIR!, row.pdfKey), "x");
    expect((await err(generatedReportFile(s.org.viewer, r1.id, "pdf"))).code).toBe("INTEGRITY");
    // Permissões: inspetor não emite nem consulta relatórios.
    expect((await err(generateReport(s.inspector, s.project.id, { kind: "TECHNICAL" }))).status).toBe(403);
    expect((await err(generateReport(s.org.viewer, s.project.id, { kind: "TECHNICAL" }))).status).toBe(403);
    expect((await listGeneratedReports(s.org.admin, s.project.id)).map((r) => `${r.kind}${r.version}`)).toEqual(["TECHNICAL2", "TECHNICAL1", "MANAGERIAL1"]);
  });

  it("histórico de versões de documentos, laudos e relatórios emitidos", async () => {
    const t = (await listDocumentTypes(s.org.admin))[0].id;
    const d = await createDocument(s.org.editor, s.project.id, { documentTypeId: t, title: "Projeto elétrico" }, { name: "r0.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4\n%r0\n") });
    await addDocumentVersion(s.org.editor, d.id, { name: "r1.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4\n%r1\n") }, "Revisão R1");
    const h = await versionHistory(s.org.admin, s.project.id);
    const doc = (h.documents as { title: string; versions: { versionNumber: number; changeNote: string | null }[] }[]).find((x) => x.title === "Projeto elétrico")!;
    expect(doc.versions.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect(doc.versions[0].changeNote).toBe("Revisão R1");
    expect((h.generated as unknown[]).length).toBe(3);
    const ins = await versionHistory(s.inspector, s.project.id);
    expect(ins.generated).toBeNull();
  });
});

describe("MOD-15 — importação (RF-167)", () => {
  it("confere sem gravar; grava só as linhas válidas; aponta cada erro", async () => {
    const before = await db.component.count({ where: { projectId: s.project.id } });
    const file = csv([
      ["tipo", "nome", "local", "plaqueta", "data_instalacao", "fabricante"],
      ["QD", "Quadro do térreo", "T", "QD-01", "15/03/2019", "ACME"],
      ["Quadro", "Quadro da garagem", "", "QD-02", "2020-01-31", ""],
      ["XYZ", "Tipo inexistente", "", "", "", ""],
      ["QD", "Data ruim", "", "", "31/02/2020", ""],
      ["QD", "Plaqueta repetida", "", "QD-01", "", ""],
      ["QD", "Plaqueta já usada", "", "QD-00", "", ""],
      ["QD", "", "ZZ", "", "", ""],
      ["BOMBA", "Sistema não selecionado", "", "", "", ""],
    ]);
    const chk = await importFile(s.org.editor, s.project.id, "components", "check", file);
    expect(chk.total).toBe(8);
    expect(chk.lines.filter((l) => l.status === "invalid").map((l) => l.line)).toEqual([4, 5, 6, 7, 8]);
    expect(chk.lines.find((l) => l.line === 4)!.errors[0]).toContain('"XYZ" não existe');
    expect(chk.lines.find((l) => l.line === 5)!.errors[0]).toContain("data inválida");
    expect(chk.lines.find((l) => l.line === 6)!.errors[0]).toContain("repetida no arquivo");
    expect(chk.lines.find((l) => l.line === 7)!.errors[0]).toContain("já existe");
    expect(chk.lines.find((l) => l.line === 8)!.errors.join(" ")).toMatch(/local.*ZZ/);
    expect(await db.component.count({ where: { projectId: s.project.id } })).toBe(before); // check não grava

    const app = await importFile(s.org.editor, s.project.id, "components", "apply", file);
    expect([app.created, app.invalid, app.failed]).toEqual([2, 5, 1]);
    const failed = app.lines.find((l) => l.status === "failed")!;
    expect(failed.line).toBe(9);
    expect(failed.errors.join(" ")).toContain("Sistema não selecionado");
    expect(await db.component.count({ where: { projectId: s.project.id } })).toBe(before + 2);
    const created = await db.component.findFirstOrThrow({ where: { projectId: s.project.id, tag: "QD-01" } });
    expect([created.name, created.manufacturer, created.locationId, created.installedOn?.toISOString().slice(0, 10)]).toEqual(["Quadro do térreo", "ACME", s.f.id, "2019-03-15"]);
    expect(app.lines.find((l) => l.line === 2)!.code).toBe(created.publicCode);
    // Arquivo com coluna obrigatória faltando: nada é processado.
    const bad = await importFile(s.org.editor, s.project.id, "components", "apply", csv([["nome", "cor"], ["A", "azul"]]));
    expect(bad.fileErrors.join(" ")).toMatch(/desconhecidas: cor.*obrigatórias ausentes: tipo/);
    expect(await db.component.count({ where: { projectId: s.project.id } })).toBe(before + 2);
    // Só quem edita importa.
    expect((await err(importFile(s.org.viewer, s.project.id, "components", "check", file))).status).toBe(403);
  });

  it("histórico de intervenções por XLSX, com componentes pelo código", async () => {
    const b2 = await createBuilding(s.org.admin, s.project.id, buildingPayload("B2"));
    await createLocation(s.org.admin, s.project.id, floorPayload(b2.id, "T", { name: "Térreo B2", floorOrder: 0 }));
    const tpl = await importTemplate("interventions", "xlsx");
    const wb = await workbook(tpl.data);
    const ws = wb.worksheets[0];
    ws.spliceRows(2, 1);
    ws.addRow(["Reforma", "Troca do quadro", "Concluída", new Date("2018-02-01T00:00:00Z"), "20/03/2018", "B1/T", s.comp.publicCode, "Substituição completa", ""]);
    ws.addRow(["Pintura", "Tipo inválido", "Concluída", "", "", "", "", "", ""]);
    ws.addRow(["Manutenção", "Datas invertidas", "Planejada", "2020-05-10", "2020-05-01", "", "CMP-999999", "", ""]);
    ws.addRow(["Reforma", "Local ambíguo", "", "", "", "T", "", "", ""]);
    const file = { name: "historico.xlsx", data: Buffer.from(await wb.xlsx.writeBuffer()) };
    const r = await importFile(s.org.editor, s.project.id, "interventions", "apply", file);
    expect([r.total, r.created, r.invalid]).toEqual([4, 1, 3]);
    expect(r.lines[2].errors.join(" ")).toMatch(/CMP-999999.*término/);
    expect(r.lines[3].errors.join(" ")).toContain("mais de um bloco; use BLOCO/CÓDIGO");
    const i = await db.intervention.findFirstOrThrow({ where: { projectId: s.project.id, name: "Troca do quadro" }, include: { components: true } });
    expect([i.progress, i.startDate?.toISOString().slice(0, 10), i.endDate?.toISOString().slice(0, 10), i.locationId, i.components.map((c) => c.componentId)]).toEqual(["DONE", "2018-02-01", "2018-03-20", s.f.id, [s.comp.id]]);
    expect(parseCsv('a,b\n"x, y",z\n')).toEqual([["a", "b"], ["x, y", "z"]]);
  });
});

describe("MOD-15 — API de integração (RF-165)", () => {
  it("chave mostrada uma vez, guardada só como hash, revogável e com validade", async () => {
    const t = await createToken(s.inspector, { name: "Integração BI", expiresInDays: 30 });
    expect(t.token).toMatch(/^siigp_[0-9a-f]{8}\./);
    const row = await db.apiToken.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.tokenHash).toBe(crypto.createHash("sha256").update(t.token).digest("hex"));
    expect(JSON.stringify(await listTokens(s.inspector))).not.toContain(t.token);
    expect(await userIdFromToken(t.token)).toBe(s.inspector.userId);
    expect(await userIdFromToken(t.token + "x")).toBeNull();
    expect(await userIdFromToken("siigp_00000000." + "A".repeat(43))).toBeNull();
    // Outro usuário não revoga; o dono revoga e a chave para de valer.
    expect((await err(revokeToken(s.org.editor, t.id))).status).toBe(404);
    await revokeToken(s.inspector, t.id);
    expect(await userIdFromToken(t.token)).toBeNull();
    expect((await err(db.apiToken.update({ where: { id: t.id }, data: { revokedAt: null } }))).status).toBe(409);
    expect((await err(db.apiToken.delete({ where: { id: t.id } }))).status).toBe(409);
    expect((await err(db.apiToken.update({ where: { id: t.id }, data: { userId: s.org.admin.userId } }))).status).toBe(409);
    // Vencida não vale.
    const t2 = await createToken(s.inspector, { name: "Curta" });
    await db.$executeRaw`ALTER TABLE api_tokens DISABLE TRIGGER api_tokens_immutable`;
    await db.$executeRaw`UPDATE api_tokens SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = ${t2.id}::uuid`;
    await db.$executeRaw`ALTER TABLE api_tokens ENABLE TRIGGER api_tokens_immutable`;
    expect(await userIdFromToken(t2.token)).toBeNull();
  });
});

describe("MOD-15 — cópia de segurança (RF-166)", () => {
  it("gera, confere, restaura num banco de teste vazio e verifica a integridade", async () => {
    const src = process.env.DATABASE_URL!;
    const { data, manifest } = await createBackup(src, process.env.STORAGE_DIR!);
    expect(manifest.tables.length).toBeGreaterThan(100);
    expect(manifest.files.length).toBeGreaterThan(3);
    expect((await verifyBackup(data)).ok).toBe(true);
    // Cópia adulterada é detectada e não é restaurada.
    const zip = await JSZip.loadAsync(data);
    zip.file("data/components.json", (await zip.file("data/components.json")!.async("string")).replace("Quadro geral", "Quadro GERAL"));
    const tampered = await zip.generateAsync({ type: "nodebuffer" });
    const v = await verifyBackup(tampered);
    expect(v.ok).toBe(false);
    expect(v.problems[0]).toContain("components");

    const name = `siigp_restore_${Date.now()}`;
    const admin = new Client({ connectionString: src });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const target = src.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
    const storage = path.join(process.env.STORAGE_DIR!, "..", `${name}-files`);
    try {
      await expect(restoreBackup(data, target, storage)).rejects.toThrow(/migrações/); // sem migrações
      await applyMigrations(target);
      await expect(restoreBackup(tampered, target, storage)).rejects.toThrow(/problemas/);
      const r = await restoreBackup(data, target, storage);
      expect(r.tables.every((t) => t.ok)).toBe(true);
      expect(r.tables.reduce((n, t) => n + t.rows, 0)).toBe(manifest.tables.reduce((n, t) => n + t.rows, 0));
      expect(r.files).toBe(manifest.files.length);
      // O banco restaurado funciona: regras ativas e sequências continuam.
      const c = new Client({ connectionString: target });
      await c.connect();
      try {
        const n = (await c.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'O'`)).rows[0].n;
        expect(n).toBe(0);
        const comp = (await c.query(`SELECT public_code FROM components WHERE id = $1`, [s.comp.id])).rows[0];
        expect(comp.public_code).toBe(s.comp.publicCode);
        await expect(c.query(`UPDATE generated_reports SET title = 'x'`)).rejects.toThrow(/preservado/);
        const seq = (await c.query(`SELECT nextval('components_seq_seq')::int AS v`)).rows[0].v;
        expect(seq).toBeGreaterThan((await db.component.aggregate({ _max: { seq: true } }))._max.seq!);
      } finally { await c.end(); }
      // Destino já com dados: recusa.
      await expect(restoreBackup(data, target, `${storage}-2`)).rejects.toThrow(/não está vazio/);
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
      await fs.rm(storage, { recursive: true, force: true });
    }
  }, 180_000);
});
