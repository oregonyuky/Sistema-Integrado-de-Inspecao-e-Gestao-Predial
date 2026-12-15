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
import { createCriterion } from "@/server/services/criteria";
import { createOwnCriterion, excludeCriterion } from "@/server/services/component-tech";
import { createManifestation } from "@/server/services/manifestations";
import {
  createCampaign, createInstrument, generateRoute, getCampaign, getRecord, listCampaigns, listInstruments, listRecords, setCampaignStatus,
  setInstrumentStatus, updateCampaign, updateInstrument,
} from "@/server/services/campaigns";
import { campaignPackage, getFieldFile, listConflicts, resolveConflict, syncFile, syncOps } from "@/server/services/field-sync";
import type { Ctx } from "@/server/context";
import type { FieldOp, FileOp, SetOp } from "@/lib/field";
import { buildingPayload, clientPayload, err, floorPayload, makeOrg, projectPayload, resetData, roomPayload } from "./helpers";

beforeAll(async () => { await resetData(); });

const uid = () => crypto.randomUUID();
const jpeg = (n = 0) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, n)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60)]);
const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(60)]);
const now = () => new Date().toISOString();
const set = (kind: SetOp["kind"], id: string, changes: Record<string, unknown>, base: Record<string, unknown> | null = null, extra: Partial<SetOp> = {}): SetOp =>
  ({ opId: uid(), kind, at: now(), id, base, changes, ...extra });
const sync = async (ctx: Ctx, campaignId: string, ...ops: FieldOp[]) => (await syncOps(ctx, campaignId, { ops })).results;

async function scenario(name: string) {
  const org = await makeOrg(name);
  const client = await createClient(org.admin, clientPayload());
  const project = await createProject(org.admin, projectPayload(client.id));
  const b1 = await createBuilding(org.admin, project.id, buildingPayload("B1"));
  const b2 = await createBuilding(org.admin, project.id, buildingPayload("B2"));
  const f1 = await createLocation(org.admin, project.id, floorPayload(b1.id, "T", { name: "Térreo", floorOrder: 0 }));
  const f2 = await createLocation(org.admin, project.id, floorPayload(b1.id, "P1", { name: "1º pavimento", floorOrder: 1 }));
  const room = await createLocation(org.admin, project.id, { ...roomPayload(f1.id, "GAR", { name: "Garagem" }), buildingId: b1.id });
  const fb2 = await createLocation(org.admin, project.id, floorPayload(b2.id, "T", { name: "Térreo B2", floorOrder: 0 }));
  const ele = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "ELE", name: "Instalações elétricas" });
  const qd = await createCatalogItem(org.admin, { kind: "TYPE", parentId: ele.id, code: "QD", name: "Quadro de distribuição" });
  const hid = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "HID", name: "Hidrossanitário" });
  const bomba = await createCatalogItem(org.admin, { kind: "TYPE", parentId: hid.id, code: "BOMBA", name: "Bomba" });
  await selectProjectSystem(org.admin, project.id, { systemId: ele.id });
  await selectProjectSystem(org.admin, project.id, { systemId: hid.id });
  const kEstado = await createCriterion(org.admin, qd.id, { code: "ESTADO", label: "Estado geral", responseType: "PASS_FAIL" });
  const kTemp = await createCriterion(org.admin, qd.id, { code: "TEMP", label: "Temperatura", responseType: "NUMBER", unit: "°C", minValue: "0", maxValue: "90", required: false });
  const kEtiq = await createCriterion(org.admin, qd.id, { code: "ETIQ", label: "Identificação", responseType: "SINGLE_CHOICE", options: ["Legível", "Ausente"] });
  const kRuido = await createCriterion(org.admin, bomba.id, { code: "RUIDO", label: "Ruído anormal?", responseType: "YES_NO" });
  const qdGar = await createComponent(org.admin, project.id, { typeId: qd.id, name: "QD Garagem", locationId: room.id });
  const qdP1 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "QD 1º pav", locationId: f2.id });
  const qdB2 = await createComponent(org.admin, project.id, { typeId: qd.id, name: "QD Bloco 2", locationId: fb2.id });
  const pump = await createComponent(org.admin, project.id, { typeId: bomba.id, name: "Bomba 01", locationId: room.id });
  const own = await createOwnCriterion(org.admin, qdGar.id, { code: "PORTA", label: "Porta trancada?", responseType: "YES_NO" });
  await excludeCriterion(org.admin, qdP1.id, kEtiq.id, { reason: "Sem etiqueta prevista" });
  const manif = await createManifestation(org.admin, { code: "CORR", name: "Corrosão" });
  const camp = (o: Record<string, unknown> = {}) => ({
    title: "Inspeção predial 2026", scopeDescription: "Sistemas elétrico e hidráulico do bloco 1", plannedStart: "2026-12-01", plannedEnd: "2026-12-20",
    members: [{ userId: org.editor.userId, role: "LEAD" }], scopeAreas: [{ buildingId: b1.id }], scopeSystemIds: [ele.id, hid.id], ...o,
  });
  return { org, project, b1, b2, f1, f2, room, fb2, ele, hid, qd, bomba, kEstado, kTemp, kEtiq, kRuido, qdGar, qdP1, qdB2, pump, own, manif, camp };
}
type S = Awaited<ReturnType<typeof scenario>>;
async function ready(s: S, o: Record<string, unknown> = {}) {
  const c = await createCampaign(s.org.admin, s.project.id, s.camp(o));
  await generateRoute(s.org.admin, c.id);
  const pkg = await campaignPackage(s.org.editor, c.id);
  const rec = (componentId: string) => pkg.records.find((r) => r.componentId === componentId)!;
  return { c, pkg, rec };
}

