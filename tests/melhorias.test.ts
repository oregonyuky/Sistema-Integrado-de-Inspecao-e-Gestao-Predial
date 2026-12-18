import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createBuilding } from "@/server/services/buildings";
import { createLocation, getTree, updateLocation } from "@/server/services/locations";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem, listProjectSystems } from "@/server/services/project-systems";
import { createComponent, deactivateComponent, getComponent, updateComponent, componentHistory } from "@/server/services/components";
import { createCriterion } from "@/server/services/criteria";
import { createOption, listOptions, setOptionStatus, updateOption } from "@/server/services/options";
import { createIntervention, listInterventions, setInterventionStatus, updateIntervention } from "@/server/services/interventions";
import {
  addLocationSystem, createIntegratedSystem, getTechTree, setIntegratedSystemStatus, setLocationSystemStatus, updateLocationSystem,
} from "@/server/services/tech-tree";
import {
  addPhoto, componentInspectionForm, createOwnCriterion, createTypeField, excludeCriterion, getPhotoFile, includeCriterion, listPhotos,
  listTypeFields, reorderTypeField, setPhotoStatus, setTypeFieldStatus, updateComponentParams, updateTypeField,
} from "@/server/services/component-tech";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData, roomPayload } from "./helpers";

beforeAll(async () => { await resetData(); });

const fields = (e: { details?: unknown }) => ((e.details as { fields?: Record<string, string> })?.fields ?? {});

/** Bloco 01 › Térreo (+ 1º pavimento) e catálogo HID › Tubulações / Registros e EST › Pilares. */
async function scenario(name = "Org") {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const building = await createBuilding(org.admin, project.id, buildingPayload("B01"));
  const floor0 = await createLocation(org.admin, project.id, floorPayload(building.id, "TER", { name: "Térreo", floorOrder: 0 }));
  const floor1 = await createLocation(org.admin, project.id, floorPayload(building.id, "P1", { name: "1º pavimento", floorOrder: 1 }));
  const room = await createLocation(org.admin, project.id, { ...roomPayload(floor0.id, "HALL"), buildingId: building.id });
  const hid = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "HID", name: "Sistema hidráulico" });
  const tub = await createCatalogItem(org.admin, { kind: "TYPE", parentId: hid.id, code: "HID.TUB", name: "Tubulações" });
  const reg = await createCatalogItem(org.admin, { kind: "TYPE", parentId: hid.id, code: "HID.REG", name: "Registros" });
  const est = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "EST", name: "Sistema estrutural" });
  const pil = await createCatalogItem(org.admin, { kind: "TYPE", parentId: est.id, code: "EST.PIL", name: "Pilares" });
  return { org, project, building, floor0, floor1, room, hid, tub, reg, est, pil };
}
type S = Awaited<ReturnType<typeof scenario>>;

