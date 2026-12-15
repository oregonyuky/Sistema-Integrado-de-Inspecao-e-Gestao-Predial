import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import type { Ctx } from "@/server/context";
import { accessFor, authorizeRoute } from "@/server/access";
import { createClient } from "@/server/services/clients";
import { createProject, getProject, listProjects } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncOps } from "@/server/services/field-sync";
import { createResponsible } from "@/server/services/responsibles";
import { getOccurrence } from "@/server/services/occurrences";
import { addEvidence, createPlan, listActions, requestValidation, setActionStatus } from "@/server/services/actions";
import {
  adminCreateUser, adminListUsers, adminUpdateUser, auditLog, createTask, decidePublication, listNotifications, listPublications, listTasks, markNotificationsRead,
  myPending, permissionMatrix, publicationState, requestPublication, setPermission, setTaskStatus, withdrawPublication, assignableUsers,
} from "@/server/services/users";
import { classifyRoute, effectivePermissions } from "@/lib/permissions";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();
const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});
const pw = "senha-de-teste-123";

/** Contexto como o da sessão (com permissões e escopo de empreendimentos). */
async function sessionCtx(userId: string): Promise<Ctx> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const a = await accessFor(u);
  return { organizationId: u.organizationId, userId: u.id, role: u.role, profile: u.profile, permissions: a.permissions, projectScope: a.projectScope };
}
const req = (path: string, method = "GET") => new NextRequest(`http://localhost${path}`, { method });

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const mkProject = async (code: string) => {
    const project = await createProject(org.admin, { ...projectPayload(client.id), code, name: `Empreendimento ${code}` });
    const b = await createBuilding(org.admin, project.id, buildingPayload("B1"));
    const f = await createLocation(org.admin, project.id, floorPayload(b.id, "T", { name: "Térreo", floorOrder: 0 }));
    const sys = await createCatalogItem(org.admin, { kind: "SYSTEM", code: `S${code}`, name: `Sistema ${code}` });
    const typ = await createCatalogItem(org.admin, { kind: "TYPE", parentId: sys.id, code: `T${code}`, name: `Tipo ${code}` });
    await selectProjectSystem(org.admin, project.id, { systemId: sys.id });
    const comp = await createComponent(org.admin, project.id, { typeId: typ.id, name: `Comp ${code}`, locationId: f.id });
    const c = await createCampaign(org.admin, project.id, { title: "Inspeção", scopeDescription: "x", plannedStart: "2026-12-01", plannedEnd: "2026-12-20", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [sys.id] });
    await generateRoute(org.admin, c.id);
    const pkg = await campaignPackage(org.editor, c.id);
    const occ = uid();
    await syncOps(org.editor, c.id, { ops: [{ opId: uid(), kind: "occurrence.set", at: new Date().toISOString(), id: occ, recordId: pkg.records[0].id, base: null, changes: { title: `Fissura ${code}` } }] });
    return { project, campaign: c, occ, comp };
  };
  const A = await mkProject("AAA"); const B = await mkProject("BBB");
  const mk = (profile: string, extra: Record<string, unknown> = {}) => adminCreateUser(org.admin, { name: `${name} ${profile}`, email: `${profile.toLowerCase()}-${uid()}@t.test`, password: pw, profile, ...extra });
  return { org, A, B, mk };
}
type S = Awaited<ReturnType<typeof scenario>>;