describe("RF-032 campanha (ordem de inspeção)", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Camp"); });

  it("cria campanha com escopo, datas e responsáveis", async () => {
    const c = await createCampaign(s.org.editor, s.project.id, s.camp({ members: [{ userId: s.org.editor.userId, role: "LEAD" }, { userId: s.org.admin.userId, role: "INSPECTOR" }] }));
    expect(c).toMatchObject({ code: "CAMP-001", campaignStatus: "PLANNED", plannedStart: "2026-12-01", plannedEnd: "2026-12-20" });
    const d = await getCampaign(s.org.viewer, c.id);
    expect(d.members.map((m) => m.role)).toEqual(["LEAD", "INSPECTOR"]);
    expect(d.scopeAreas).toEqual([expect.objectContaining({ buildingId: s.b1.id, name: "Bloco B1" })]);
    expect(d.scopeSystems.map((x) => x.code)).toEqual(["HID", "ELE"]);
    expect((await listCampaigns(s.org.viewer, s.project.id)).map((x) => x.code)).toContain("CAMP-001");
  });
  it("exige coordenador, datas coerentes e sistemas selecionados no empreendimento; leitor não cria", async () => {
    const e1 = await err(createCampaign(s.org.editor, s.project.id, s.camp({ members: [{ userId: s.org.editor.userId, role: "INSPECTOR" }] })));
    expect(e1.status).toBe(422);
    const e2 = await err(createCampaign(s.org.editor, s.project.id, s.camp({ plannedEnd: "2026-11-01" })));
    expect((e2.details as { fields: Record<string, string> }).fields.plannedEnd).toBeTruthy();
    const outro = await createCatalogItem(s.org.admin, { kind: "SYSTEM", code: "GAS", name: "Gás" });
    expect((await err(createCampaign(s.org.editor, s.project.id, s.camp({ scopeSystemIds: [outro.id] })))).status).toBe(422);
    expect((await err(createCampaign(s.org.viewer, s.project.id, s.camp()))).status).toBe(403);
  });
  it("inicia, cancela com motivo, conclui e só o administrador reabre", async () => {
    const c = await createCampaign(s.org.editor, s.project.id, s.camp());
    await setCampaignStatus(s.org.editor, c.id, { action: "start" });
    expect((await err(setCampaignStatus(s.org.editor, c.id, { action: "cancel" }))).status).toBe(422);
    await setCampaignStatus(s.org.editor, c.id, { action: "complete" });
    expect((await err(setCampaignStatus(s.org.editor, c.id, { action: "reopen" }))).status).toBe(403);
    expect((await setCampaignStatus(s.org.admin, c.id, { action: "reopen" })).campaignStatus).toBe("IN_PROGRESS");
    expect((await setCampaignStatus(s.org.editor, c.id, { action: "cancel", reason: "Vistoria adiada pelo cliente" })).campaignStatus).toBe("CANCELLED");
    expect((await err(updateCampaign(s.org.editor, c.id, s.camp()))).status).toBe(409);
  });
});