// ═════════════ Etapa 1 — tipos de área sem edificação ═════════════
describe("Etapa 1: tipos personalizados de área sem edificação", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Tipos"); });

  it("começa só com os tipos padrão e permite acrescentar um tipo novo", async () => {
    expect(await listOptions(s.org.viewer, "LOCATION_TYPE")).toEqual([]);
    const t = await createOption(s.org.editor, "LOCATION_TYPE", { name: "Quadra poliesportiva" });
    expect(t).toMatchObject({ code: "QUADRA_POLIESPORTIVA", builtin: false, status: "ACTIVE" });
    expect((await err(createOption(s.org.editor, "LOCATION_TYPE", { name: "quadra poliesportiva" }))).status).toBe(409);
    expect((await err(createOption(s.org.viewer, "LOCATION_TYPE", { name: "Horta" }))).status).toBe(403);
  });

  it("o tipo novo vale para toda a organização e para novos empreendimentos", async () => {
    const [t] = await listOptions(s.org.admin, "LOCATION_TYPE");
    const client = await createClient(s.org.admin, clientPayload());
    const p2 = await createProject(s.org.admin, projectPayload(client.id));
    const area = await createLocation(s.org.editor, p2.id, { code: "Q1", name: "Quadra", locationType: "OTHER", customTypeId: t.id });
    expect(area).toMatchObject({ locationType: "OTHER", customTypeId: t.id });
    const tree = await getTree(s.org.viewer, p2.id);
    expect(tree.customTypes.map((x) => x.name)).toContain("Quadra poliesportiva");
  });

  it("não altera locais nem tipos já cadastrados", async () => {
    const before = await createLocation(s.org.admin, s.project.id, { code: "EXT", name: "Jardim", locationType: "EXTERNAL_AREA" });
    await createOption(s.org.admin, "LOCATION_TYPE", { name: "Pomar" });
    const tree = await getTree(s.org.admin, s.project.id);
    expect(tree.locations.find((l) => l.id === before.id)).toMatchObject({ locationType: "EXTERNAL_AREA", customTypeId: null });
  });

  it("o tipo personalizado é só para áreas sem edificação", async () => {
    const [t] = await listOptions(s.org.admin, "LOCATION_TYPE");
    const e = await err(createLocation(s.org.admin, s.project.id, { ...roomPayload(s.floor0.id, "X1"), customTypeId: t.id }));
    expect(e.status).toBe(422);
    expect(fields(e).customTypeId).toBeTruthy();
  });

  it("permite trocar o tipo de uma área existente para um tipo personalizado e voltar", async () => {
    const [t] = await listOptions(s.org.admin, "LOCATION_TYPE");
    const a = await createLocation(s.org.admin, s.project.id, { code: "EST1", name: "Estacionamento", locationType: "EXTERNAL_AREA" });
    expect(await updateLocation(s.org.admin, a.id, { customTypeId: t.id })).toMatchObject({ locationType: "OTHER", customTypeId: t.id });
    expect(await updateLocation(s.org.admin, a.id, { locationType: "EXTERNAL_AREA", customTypeId: null })).toMatchObject({ locationType: "EXTERNAL_AREA", customTypeId: null });
  });

  it("tipo inativo não aparece para novos cadastros, mas continua no local que o usa", async () => {
    const t = await createOption(s.org.admin, "LOCATION_TYPE", { name: "Horta comunitária" });
    const a = await createLocation(s.org.admin, s.project.id, { code: "HORTA", name: "Horta", locationType: "OTHER", customTypeId: t.id });
    await setOptionStatus(s.org.admin, t.id, "INACTIVE");
    expect((await listOptions(s.org.admin, "LOCATION_TYPE", { status: "ACTIVE" })).map((x) => x.id)).not.toContain(t.id);
    expect((await err(createLocation(s.org.admin, s.project.id, { code: "H2", name: "H2", locationType: "OTHER", customTypeId: t.id }))).status).toBe(409);
    expect((await getTree(s.org.admin, s.project.id)).locations.find((l) => l.id === a.id)?.customTypeId).toBe(t.id);
  });

  it("isola os tipos por organização", async () => {
    const [t] = await listOptions(s.org.admin, "LOCATION_TYPE");
    const other = await scenario("OutraTipos");
    expect(await listOptions(other.org.admin, "LOCATION_TYPE")).toEqual([]);
    expect((await err(createLocation(other.org.admin, other.project.id, { code: "Z", name: "Z", locationType: "OTHER", customTypeId: t.id }))).status).toBe(422);
  });

  it("NH01 aceita áreas de lazer e locais específicos", async () => {
    const b = await createBuilding(s.org.admin, s.project.id, buildingPayload("LAZER", { name: "Área de lazer", buildingType: "LEISURE" }));
    expect(b.buildingType).toBe("LEISURE");
  });
});