describe("MOD-14 perfis e permissões (funções puras)", () => {
  it("matriz padrão por perfil e consulta só para quem é marcado assim (RF-152, RF-153)", () => {
    const eng = effectivePermissions("ENGINEER", "EDITOR");
    expect(eng.LAUDOS).toEqual(["VIEW", "EDIT", "VALIDATE"]);
    expect(eng.USUARIOS).toBeUndefined();
    expect(effectivePermissions("ENGINEER", "VIEWER").ANALISE).toEqual(["VIEW"]);
    expect(effectivePermissions("INSPECTOR", "EDITOR").CAMPO).toEqual(["VIEW", "EDIT"]);
    expect(effectivePermissions("INSPECTOR", "EDITOR").ANALISE).toEqual(["VIEW"]);
    expect(effectivePermissions("REVIEWER", "EDITOR", [], true).ANALISE).toEqual(["VIEW", "EDIT", "VALIDATE"]);
    expect(Object.keys(effectivePermissions("CLIENT", "VIEWER"))).toEqual(["PORTAL"]);
    expect(effectivePermissions("CLIENT", "VIEWER", [{ module: "ANALISE", operation: "VIEW", allowed: true }]).ANALISE).toEqual(["VIEW"]); // filtro do banco impede; a função só aplica
    expect(effectivePermissions("ENGINEER", "EDITOR", [], true).ACOES).toContain("VALIDATE");
  });
  it("classifica as rotas da API por módulo, operação e empreendimento", () => {
    const p = uid(); const e = uid();
    expect(classifyRoute(`/api/projects/${p}/occurrences`, "GET")).toMatchObject({ module: "ANALISE", operation: "VIEW", projectId: p });
    expect(classifyRoute(`/api/priority-assessments/${e}/validate`, "POST")).toMatchObject({ module: "ANALISE", operation: "VALIDATE", entity: { segment: "priority-assessments", id: e } });
    expect(classifyRoute(`/api/report-revisions/${e}/issue`, "POST")).toMatchObject({ module: "LAUDOS", operation: "VALIDATE" });
    expect(classifyRoute(`/api/publications/${e}/approve`, "POST")).toMatchObject({ module: "PORTAL", operation: "PUBLISH" });
    expect(classifyRoute(`/api/field-files/photo/${e}`, "GET")).toMatchObject({ module: "CAMPO", entity: { segment: "field-files/photo", id: e } });
    expect(classifyRoute(`/api/admin/users`, "POST")).toMatchObject({ module: "USUARIOS", operation: "EDIT" });
    expect(classifyRoute(`/api/notifications`, "GET")).toEqual({ open: true });
  });
});