describe("RF-033 roteiro e RF-034 navegação hierárquica", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Rota"); });

  it("gera o roteiro só com os componentes das áreas e sistemas do escopo, em ordem de percurso", async () => {
    const c = await createCampaign(s.org.editor, s.project.id, s.camp());
    expect((await getCampaign(s.org.editor, c.id)).route.toAdd).toBe(3);
    const r = await generateRoute(s.org.editor, c.id);
    expect(r).toMatchObject({ total: 3, added: 3 });
    const recs = await listRecords(s.org.viewer, c.id, {});
    // Bloco 1: térreo (garagem: bomba e quadro, por sistema) antes do 1º pavimento; o quadro do bloco 2 fica fora.
    expect(recs.map((x) => x.component.name)).toEqual(["Bomba 01", "QD Garagem", "QD 1º pav"]);
  });
  it("o pacote traz bloco, pavimento, ambiente e sistema de cada componente", async () => {
    const { pkg, rec } = await ready(s);
    expect(rec(s.qdGar.id).path).toMatchObject({ area: { kind: "BUILDING", id: s.b1.id, name: "Bloco B1" }, floor: { name: "Térreo" }, room: { name: "Garagem" }, system: { name: "Instalações elétricas" } });
    expect(rec(s.qdP1.id).path).toMatchObject({ floor: { name: "1º pavimento" }, room: null });
    expect(pkg.records).toHaveLength(3);
  });
  it("ao mudar o escopo, itens sem dados saem e itens com dados ficam guardados como fora do escopo", async () => {
    const { c, rec } = await ready(s);
    await sync(s.org.editor, c.id, set("record.set", rec(s.pump.id).id, { condition: "GOOD" }, rec(s.pump.id).fields));
    await updateCampaign(s.org.admin, c.id, s.camp({ scopeSystemIds: [s.ele.id], scopeAreas: [] }));
    expect((await getCampaign(s.org.admin, c.id)).route).toEqual({ toAdd: 1, toRemove: 1 });
    expect(await generateRoute(s.org.admin, c.id)).toMatchObject({ total: 3, added: 1, removed: 0, outOfScope: 1 });
    const all = await listRecords(s.org.admin, c.id, { scope: "all" });
    expect(all.find((x) => x.component.id === s.pump.id)).toMatchObject({ inScope: false, condition: "GOOD" });
    expect(all.find((x) => x.component.id === s.qdB2.id)?.inScope).toBe(true);
  });
});