// ═════════════ Etapa 2 — ampliação, categorias e intervenções ═════════════
describe("Etapa 2: intervenções com categorias de área", () => {
  let s: S;
  let types: Awaited<ReturnType<typeof listOptions>>;
  let cats: Awaited<ReturnType<typeof listOptions>>;
  let bomba: { id: string };
  beforeAll(async () => {
    s = await scenario("Interv");
    types = await listOptions(s.org.admin, "INTERVENTION_TYPE");
    cats = await listOptions(s.org.admin, "AREA_CATEGORY");
    await selectProjectSystem(s.org.admin, s.project.id, { systemId: s.hid.id });
    bomba = await createComponent(s.org.admin, s.project.id, { typeId: s.reg.id, name: "Registro 01", locationId: s.room.id });
  });

  it("traz os tipos e categorias padrão, que não podem ser alterados", async () => {
    expect(types.map((t) => t.name)).toEqual(["Manutenção", "Reforma", "Demolição", "Ampliação"]);
    expect(cats.map((t) => t.name)).toEqual(["Área coberta", "Área descoberta", "Subsolo"]);
    expect(types.every((t) => t.builtin)).toBe(true);
    expect((await err(updateOption(s.org.admin, types[0].id, { name: "Outro" }))).status).toBe(409);
    expect((await err(setOptionStatus(s.org.admin, types[0].id, "INACTIVE"))).status).toBe(409);
    await expect(db.optionItem.update({ where: { id: types[0].id }, data: { name: "X" } })).rejects.toThrow(/integrity/);
  });

  it("o usuário acrescenta categorias e tipos próprios", async () => {
    const c = await createOption(s.org.editor, "AREA_CATEGORY", { name: "Cobertura técnica" });
    const t = await createOption(s.org.editor, "INTERVENTION_TYPE", { name: "Retrofit" });
    expect((await listOptions(s.org.viewer, "AREA_CATEGORY")).map((x) => x.id)).toContain(c.id);
    expect((await listOptions(s.org.viewer, "INTERVENTION_TYPE")).map((x) => x.id)).toContain(t.id);
  });

  it("cadastra a Ampliação 1 com áreas por categoria e componentes vinculados", async () => {
    const amp = types.find((t) => t.code === "AMPLIACAO")!;
    const i = await createIntervention(s.org.editor, s.project.id, {
      typeId: amp.id, name: "Ampliação 1", startDate: "2027-01-10", endDate: "2027-06-30", progress: "IN_PROGRESS",
      areas: [{ categoryId: cats[0].id, areaM2: "120,5" }, { categoryId: cats[2].id, areaM2: 40 }],
      componentIds: [bomba.id],
    });
    expect(i).toMatchObject({ name: "Ampliação 1", type: { name: "Ampliação" }, progress: "IN_PROGRESS", totalAreaM2: 160.5 });
    expect(i.areas.map((a) => a.categoryName)).toEqual(["Área coberta", "Subsolo"]);
    expect(i.components.map((c) => c.id)).toEqual([bomba.id]);
    const c = await getComponent(s.org.viewer, bomba.id);
    expect(c.interventions.map((x) => x.name)).toContain("Ampliação 1");
  });

  it("uma reforma pode ser registrada na mesma área e no mesmo componente", async () => {
    const ref = types.find((t) => t.code === "REFORMA")!;
    const r = await createIntervention(s.org.editor, s.project.id, { typeId: ref.id, name: "Reforma da área coberta", areas: [{ categoryId: cats[0].id, areaM2: 60 }], componentIds: [bomba.id] });
    expect(r.type.name).toBe("Reforma");
    expect((await listInterventions(s.org.viewer, s.project.id, { componentId: bomba.id })).length).toBe(2);
  });

  it("valida datas, categorias repetidas, listas e componentes de outro empreendimento", async () => {
    const t = types[1].id;
    expect(fields(await err(createIntervention(s.org.admin, s.project.id, { typeId: t, name: "X", startDate: "2027-02-01", endDate: "2027-01-01" }))).endDate).toBeTruthy();
    expect((await err(createIntervention(s.org.admin, s.project.id, { typeId: t, name: "X", areas: [{ categoryId: cats[0].id }, { categoryId: cats[0].id }] }))).status).toBe(422);
    expect(fields(await err(createIntervention(s.org.admin, s.project.id, { typeId: cats[0].id, name: "X" }))).typeId).toBeTruthy();
    const other = await scenario("IntervOutro");
    await selectProjectSystem(other.org.admin, other.project.id, { systemId: other.hid.id });
    const foreign = await createComponent(other.org.admin, other.project.id, { typeId: other.reg.id, name: "R" });
    expect((await err(createIntervention(s.org.admin, s.project.id, { typeId: t, name: "X", componentIds: [foreign.id] }))).status).toBe(422);
    expect((await err(createIntervention(s.org.viewer, s.project.id, { typeId: t, name: "X" }))).status).toBe(403);
  });

  it("edição substitui áreas e componentes e fica na auditoria; desativar não apaga", async () => {
    const t = types[0].id;
    const i = await createIntervention(s.org.admin, s.project.id, { typeId: t, name: "Manutenção bombas", componentIds: [bomba.id] });
    const u = await updateIntervention(s.org.admin, i.id, { typeId: t, name: "Manutenção bombas", areas: [{ categoryId: cats[1].id, areaM2: 10 }], componentIds: [] });
    expect(u.areas).toHaveLength(1);
    expect(u.components).toHaveLength(0);
    expect(await db.auditLog.count({ where: { entityType: "intervention", entityId: i.id, action: "UPDATE" } })).toBe(1);
    await setInterventionStatus(s.org.admin, i.id, "INACTIVE");
    expect((await listInterventions(s.org.admin, s.project.id, {})).map((x) => x.id)).not.toContain(i.id);
    expect((await listInterventions(s.org.admin, s.project.id, { status: "INACTIVE" })).map((x) => x.id)).toContain(i.id);
  });

  it("o banco recusa vincular componente de outro empreendimento", async () => {
    const i = await createIntervention(s.org.admin, s.project.id, { typeId: types[0].id, name: "Z" });
    const client = await createClient(s.org.admin, clientPayload());
    const p2 = await createProject(s.org.admin, projectPayload(client.id));
    await selectProjectSystem(s.org.admin, p2.id, { systemId: s.hid.id });
    const c2 = await createComponent(s.org.admin, p2.id, { typeId: s.reg.id, name: "R2" });
    await expect(db.interventionComponent.create({ data: { organizationId: s.org.orgId, interventionId: i.id, componentId: c2.id } })).rejects.toThrow(/integrity/);
  });
});

