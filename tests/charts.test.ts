import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import type { Ctx } from "@/server/context";
import { accessFor } from "@/server/access";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { createCampaign, generateRoute } from "@/server/services/campaigns";
import { campaignPackage, syncOps } from "@/server/services/field-sync";
import { adminCreateUser } from "@/server/services/occurrences";
import { portfolioCharts, projectCharts } from "@/server/services/charts";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData } from "./helpers";

beforeAll(async () => { await resetData(); });
const uid = () => crypto.randomUUID();

describe("Gráficos por módulo", () => {
  it("conta componentes, ocorrências, riscos e mapa de calor do que o usuário pode ver", async () => {
    const org = await makeOrg("Graficos");
    const client = await createClient(org.admin, clientPayload());
    const project = await createProject(org.admin, projectPayload(client.id));
    const other = await createProject(org.admin, { ...projectPayload(client.id), code: "OUTRO", name: "Outro" });
    const b = await createBuilding(org.admin, project.id, buildingPayload("B1", { name: "Bloco 1" }));
    const t = await createLocation(org.admin, project.id, floorPayload(b.id, "T", { name: "Térreo", floorOrder: 0 }));
    const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Elétrica" });
    const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro" });
    await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
    const c1 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro 1", locationId: t.id, installedOn: "2010-01-01" });
    await createComponent(org.admin, project.id, { typeId: qd.id, name: "Quadro 2", locationId: null });
    const camp = await createCampaign(org.admin, project.id, { title: "Inspeção", scopeDescription: "x", plannedStart: "2026-12-01", plannedEnd: "2026-12-10", members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [], scopeSystemIds: [ele.id] });
    await generateRoute(org.admin, camp.id);
    const rec = (await campaignPackage(org.editor, camp.id)).records.find((r) => r.componentId === c1.id)!.id;
    const now = new Date().toISOString();
    await syncOps(org.editor, camp.id, { ops: [
      { opId: uid(), kind: "occurrence.set", at: now, id: uid(), recordId: rec, base: null, changes: { title: "Corrosão" } },
      { opId: uid(), kind: "occurrence.set", at: now, id: uid(), recordId: rec, base: null, changes: { title: "Fiação" } },
    ] });
    await db.fieldOccurrence.updateMany({ where: { recordId: rec, title: "Corrosão" }, data: { riskSafety: "HIGH" } });

    const d = await projectCharts(org.admin, project.id, {});
    expect(d.components!.total).toBe(2);
    expect(d.components!.bySystem).toEqual([{ label: "Elétrica", value: 2 }]);
    expect(d.components!.byAge.find((a) => a.label === "10 a 20 anos")!.value + d.components!.byAge.find((a) => a.label === "Mais de 20 anos")!.value).toBe(1);
    expect(d.components!.byAge.find((a) => a.label === "Sem data")!.value).toBe(1);
    expect(d.structure!.byFloor).toEqual([{ label: "Bloco 1 › Térreo", value: 1 }, { label: "Sem local", value: 1 }]);
    expect(d.occurrences!.total).toBe(2);
    expect(d.occurrences!.byPriority.NONE).toBe(2);
    expect(d.occurrences!.risk[0]).toEqual({ label: "Segurança", values: { HIGH: 1, MEDIUM: 0, LOW: 0, NONE: 0, UNSET: 1 } });
    expect(d.occurrences!.heatmap).toEqual({ rows: ["Elétrica"], cols: ["Bloco 1"], values: [[2]] });
    expect(d.campaigns!.timeline).toEqual([{ code: camp.code, date: "2026-12-01", total: 2, persistent: 0, p1: 0 }]);

    const p = await portfolioCharts(org.admin);
    expect(p.components!.find((x) => x.id === project.id)!.value).toBe(2);
    expect(p.occurrences!.find((x) => x.id === project.id)!.value).toBe(2);
    expect(p.occurrences!.find((x) => x.id === other.id)!.value).toBe(0);

    // Usuário restrito ao outro empreendimento: não vê este; perfil sem análise: sem seção de ocorrências.
    const u = await adminCreateUser(org.admin, { name: "Insp", email: `i-${uid()}@t.test`, password: "senha-de-teste-123", profile: "INSPECTOR", projectIds: [other.id] });
    const uu = await db.user.findUniqueOrThrow({ where: { id: u.id } }); const a = await accessFor(uu);
    const ins: Ctx = { organizationId: uu.organizationId, userId: uu.id, role: uu.role, profile: uu.profile, permissions: a.permissions, projectScope: a.projectScope };
    expect((await err(projectCharts(ins, project.id, {}))).status).toBe(404);
    expect((await portfolioCharts(ins)).components!.map((x) => x.id)).toEqual([other.id]);
    const noAnalysis = { ...org.admin, permissions: { ...a.permissions, ANALISE: [] } } as Ctx;
    expect((await projectCharts(noAnalysis, project.id, {})).occurrences).toBeNull();
  });
});