describe("RF-035 a RF-037, RF-046, RF-047: registros por componente e campanha", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Reg"); });

  it("apresenta os critérios do tipo (sem os dispensados) e os próprios do componente", async () => {
    const { rec } = await ready(s);
    expect(rec(s.qdGar.id).criteria.map((k) => k.code)).toEqual(["ESTADO", "TEMP", "ETIQ", "PORTA"]);
    expect(rec(s.qdP1.id).criteria.map((k) => k.code)).toEqual(["ESTADO", "TEMP"]);
    expect(rec(s.pump.id).criteria.map((k) => k.code)).toEqual(["RUIDO"]);
  });
  it("guarda respostas por componente e campanha, validando o tipo de resposta", async () => {
    const a = await ready(s);
    const b = await ready(s);
    const rA = a.rec(s.qdGar.id).id, rB = b.rec(s.qdGar.id).id;
    const ans = (recordId: string, criterionId: string | null, changes: Record<string, unknown>, own = false) =>
      set("answer.set", `${recordId}:${criterionId}`, changes, null, { recordId, criterionId: own ? null : criterionId, ownCriterionId: own ? criterionId : null });
    const res = await sync(s.org.editor, a.c.id,
      ans(rA, s.kEstado.id, { value: "PASS" }), ans(rA, s.kTemp.id, { value: "41,5" }), ans(rA, s.own.id, { value: true }, true),
      ans(rA, s.kTemp.id + "x", { value: 1 }), ans(rA, s.kRuido.id, { value: true }), ans(rA, s.kEtiq.id, { value: "Rasgada" }));
    expect(res.map((x) => x.result)).toEqual(["APPLIED", "APPLIED", "APPLIED", "REJECTED", "REJECTED", "REJECTED"]);
    await sync(s.org.editor, b.c.id, ans(rB, s.kEstado.id, { value: "FAIL" }));
    const ra = await getRecord(s.org.viewer, rA);
    expect(ra.answers.map((x) => [x.code, x.value])).toEqual([["ESTADO", "PASS"], ["PORTA", true], ["TEMP", 41.5]]);
    expect((await getRecord(s.org.viewer, rB)).answers.map((x) => x.value)).toEqual(["FAIL"]);
  });
  it("critério não aplicável exige justificativa (RF-047)", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.qdGar.id).id;
    const op = (ch: Record<string, unknown>) => set("answer.set", `${r}:t`, ch, null, { recordId: r, criterionId: s.kTemp.id });
    expect((await sync(s.org.editor, c.id, op({ notApplicable: true })))[0]).toMatchObject({ result: "REJECTED", message: expect.stringMatching(/Justifique/) });
    expect((await sync(s.org.editor, c.id, op({ notApplicable: true, naJustification: "Quadro desligado" })))[0].result).toBe("APPLIED");
  });
  it("condição observada é separada da cobertura (RF-036); parcial exige partes e limitações (RF-046)", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.qdP1.id);
    const [x1] = await sync(s.org.editor, c.id, set("record.set", r.id, { condition: "POOR", conditionNotes: "Oxidação na porta" }, r.fields));
    expect(x1.result).toBe("APPLIED");
    expect(await getRecord(s.org.viewer, r.id)).toMatchObject({ coverage: "PENDING", condition: "POOR" });
    const [x2] = await sync(s.org.editor, c.id, set("record.set", r.id, { coverage: "PARTIAL", evaluatedParts: "Porta e barramentos" }, { coverage: "PENDING", evaluatedParts: null }));
    expect(x2).toMatchObject({ result: "REJECTED", message: expect.stringMatching(/não foi avaliado/) });
    const [x3] = await sync(s.org.editor, c.id, set("record.set", r.id, { coverage: "PARTIAL", evaluatedParts: "Porta e barramentos", coverageLimitations: "Disjuntores energizados, sem abertura" }, { coverage: "PENDING", evaluatedParts: null, coverageLimitations: null }));
    expect(x3.result).toBe("APPLIED");
    const sum = (await getCampaign(s.org.viewer, c.id)).summary;
    expect(sum.byCoverage.PARTIAL).toBe(1);
    expect(sum.partial[0]).toMatchObject({ name: "QD 1º pav", limitations: "Disjuntores energizados, sem abertura" });
    // o banco também recusa parcial sem limitações
    await expect(db.inspectionRecord.update({ where: { id: r.id }, data: { coverageLimitations: null } })).rejects.toThrow(/inspection_records_partial/);
  });
  it("registra duas ocorrências distintas no mesmo registro de inspeção (RF-037), com manifestação e coordenadas (RF-040)", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.pump.id).id;
    const o1 = uid(), o2 = uid();
    const res = await sync(s.org.editor, c.id,
      set("occurrence.set", o1, { title: "Corrosão na base", manifestationId: s.manif.id, latitude: -23.55, longitude: -46.63, gpsAccuracyM: 8 }, null, { recordId: r }),
      set("occurrence.set", o2, { title: "Vazamento no selo", locationDetail: "Lado da sucção" }, null, { recordId: r }),
      set("occurrence.set", uid(), { title: "x", latitude: 120, longitude: 0 }, null, { recordId: r }),
      set("occurrence.set", uid(), { title: " " }, null, { recordId: r }));
    expect(res.map((x) => x.result)).toEqual(["APPLIED", "APPLIED", "REJECTED", "REJECTED"]);
    const d = await getRecord(s.org.viewer, r);
    expect(d.occurrences.map((o) => o.title)).toEqual(["Corrosão na base", "Vazamento no selo"]);
    expect(d.occurrences[0]).toMatchObject({ manifestation: { name: "Corrosão" }, latitude: -23.55, longitude: -46.63, gpsAccuracyM: 8 });
  });
});