// ═════════════ Etapa 3 — hierarquia NH01–NH05 e parametrização ═════════════
describe("Etapa 3: sistemas por pavimento e sistema integrado", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Hier"); });

  it("cadastra o sistema no pavimento e seleciona o sistema no empreendimento automaticamente", async () => {
    const ls = await addLocationSystem(s.org.editor, s.floor0.id, { systemId: s.hid.id });
    expect(ls).toMatchObject({ locationId: s.floor0.id, systemId: s.hid.id, status: "ACTIVE" });
    expect((await listProjectSystems(s.org.admin, s.project.id)).find((x) => x.systemId === s.hid.id)?.selected).toBe(true);
    expect((await err(addLocationSystem(s.org.editor, s.floor0.id, { systemId: s.hid.id }))).status).toBe(409);
    expect((await err(addLocationSystem(s.org.editor, s.room.id, { systemId: s.hid.id }))).status).toBe(422);
    expect((await err(addLocationSystem(s.org.editor, s.floor0.id, { systemId: s.tub.id }))).status).toBe(422);
    expect((await err(addLocationSystem(s.org.viewer, s.floor1.id, { systemId: s.hid.id }))).status).toBe(403);
  });

  it("componentes NH05 ficam no sistema do pavimento, que define o local", async () => {
    const ls = (await getTechTree(s.org.admin, s.project.id)).locationSystems.find((x) => x.locationId === s.floor0.id)!;
    const c = await createComponent(s.org.editor, s.project.id, { typeId: s.tub.id, name: "Tubulação 01", locationSystemId: ls.id });
    expect(c).toMatchObject({ locationSystemId: ls.id, location: { id: s.floor0.id } });
    const e = await err(createComponent(s.org.editor, s.project.id, { typeId: s.pil.id, name: "Pilar", locationSystemId: ls.id }));
    expect(fields(e).locationSystemId).toBeTruthy();
    const e2 = await err(createComponent(s.org.editor, s.project.id, { typeId: s.tub.id, name: "T", locationSystemId: ls.id, locationId: s.room.id }));
    expect(e2.status).toBe(422);
    const tree = await getTechTree(s.org.viewer, s.project.id);
    expect(tree.components.find((x) => x.id === c.id)?.locationSystemId).toBe(ls.id);
  });

  it("o banco garante que o tipo do componente pertence ao sistema do pavimento", async () => {
    const ls = await db.locationSystem.findFirstOrThrow({ where: { locationId: s.floor0.id } });
    await expect(db.component.create({
      data: { organizationId: s.org.orgId, projectId: s.project.id, typeId: s.pil.id, locationId: s.floor0.id, locationSystemId: ls.id, name: "X" },
    })).rejects.toThrow(/integrity/);
  });

  it("vincula os sistemas hidráulicos do Térreo e do 1º pavimento em um sistema integrado", async () => {
    const ls0 = (await getTechTree(s.org.admin, s.project.id)).locationSystems.find((x) => x.locationId === s.floor0.id)!;
    const ls1 = await addLocationSystem(s.org.admin, s.floor1.id, { systemId: s.hid.id });
    const is = await createIntegratedSystem(s.org.editor, s.project.id, { systemId: s.hid.id, name: "Hidráulico Bloco 01", memberIds: [ls0.id] });
    await updateLocationSystem(s.org.editor, ls1.id, { integratedSystemId: is.id });
    const tree = await getTechTree(s.org.viewer, s.project.id);
    expect(tree.locationSystems.filter((x) => x.integratedSystemId === is.id).map((x) => x.locationId).sort()).toEqual([s.floor0.id, s.floor1.id].sort());
    expect((await err(createIntegratedSystem(s.org.editor, s.project.id, { systemId: s.hid.id, name: "hidráulico bloco 01" }))).status).toBe(409);
    const lsEst = await addLocationSystem(s.org.admin, s.floor0.id, { systemId: s.est.id });
    expect((await err(updateLocationSystem(s.org.admin, lsEst.id, { integratedSystemId: is.id }))).status).toBe(422);
    await expect(db.locationSystem.update({ where: { id: lsEst.id }, data: { integratedSystemId: is.id } })).rejects.toThrow(/integrity/);
    await setIntegratedSystemStatus(s.org.admin, is.id, "INACTIVE");
    expect((await getTechTree(s.org.admin, s.project.id)).locationSystems.filter((x) => x.integratedSystemId === is.id)).toHaveLength(2);
  });

  it("não remove sistema do pavimento com componentes ativos", async () => {
    const ls0 = await db.locationSystem.findFirstOrThrow({ where: { locationId: s.floor0.id, systemId: s.hid.id } });
    expect((await err(setLocationSystemStatus(s.org.admin, ls0.id, "INACTIVE"))).status).toBe(409);
    const ls1 = await db.locationSystem.findFirstOrThrow({ where: { locationId: s.floor1.id, systemId: s.hid.id } });
    expect((await setLocationSystemStatus(s.org.admin, ls1.id, "INACTIVE")).status).toBe("INACTIVE");
    expect((await setLocationSystemStatus(s.org.admin, ls1.id, "ACTIVE")).status).toBe("ACTIVE");
  });

  it("isola a árvore técnica por organização", async () => {
    const other = await makeOrg("HierOutra");
    expect((await err(getTechTree(other.admin, s.project.id))).status).toBe(404);
    expect((await err(addLocationSystem(other.admin, s.floor0.id, { systemId: s.hid.id }))).status).toBe(404);
  });
});