describe("MOD-14 usuários, isolamento e governança", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Gov"); });

  it("cadastra usuários com os 5 perfis, papel coerente e acesso por empreendimento (RF-151, RF-152, RF-158)", async () => {
    const eng = await s.mk("ENGINEER");
    expect(eng).toMatchObject({ profile: "ENGINEER", role: "EDITOR", allProjects: true, readOnly: false });
    expect((await s.mk("ENGINEER", { readOnly: true }))).toMatchObject({ role: "VIEWER", readOnly: true });
    expect(fields(await err(s.mk("REVIEWER"))).professionalRegistry).toBeTruthy();
    const rev = await s.mk("REVIEWER", { professionalRegistry: "CREA-SP 1" });
    expect(rev).toMatchObject({ technicalReviewer: true, role: "EDITOR" });
    const insp = await s.mk("INSPECTOR", { projectIds: [s.A.project.id] });
    expect(insp).toMatchObject({ allProjects: false, projectIds: [s.A.project.id] });
    const cli = await s.mk("CLIENT", { projectIds: [s.A.project.id], technicalReviewer: true, professionalRegistry: "x" });
    expect(cli).toMatchObject({ role: "VIEWER", technicalReviewer: false, allProjects: false });
    expect((await s.mk("ADMINISTRATOR")).role).toBe("ADMIN");
    // Banco: perfil e papel coerentes; revisor sem registro não passa.
    await expect(db.user.update({ where: { id: cli.id }, data: { role: "EDITOR" } })).rejects.toThrow(/profile_role/);
    await expect(db.user.update({ where: { id: rev.id }, data: { professionalRegistry: null } })).rejects.toThrow(/reviewer/);
    // Trocar empreendimentos liberados fica na auditoria.
    await adminUpdateUser(s.org.admin, insp.id, { name: insp.name, profile: "INSPECTOR", projectIds: [s.A.project.id, s.B.project.id] });
    await adminUpdateUser(s.org.admin, insp.id, { name: insp.name, profile: "INSPECTOR", projectIds: [s.A.project.id] });
    const log = await auditLog(s.org.admin, { entityId: insp.id });
    expect(JSON.stringify(log.items.map((x) => x.changes))).toContain(s.B.project.id);
    expect((await adminListUsers(s.org.admin)).length).toBeGreaterThanOrEqual(8);
    expect((await err(adminListUsers(s.org.editor))).status).toBe(403);
  });

  it("isola empreendimentos: listagem, serviços e API bloqueiam o que não foi liberado (RF-153, RF-158)", async () => {
    const insp = (await adminListUsers(s.org.admin)).find((u) => u.profile === "INSPECTOR")!;
    const ctx = await sessionCtx(insp.id);
    expect(ctx.projectScope).toEqual([s.A.project.id]);
    expect((await listProjects(ctx, {})).items.map((p) => p.id)).toEqual([s.A.project.id]);
    expect((await err(getProject(ctx, s.B.project.id))).status).toBe(404);
    expect((await err(getOccurrence(ctx, s.B.occ))).status).toBe(404);
    expect((await getOccurrence(ctx, s.A.occ)).publicCode).toMatch(/^OCR-/);
    // Bloqueio central na API.
    expect((await err(authorizeRoute(req(`/api/projects/${s.B.project.id}/occurrences`), ctx))).status).toBe(404);
    expect((await err(authorizeRoute(req(`/api/occurrences/${s.B.occ}`), ctx))).status).toBe(404);
    await authorizeRoute(req(`/api/occurrences/${s.A.occ}`), ctx);
    await authorizeRoute(req(`/api/campaigns/${s.A.campaign.id}/sync`, "POST"), ctx); // inspetor registra em campo
    expect((await err(authorizeRoute(req(`/api/occurrences/${s.A.occ}`, "PUT"), ctx))).status).toBe(403); // inspetor não edita a análise
    expect((await err(authorizeRoute(req(`/api/projects/${s.A.project.id}/reports`), ctx))).status).toBe(403); // nem vê laudos
    expect((await err(authorizeRoute(req(`/api/location-systems/${uid()}`), ctx))).status).toBe(403); // rota sem mapa de empreendimento: bloqueada
    expect((await err(authorizeRoute(req(`/api/admin/users`), ctx))).status).toBe(403);
    // Cliente: nada interno.
    const cli = (await adminListUsers(s.org.admin)).find((u) => u.profile === "CLIENT")!;
    const cctx = await sessionCtx(cli.id);
    expect((await err(authorizeRoute(req(`/api/projects/${s.A.project.id}/occurrences`), cctx))).status).toBe(403);
    expect((await err(authorizeRoute(req(`/api/clients`), cctx))).status).toBe(403);
    // Engenheiro com acesso a todos.
    const eng = (await adminListUsers(s.org.admin)).find((u) => u.profile === "ENGINEER" && !u.readOnly)!;
    const ectx = await sessionCtx(eng.id);
    await authorizeRoute(req(`/api/occurrences/${s.B.occ}`, "PUT"), ectx);
    expect((await err(authorizeRoute(req(`/api/priority-assessments/${uid()}/validate`, "POST"), ectx))).status).toBe(403);
    // Consulta: só leitura.
    const ro = (await adminListUsers(s.org.admin)).find((u) => u.readOnly)!;
    expect((await err(authorizeRoute(req(`/api/occurrences/${s.A.occ}`, "PUT"), await sessionCtx(ro.id)))).status).toBe(403);
  });

  it("a organização ajusta a matriz; o cliente nunca ganha módulos internos (RF-153)", async () => {
    const insp = (await adminListUsers(s.org.admin)).find((u) => u.profile === "INSPECTOR")!;
    await setPermission(s.org.admin, { profile: "INSPECTOR", module: "ANALISE", operation: "EDIT", allowed: true });
    await authorizeRoute(req(`/api/occurrences/${s.A.occ}`, "PUT"), await sessionCtx(insp.id));
    expect((await permissionMatrix(s.org.admin)).matrix.INSPECTOR.ANALISE).toEqual(["VIEW", "EDIT"]);
    await setPermission(s.org.admin, { profile: "INSPECTOR", module: "ANALISE", operation: "EDIT", allowed: false });
    expect((await permissionMatrix(s.org.admin)).overrides).toHaveLength(0); // voltou ao padrão
    expect(fields(await err(setPermission(s.org.admin, { profile: "CLIENT", module: "ANALISE", operation: "VIEW", allowed: true }))).module).toBeTruthy();
    expect((await err(setPermission(s.org.admin, { profile: "ADMINISTRATOR", module: "ANALISE", operation: "VIEW", allowed: false }))).status).toBe(422);
    await expect(db.profilePermission.create({ data: { organizationId: s.org.orgId, profile: "CLIENT", module: "ANALISE", operation: "VIEW", allowed: true, updatedById: s.org.admin.userId } })).rejects.toThrow(/client/);
    expect((await err(setPermission(s.org.editor, { profile: "INSPECTOR", module: "ANALISE", operation: "EDIT", allowed: true }))).status).toBe(403);
  });

  it("distribui tarefas a usuários autorizados, com notificação (RF-154, RF-159)", async () => {
    const users = await adminListUsers(s.org.admin);
    const insp = users.find((u) => u.profile === "INSPECTOR")!; const rev = users.find((u) => u.profile === "REVIEWER")!;
    const forB = await assignableUsers(s.org.editor, s.B.project.id, "INSPECTION");
    expect(forB.map((u) => u.id)).not.toContain(insp.id); // sem acesso ao B
    expect((await assignableUsers(s.org.editor, s.A.project.id, "INSPECTION")).map((u) => u.id)).toContain(insp.id);
    expect((await assignableUsers(s.org.editor, s.A.project.id, "REVIEW")).map((u) => u.id)).toContain(rev.id);
    expect((await assignableUsers(s.org.editor, s.A.project.id, "REVIEW")).map((u) => u.id)).not.toContain(insp.id);
    expect(fields(await err(createTask(s.org.editor, { projectId: s.B.project.id, assigneeId: insp.id, kind: "INSPECTION", title: "Vistoriar B" }))).assigneeId).toBeTruthy();
    await expect(db.taskAssignment.create({ data: { organizationId: s.org.orgId, projectId: s.B.project.id, assigneeId: insp.id, kind: "INSPECTION", title: "x", createdById: s.org.editor.userId } })).rejects.toThrow(/acesso ao empreendimento/);
    const t = await createTask(s.org.editor, { projectId: s.A.project.id, campaignId: s.A.campaign.id, assigneeId: insp.id, kind: "INSPECTION", title: "Vistoriar a garagem", dueDate: "2026-01-10" });
    expect(t.publicCode).toMatch(/^TAR-\d{6}$/);
    const ictx = await sessionCtx(insp.id);
    expect((await listNotifications(ictx)).items[0]).toMatchObject({ kind: "TASK", title: "Nova tarefa: Vistoriar a garagem", read: false });
    const mine = await listTasks(ictx, { scope: "MINE" });
    expect(mine[0]).toMatchObject({ publicCode: t.publicCode, overdue: true, campaign: { id: s.A.campaign.id } });
    expect((await myPending(ictx)).items.find((x) => x.kind === "TASK")).toMatchObject({ late: true });
    expect((await err(setTaskStatus(ictx, t.id, { status: "CANCELLED" }))).status).toBe(403);
    await setTaskStatus(ictx, t.id, { status: "DONE", note: "Vistoria feita." });
    expect((await listNotifications(s.org.editor)).items[0].title).toContain("concluída pelo responsável");
    await markNotificationsRead(ictx, "ALL");
    expect((await listNotifications(ictx)).unread).toBe(0);
  });

  it("aprovação e publicação ao cliente com responsabilidade identificada (RF-155, RF-157)", async () => {
    const rev = (await adminListUsers(s.org.admin)).find((u) => u.profile === "REVIEWER")!;
    const rctx = await sessionCtx(rev.id);
    const p = await requestPublication(s.org.editor, { entityType: "OCCURRENCE", entityId: s.A.occ, note: "Liberar para o síndico." });
    expect((await listNotifications(rctx)).items.some((n) => n.kind === "PUBLICATION")).toBe(true);
    expect((await err(requestPublication(s.org.editor, { entityType: "OCCURRENCE", entityId: s.A.occ }))).code).toBe("REQUESTED");
    expect((await err(decidePublication(s.org.editor, p.id, "approve", {}))).status).toBe(403); // engenheiro não publica
    expect(fields(await err(decidePublication(rctx, p.id, "reject", {}))).note).toBeTruthy();
    await decidePublication(rctx, p.id, "approve", { note: "Conferido." });
    const st = await publicationState(s.org.viewer, "OCCURRENCE", s.A.occ);
    expect(st[0]).toMatchObject({ state: "PUBLISHED", requestedBy: expect.stringContaining("EDITOR"), decidedBy: rev.name, decisionNote: "Conferido." });
    await expect(db.publication.update({ where: { id: p.id }, data: { decisionNote: "outra" } })).rejects.toThrow(/aprovação registrada/);
    await expect(db.publication.create({ data: { organizationId: s.org.orgId, projectId: s.A.project.id, entityType: "OCCURRENCE", entityId: s.A.occ, requestedById: s.org.editor.userId } })).rejects.toThrow();
    expect(fields(await err(withdrawPublication(s.org.editor, p.id, {}))).reason).toBeTruthy();
    await withdrawPublication(s.org.editor, p.id, { reason: "Ocorrência será reclassificada." });
    expect((await publicationState(s.org.viewer, "OCCURRENCE", s.A.occ))[0]).toMatchObject({ state: "WITHDRAWN", withdrawReason: "Ocorrência será reclassificada." });
    // Laudo só emitido; quem pede não aprova (exceto administrador, registrado).
    const p2 = await requestPublication(rctx, { entityType: "OCCURRENCE", entityId: s.A.occ });
    expect((await err(decidePublication(rctx, p2.id, "approve", {}))).status).toBe(403);
    await decidePublication(s.org.admin, p2.id, "approve", {});
    expect((await listPublications(s.org.admin, { state: "PUBLISHED" }))[0].label).toContain("Fissura AAA");
    const v = await auditLog(s.org.admin, { validations: "1" });
    expect(v.items.some((x) => x.action === "PUBLISH" && x.entityType === "publication")).toBe(true);
    expect(v.items.every((x) => x.validation)).toBe(true);
  });

  it("pedido de validação notifica os revisores; auditoria com autor, hora e valores (RF-156, RF-159)", async () => {
    const rev = (await adminListUsers(s.org.admin)).find((u) => u.profile === "REVIEWER")!;
    const resp = await createResponsible(s.org.admin, { name: "Empresa X" });
    const plan = await createPlan(s.org.editor, s.A.project.id, { title: "Plano", occurrenceIds: [s.A.occ], defaultResponsibleId: resp.id, defaultDueDate: "2027-01-10" });
    const [a] = await listActions(s.org.viewer, s.A.project.id, {});
    await setActionStatus(s.org.editor, a.id, { status: "IN_PROGRESS" });
    await addEvidence(s.org.editor, a.id, "Foto", null);
    await requestValidation(s.org.editor, a.id);
    const rctx = await sessionCtx(rev.id);
    expect((await listNotifications(rctx)).items.some((n) => n.kind === "VALIDATION" && n.title.includes(a.publicCode))).toBe(true);
    expect((await myPending(rctx)).items.some((x) => x.kind === "ACTION_VALIDATION")).toBe(true);
    void plan;
    const log = await auditLog(s.org.admin, { entityType: "action_item", entityId: a.id });
    const st = log.items.find((x) => x.action === "STATUS")!;
    expect(st).toMatchObject({ user: expect.stringContaining("EDITOR"), changes: { executionStatus: { from: "PENDING", to: "IN_PROGRESS" } } });
    expect(st.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await err(auditLog(s.org.editor, {}))).status).toBe(403);
  });
});