describe("RF-038 a RF-044: fotos, anotações, áudio, medidas, instrumentos e condições ambientais", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Arq"); });

  it("vincula fotos ao registro e à ocorrência; recusa arquivo que não é imagem (RF-038)", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.qdGar.id).id, occ = uid(), ph = uid();
    await sync(s.org.editor, c.id, set("occurrence.set", occ, { title: "Fissura na caixa" }, null, { recordId: r }));
    const op: FileOp = { opId: uid(), kind: "photo.add", at: now(), id: ph, recordId: r, occurrenceId: occ, fileName: "IMG_001.jpg", mimeType: "image/jpeg", caption: "Vista geral", latitude: -23.5, longitude: -46.6 };
    expect(await syncFile(s.org.editor, c.id, op, { data: jpeg() })).toMatchObject({ result: "APPLIED" });
    expect((await syncFile(s.org.editor, c.id, { ...op, opId: uid(), id: uid() }, { data: Buffer.from("não sou uma imagem, sou texto") })).result).toBe("REJECTED");
    const d = await getRecord(s.org.viewer, r);
    expect(d.photos).toEqual([expect.objectContaining({ id: ph, occurrenceId: occ, caption: "Vista geral", fileName: "IMG_001.jpg", latitude: -23.5 })]);
  });
  it("anota a foto preservando o original intacto (RF-039)", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.qdGar.id).id, ph = uid();
    const original = jpeg(7);
    await syncFile(s.org.editor, c.id, { opId: uid(), kind: "photo.add", at: now(), id: ph, recordId: r, fileName: "f.jpg", mimeType: "image/jpeg" }, { data: original });
    const an = uid();
    const res = await syncFile(s.org.editor, c.id, { opId: uid(), kind: "annotation.add", at: now(), id: an, photoId: ph, fileName: "anotada.png", mimeType: "image/png", shapes: [{ t: "arrow", x1: 1, y1: 2, x2: 30, y2: 40, color: "#e11" }] }, { data: png });
    expect(res.result).toBe("APPLIED");
    const d = await getRecord(s.org.viewer, r);
    const p = d.photos.find((x) => x.id === ph)!;
    expect(p.annotation?.id).toBe(an);
    expect((await getFieldFile(s.org.viewer, "photo", ph)).data.equals(original)).toBe(true);
    expect((await getFieldFile(s.org.viewer, "annotation", an)).data.equals(png)).toBe(true);
    await expect(db.fieldPhoto.update({ where: { id: ph }, data: { storageKey: "outro" } })).rejects.toThrow(/storage_key não pode ser alterado/);
    await expect(db.fieldPhoto.delete({ where: { id: ph } })).rejects.toThrow(/não são apagados/);
  });
  it("grava áudio com transcrição revisável (RF-041)", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.pump.id).id, au = uid();
    expect((await syncFile(s.org.editor, c.id, { opId: uid(), kind: "audio.add", at: now(), id: au, recordId: r, fileName: "obs.webm", mimeType: "audio/webm", durationSec: 12.4 }, { data: webm })).result).toBe("APPLIED");
    const [x1] = await sync(s.org.editor, c.id, set("audio.set", au, { transcriptStatus: "REVIEWED" }, { transcriptStatus: "NONE" }));
    expect(x1.result).toBe("REJECTED");
    await sync(s.org.editor, c.id, set("audio.set", au, { transcript: "Bomba com ruído na partida", transcriptStatus: "REVIEWED" }, { transcript: null, transcriptStatus: "NONE" }));
    let a = (await getRecord(s.org.viewer, r)).audios[0];
    expect(a).toMatchObject({ transcriptStatus: "REVIEWED", reviewedBy: "Arq EDITOR", durationSec: 12.4 });
    await sync(s.org.admin, c.id, set("audio.set", au, { transcript: "Bomba com ruído forte na partida" }, { transcript: "Bomba com ruído na partida" }));
    a = (await getRecord(s.org.viewer, r)).audios[0];
    expect(a).toMatchObject({ transcriptStatus: "DRAFT", reviewedBy: null });
  });
  it("mede com valor, unidade, método, local e instrumento (RF-042/RF-043)", async () => {
    const { c, rec } = await ready(s);
    const ins = await createInstrument(s.org.editor, { code: "term-01", name: "Termovisor", serialNumber: "TV123", calibratedOn: "2026-01-10", calibrationDueOn: "2026-06-10" });
    expect(ins).toMatchObject({ code: "TERM-01", calibrationExpired: true });
    expect((await err(createInstrument(s.org.editor, { code: "TERM-01", name: "x" }))).status).toBe(409);
    await updateInstrument(s.org.editor, ins.id, { code: "TERM-01", name: "Termovisor FLIR", calibrationDueOn: "2027-06-10", calibratedOn: "2026-06-10" });
    const r = rec(s.qdGar.id).id, m = uid();
    const ok = set("measurement.set", m, { quantity: "Temperatura no barramento", value: "48,2", unit: "°C", method: "Termografia", locationDetail: "Barramento da fase R", instrumentId: ins.id, measuredAt: now() }, null, { recordId: r });
    const bad = set("measurement.set", uid(), { quantity: "Temperatura", value: "48", unit: "°C", locationDetail: "Fase S", measuredAt: now() }, null, { recordId: r });
    expect((await sync(s.org.editor, c.id, ok, bad)).map((x) => x.result)).toEqual(["APPLIED", "REJECTED"]);
    const d = await getRecord(s.org.viewer, r);
    expect(d.measurements[0]).toMatchObject({ value: 48.2, unit: "°C", method: "Termografia", locationDetail: "Barramento da fase R", instrument: { code: "TERM-01", name: "Termovisor FLIR" } });
    await setInstrumentStatus(s.org.editor, ins.id, "INACTIVE");
    expect((await listInstruments(s.org.viewer, {})).find((x) => x.id === ins.id)).toBeUndefined();
  });
  it("registra condições ambientais da vistoria (RF-044)", async () => {
    const { c } = await ready(s);
    const res = await sync(s.org.editor, c.id,
      set("env.set", uid(), { observedAt: now(), weather: "AFTER_RAIN", temperatureC: 24.5, humidityPct: 88, recentRain: true, notes: "Chuva forte na noite anterior" }),
      set("env.set", uid(), { observedAt: now(), weather: "CLEAR", humidityPct: 140 }));
    expect(res.map((x) => x.result)).toEqual(["APPLIED", "REJECTED"]);
    expect((await getCampaign(s.org.viewer, c.id)).environment[0]).toMatchObject({ weather: "AFTER_RAIN", temperatureC: 24.5, humidityPct: 88, recentRain: true, createdBy: "Arq EDITOR" });
  });
});