async function listComponentsNamed(s: S, name: string) {
  return db.component.count({ where: { projectId: s.project.id, name } });
}

describe("Etapa 3: parametrização do componente e da inspeção", () => {
  let s: S;
  let pilar: { id: string };
  beforeAll(async () => {
    s = await scenario("Param");
    const ls = await addLocationSystem(s.org.admin, s.floor0.id, { systemId: s.est.id });
    pilar = await createComponent(s.org.admin, s.project.id, { typeId: s.pil.id, name: "Pilar 01", locationSystemId: ls.id });
  });

  it("define campos técnicos por tipo (opção A)", async () => {
    await createTypeField(s.org.editor, s.pil.id, { code: "secao", label: "Seção", kind: "SELECT", options: ["Retangular", "Circular"], required: true });
    await createTypeField(s.org.editor, s.pil.id, { code: "FCK", label: "fck", kind: "NUMBER", unit: "MPa", required: true });
    await createTypeField(s.org.editor, s.pil.id, { code: "DIM", label: "Dimensões", kind: "TEXT" });
    expect((await listTypeFields(s.org.viewer, s.pil.id)).map((f) => f.code)).toEqual(["SECAO", "FCK", "DIM"]);
    expect((await err(createTypeField(s.org.editor, s.pil.id, { code: "X", label: "X", kind: "SELECT", options: ["A"] }))).status).toBe(422);
    expect((await err(createTypeField(s.org.editor, s.pil.id, { code: "Y", label: "Y", kind: "TEXT", unit: "m" }))).status).toBe(422);
    expect((await err(createTypeField(s.org.editor, s.hid.id, { code: "Z", label: "Z", kind: "TEXT" }))).status).toBe(422);
    const [f] = await listTypeFields(s.org.admin, s.pil.id);
    expect((await err(updateTypeField(s.org.admin, f.id, { code: "SECAO", label: "Seção", kind: "TEXT" }))).status).toBe(422);
    const list = await reorderTypeField(s.org.admin, f.id, { direction: "down" });
    expect(list.map((x) => x.code)).toEqual(["FCK", "SECAO", "DIM"]);
  });

  it("cada componente preenche os campos do seu tipo, com validação", async () => {
    let e = await err(updateComponentParams(s.org.editor, pilar.id, { params: { SECAO: "Retangular" } }));
    expect(fields(e)["params.FCK"]).toBe("Campo obrigatório.");
    e = await err(updateComponentParams(s.org.editor, pilar.id, { params: { SECAO: "Quadrada", FCK: 30 } }));
    expect(fields(e)["params.SECAO"]).toBeTruthy();
    e = await err(updateComponentParams(s.org.editor, pilar.id, { params: { SECAO: "Retangular", FCK: 30, NAOEXISTE: 1 } }));
    expect(fields(e)["params.NAOEXISTE"]).toBeTruthy();
    const r = await updateComponentParams(s.org.editor, pilar.id, { params: { SECAO: "Retangular", FCK: "30,5", DIM: "30 × 60 cm" } });
    expect(r.params).toEqual({ SECAO: "Retangular", FCK: 30.5, DIM: "30 × 60 cm" });
    const c = await getComponent(s.org.viewer, pilar.id);
    expect(c.params).toMatchObject({ FCK: 30.5 });
    expect(c.fields.map((f) => f.code)).toEqual(["FCK", "SECAO", "DIM"]);
    expect((await componentHistory(s.org.admin, pilar.id)).items.some((h) => h.action === "PARAMS")).toBe(true);
    expect((await err(updateComponentParams(s.org.viewer, pilar.id, { params: {} }))).status).toBe(403);
  });

  it("aceita os campos técnicos já no cadastro do componente (obrigatórios podem ficar para depois)", async () => {
    const lsId = (await getComponent(s.org.viewer, pilar.id)).locationSystemId!;
    const c = await createComponent(s.org.editor, s.project.id, { typeId: s.pil.id, name: "Pilar 02", locationSystemId: lsId, params: { SECAO: "Circular", FCK: "25" } });
    const g = await getComponent(s.org.viewer, c.id);
    expect(g.params).toEqual({ SECAO: "Circular", FCK: 25 });
    expect((await componentHistory(s.org.admin, c.id)).items.find((h) => h.action === "CREATE")).toBeTruthy();
    const sem = await createComponent(s.org.editor, s.project.id, { typeId: s.pil.id, name: "Pilar 03", locationSystemId: lsId, params: { SECAO: "" } });
    expect((await getComponent(s.org.viewer, sem.id)).params).toEqual({});
    let e = await err(createComponent(s.org.editor, s.project.id, { typeId: s.pil.id, name: "Pilar 04", locationSystemId: lsId, params: { SECAO: "Quadrada" } }));
    expect(fields(e)["params.SECAO"]).toBeTruthy();
    e = await err(createComponent(s.org.editor, s.project.id, { typeId: s.pil.id, name: "Pilar 05", locationSystemId: lsId, params: { NAOEXISTE: 1 } }));
    expect(fields(e)["params.NAOEXISTE"]).toBeTruthy();
    expect((await listComponentsNamed(s, "Pilar 04")) + (await listComponentsNamed(s, "Pilar 05"))).toBe(0);
  });

  it("valores de campo desativado são preservados", async () => {
    const dim = (await listTypeFields(s.org.admin, s.pil.id)).find((f) => f.code === "DIM")!;
    await setTypeFieldStatus(s.org.admin, dim.id, "INACTIVE");
    const r = await updateComponentParams(s.org.editor, pilar.id, { params: { SECAO: "Circular", FCK: 35 } });
    expect(r.params).toEqual({ SECAO: "Circular", FCK: 35, DIM: "30 × 60 cm" });
  });

  it("herda os critérios do tipo, aceita critérios próprios e dispensa critérios herdados", async () => {
    const k1 = await createCriterion(s.org.admin, s.pil.id, { code: "FISS", label: "Fissuras visíveis?", responseType: "PASS_FAIL" });
    const k2 = await createCriterion(s.org.admin, s.pil.id, { code: "ARM", label: "Armadura exposta?", responseType: "YES_NO" });
    await createOwnCriterion(s.org.editor, pilar.id, { code: "RECALQUE", label: "Sinais de recalque na base?", responseType: "YES_NO" });
    expect((await err(createOwnCriterion(s.org.editor, pilar.id, { code: "FISS", label: "x", responseType: "TEXT" }))).status).toBe(409);
    await excludeCriterion(s.org.editor, pilar.id, k2.id, { reason: "Pilar revestido" });
    const form = await componentInspectionForm(s.org.viewer, pilar.id);
    expect(form.inherited.map((k) => [k.code, k.excluded])).toEqual([["FISS", false], ["ARM", true]]);
    expect(form.own.map((k) => k.code)).toEqual(["RECALQUE"]);
    const c = await getComponent(s.org.viewer, pilar.id);
    expect(c.form.map((k) => [k.code, k.origin])).toEqual([["FISS", "TYPE"], ["RECALQUE", "COMPONENT"]]);
    await includeCriterion(s.org.editor, pilar.id, k2.id);
    expect((await getComponent(s.org.viewer, pilar.id)).form.map((k) => k.code)).toEqual(["FISS", "ARM", "RECALQUE"]);
    expect(k1).toBeTruthy();
  });

  it("não dispensa critério de outro tipo (serviço e banco)", async () => {
    const k = await createCriterion(s.org.admin, s.tub.id, { code: "VAZ", label: "Vazamento?", responseType: "YES_NO" });
    expect((await err(excludeCriterion(s.org.admin, pilar.id, k.id, {}))).status).toBe(404);
    await expect(db.componentCriterionExclusion.create({ data: { organizationId: s.org.orgId, componentId: pilar.id, criterionId: k.id } })).rejects.toThrow(/integrity/);
  });
});

describe("Etapa 3: fotos de identificação do componente", () => {
  let s: S;
  let c: { id: string };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  beforeAll(async () => {
    s = await scenario("Foto");
    await selectProjectSystem(s.org.admin, s.project.id, { systemId: s.est.id });
    c = await createComponent(s.org.admin, s.project.id, { typeId: s.pil.id, name: "Pilar 01" });
  });

  it("anexa imagem com legenda e a exibe na ficha do componente", async () => {
    const p = await addPhoto(s.org.editor, c.id, { name: "pilar01.png", type: "image/png", data: png }, "Face norte");
    expect(p).toMatchObject({ fileName: "pilar01.png", mimeType: "image/png", caption: "Face norte", url: `/api/component-photos/${p.id}` });
    expect((await getComponent(s.org.viewer, c.id)).photos.map((x) => x.id)).toEqual([p.id]);
    const f = await getPhotoFile(s.org.viewer, p.id);
    expect(f.data.equals(png)).toBe(true);
  });

  it("aceita só imagens e respeita permissões e organização", async () => {
    expect((await err(addPhoto(s.org.editor, c.id, { name: "a.txt", type: "text/plain", data: Buffer.from("oi") }, null))).status).toBe(422);
    expect((await err(addPhoto(s.org.editor, c.id, { name: "falsa.png", type: "image/png", data: Buffer.from("não é png") }, null))).status).toBe(422);
    expect((await err(addPhoto(s.org.viewer, c.id, { name: "b.png", type: "image/png", data: png }, null))).status).toBe(403);
    const other = await makeOrg("FotoOutra");
    const [p] = await listPhotos(s.org.admin, c.id);
    expect((await err(getPhotoFile(other.admin, p.id))).status).toBe(404);
  });

  it("remover oculta a foto sem apagar o registro", async () => {
    const [p] = await listPhotos(s.org.admin, c.id);
    await setPhotoStatus(s.org.editor, p.id, "INACTIVE");
    expect(await listPhotos(s.org.admin, c.id)).toHaveLength(0);
    expect(await listPhotos(s.org.admin, c.id, true)).toHaveLength(1);
    expect(await db.componentPhoto.count({ where: { componentId: c.id } })).toBe(1);
  });

  it("componente inativo não recebe fotos", async () => {
    await deactivateComponent(s.org.admin, c.id);
    expect((await err(addPhoto(s.org.editor, c.id, { name: "c.png", type: "image/png", data: png }, null))).status).toBe(409);
  });
});