describe("RF-045 limitações de acesso e RF-051 progresso", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Lim"); });

  it("local inacessível exige justificativa e entra no resumo, com os componentes afetados", async () => {
    const { c, rec } = await ready(s);
    const lim = uid();
    expect((await sync(s.org.editor, c.id, set("limitation.set", lim, { justification: "" }, null, { target: { locationId: s.room.id } })))[0].result).toBe("REJECTED");
    expect((await sync(s.org.editor, c.id, set("limitation.set", lim, { justification: "Garagem trancada, sem chave com o zelador" }, null, { target: { locationId: s.room.id } })))[0].result).toBe("APPLIED");
    const d = await getCampaign(s.org.viewer, c.id);
    expect(d.summary.accessLimitations).toEqual([expect.objectContaining({ area: "Bloco B1 › Térreo › Garagem", justification: "Garagem trancada, sem chave com o zelador", affected: 2 })]);
    expect(d.summary.byCoverage).toMatchObject({ INACCESSIBLE: 2, PENDING: 1 });
    expect(await getRecord(s.org.viewer, rec(s.pump.id).id)).toMatchObject({ coverage: "INACCESSIBLE", fromAccessLimitation: true });
    // liberado depois: os itens voltam a pendentes
    await sync(s.org.editor, c.id, set("limitation.set", lim, { status: "INACTIVE" }, { status: "ACTIVE" }));
    expect((await getCampaign(s.org.viewer, c.id)).summary.byCoverage).toMatchObject({ INACCESSIBLE: 0, PENDING: 3 });
  });
  it("o progresso distingue pendentes, vistoriados, parciais, inacessíveis e não aplicáveis", async () => {
    const { c, rec } = await ready(s);
    const r1 = rec(s.qdGar.id), r2 = rec(s.qdP1.id), r3 = rec(s.pump.id);
    await sync(s.org.editor, c.id,
      set("record.set", r1.id, { coverage: "COMPLETE", condition: "GOOD" }, r1.fields),
      set("record.set", r2.id, { coverage: "NOT_APPLICABLE", coverageJustification: "Quadro desativado em 2024" }, r2.fields));
    const { summary } = await getCampaign(s.org.viewer, c.id);
    expect(summary).toMatchObject({ total: 3, done: 2, byCoverage: { PENDING: 1, COMPLETE: 1, PARTIAL: 0, INACCESSIBLE: 0, NOT_APPLICABLE: 1 } });
    expect(summary.notApplicable[0]).toMatchObject({ name: "QD 1º pav", justification: "Quadro desativado em 2024" });
    expect(r3.fields.coverage).toBe("PENDING");
  });
});