describe("Compatibilidade com os dados existentes", () => {
  it("componentes antigos (sem sistema do pavimento) continuam editáveis", async () => {
    const s = await scenario("Legado");
    await selectProjectSystem(s.org.admin, s.project.id, { systemId: s.hid.id });
    const c = await createComponent(s.org.admin, s.project.id, { typeId: s.tub.id, name: "Antigo", locationId: s.room.id });
    expect(c.locationSystemId).toBeNull();
    const u = await updateComponent(s.org.admin, c.id, { name: "Antigo editado", locationId: s.room.id });
    expect(u).toMatchObject({ name: "Antigo editado", locationSystemId: null, params: {} });
  });
});

describe("Nível das classificações (tabela de manifestações)", () => {
  it("aceita nível 1–4 para gravidade, risco e urgência e recusa nas demais dimensões", async () => {
    const { createClassification, updateClassification, listClassifications } = await import("@/server/services/manifestations");
    const org = await makeOrg("Nivel");
    const alta = await createClassification(org.admin, { code: "GRAV-ALTA", name: "Alta", kind: "SEVERITY", level: "3" });
    expect(alta.level).toBe(3);
    expect(fields(await err(createClassification(org.admin, { code: "ORIG-X", name: "Uso", kind: "ORIGIN", level: 2 }))).level).toBeTruthy();
    expect(fields(await err(createClassification(org.admin, { code: "URG-X", name: "Z", kind: "URGENCY", level: 5 }))).level).toBeTruthy();
    const sem = await createClassification(org.admin, { code: "GRAV-SEM", name: "Sem nível", kind: "SEVERITY" });
    expect(sem.level).toBeNull();
    expect((await updateClassification(org.admin, sem.id, { code: "GRAV-SEM", name: "Crítica", kind: "SEVERITY", level: 4 })).level).toBe(4);
    expect((await listClassifications(org.viewer)).map((c) => c.level).sort()).toEqual([3, 4]);
    await expect(db.technicalClassification.update({ where: { id: alta.id }, data: { kind: "ORIGIN" } })).rejects.toThrow();
  });
});