describe("RF-048 a RF-050, RF-052, RF-053: salvamento, sincronização, autoria e horários", () => {
  let s: S;
  beforeAll(async () => { s = await scenario("Sync"); });

  it("reenviar a mesma operação ou o mesmo arquivo não duplica nada", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.pump.id).id;
    const op = set("occurrence.set", uid(), { title: "Ruído" }, null, { recordId: r });
    expect((await sync(s.org.editor, c.id, op))[0].result).toBe("APPLIED");
    expect((await sync(s.org.editor, c.id, op))[0].result).toBe("DUPLICATE");
    const f: FileOp = { opId: uid(), kind: "photo.add", at: now(), id: uid(), recordId: r, fileName: "a.jpg", mimeType: "image/jpeg" };
    expect((await syncFile(s.org.editor, c.id, f, { data: jpeg() })).result).toBe("APPLIED");
    expect((await syncFile(s.org.editor, c.id, f, { data: jpeg() })).result).toBe("DUPLICATE");
    expect((await syncFile(s.org.editor, c.id, { ...f, opId: uid() }, { data: jpeg() })).result).toBe("DUPLICATE"); // retomada após perder a resposta
    expect(await db.fieldOccurrence.count({ where: { recordId: r } })).toBe(1);
    expect(await db.fieldPhoto.count({ where: { recordId: r } })).toBe(1);
  });
  it("aplica campos sem conflito e sinaliza o campo alterado nos dois lados; a resolução aplica o valor escolhido", async () => {
    const { c, rec } = await ready(s, { members: [{ userId: s.org.editor.userId, role: "LEAD" }, { userId: s.org.admin.userId, role: "INSPECTOR" }] });
    const r = rec(s.qdGar.id);
    // Dois aparelhos partem da mesma cópia.
    const a = await sync(s.org.admin, c.id, set("record.set", r.id, { condition: "FAIR" }, r.fields));
    const b = await sync(s.org.editor, c.id, set("record.set", r.id, { condition: "CRITICAL", conditionNotes: "Aquecimento no disjuntor geral" }, r.fields));
    expect(a[0].result).toBe("APPLIED");
    expect(b[0]).toMatchObject({ result: "CONFLICT", conflictFields: ["condition"] });
    expect(await getRecord(s.org.viewer, r.id)).toMatchObject({ condition: "FAIR", conditionNotes: "Aquecimento no disjuntor geral" });
    const [k] = await listConflicts(s.org.viewer, c.id);
    expect(k).toMatchObject({ entityType: "record", fields: [{ field: "condition", server: "FAIR", client: "CRITICAL" }], submittedBy: "Sync EDITOR" });
    expect((await err(resolveConflict(s.org.viewer, k.id, { choice: "CLIENT" }))).status).toBe(403);
    await resolveConflict(s.org.editor, k.id, { choice: "CLIENT" });
    expect((await getRecord(s.org.viewer, r.id)).condition).toBe("CRITICAL");
    expect(await listConflicts(s.org.viewer, c.id)).toHaveLength(0);
    expect((await err(resolveConflict(s.org.editor, k.id, { choice: "SERVER" }))).status).toBe(409);
  });
  it("identifica autor e horários (servidor e aparelho) de cada registro", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.qdP1.id);
    const at = "2026-12-10T13:45:00.000Z";
    await sync(s.org.editor, c.id, { ...set("record.set", r.id, { coverage: "COMPLETE" }, r.fields), at });
    const d = await getRecord(s.org.viewer, r.id);
    expect(d.updated).toMatchObject({ by: "Sync EDITOR", deviceAt: at });
    expect(Date.parse(d.updated.at)).toBeGreaterThan(Date.parse(at));
    expect(d.created.by).toBe("Sync ADMIN"); // quem gerou o roteiro
    const log = await db.syncOperation.findMany({ where: { campaignId: c.id } });
    expect(log.every((o) => o.userId === s.org.editor.userId)).toBe(true);
  });
  it("só a equipe registra; leitor não; campanha encerrada recusa dados; outra organização não vê", async () => {
    const { c, rec } = await ready(s);
    const r = rec(s.qdP1.id);
    expect((await err(syncOps(s.org.viewer, c.id, { ops: [] }))).status).toBe(403);
    const other = await makeOrg("Intrusa");
    expect((await err(syncOps(other.admin, c.id, { ops: [] }))).status).toBe(404);
    expect((await err(campaignPackage(other.admin, c.id))).status).toBe(404);
    const c2 = await createCampaign(s.org.admin, s.project.id, s.camp({ members: [{ userId: s.org.admin.userId, role: "LEAD" }] }));
    expect((await err(syncOps(s.org.editor, c2.id, { ops: [] }))).status).toBe(403);
    await setCampaignStatus(s.org.admin, c.id, { action: "complete" });
    const [x] = await sync(s.org.editor, c.id, set("record.set", r.id, { coverage: "COMPLETE" }, r.fields));
    expect(x).toMatchObject({ result: "REJECTED", message: expect.stringMatching(/concluída/) });
  });
  it("a primeira sincronização coloca a campanha em andamento", async () => {
    const { c, rec } = await ready(s);
    expect((await getCampaign(s.org.viewer, c.id)).campaignStatus).toBe("PLANNED");
    await sync(s.org.editor, c.id, set("record.set", rec(s.pump.id).id, { condition: "GOOD" }, rec(s.pump.id).fields));
    expect((await getCampaign(s.org.viewer, c.id)).campaignStatus).toBe("IN_PROGRESS");
  });
  it("o banco recusa resposta a critério de outro tipo de componente", async () => {
    const { rec } = await ready(s);
    await expect(db.criterionAnswer.create({ data: {
      organizationId: s.org.orgId, recordId: rec(s.pump.id).id, criterionId: s.kEstado.id, criterionCode: "ESTADO", criterionLabel: "x", createdById: s.org.admin.userId, updatedById: s.org.admin.userId,
    } })).rejects.toThrow(/não pertence ao componente/);
  });
});
