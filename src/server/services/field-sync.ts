import crypto from "node:crypto";
import path from "node:path";
import { Prisma, type InspectionCampaign } from "@prisma/client";
import { db, type Tx } from "../db";
import type { Ctx } from "../context";
import { AppError, conflict, invalid, notFound } from "../errors";
import { audit } from "../audit";
import { conflictResolveSchema } from "../validation";
import { ts } from "../serializers";
import { readFile, removeFile, safeFileName, saveFile, MAX_ATTACHMENT_BYTES } from "../storage";
import {
  ENTITY_FIELDS, answerProblems, audioProblems, envProblems, isFileOp, limitationProblems, measurementProblems, occurrenceProblems, recordProblems, sameValue,
  type CriterionDef, type EntityKind, type FieldOp, type Fields, type FileOp, type OpResult, type Problems, type SetOp,
} from "@/lib/field";
import { ensureUuid } from "./common";
import { isOpenCampaign, loadCampaign, num, requireFieldWriter, userNames } from "./campaigns";
import { loadGeometry, type Geometry } from "./field-geometry";

/**
 * MOD-04 — RF-049 (modo offline) e RF-050 (sincronização).
 * O aparelho baixa um "pacote" da campanha, registra tudo localmente e envia operações.
 * - Cada operação tem um opId único: reenviar a mesma operação não duplica nada.
 * - Cada alteração leva os valores que o aparelho tinha do servidor (base). Campo que mudou no servidor
 *   e no aparelho vira conflito sinalizado; os demais campos são aplicados.
 * - Os arquivos (fotos, anotações, áudios) vão um por vez; uma interrupção é retomada do ponto em que parou.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

// ───────────── serialização dos campos editáveis (a mesma usada no pacote e na comparação) ─────────────

const s = (v: string | null | undefined) => v ?? null;
const t = (d: Date | null | undefined) => (d ? d.toISOString() : null);

type RecordRow = Prisma.InspectionRecordGetPayload<object>;
type AnswerRow = Prisma.CriterionAnswerGetPayload<object>;
type OccRow = Prisma.FieldOccurrenceGetPayload<object>;
type MeasRow = Prisma.FieldMeasurementGetPayload<object>;
type PhotoRow = Prisma.FieldPhotoGetPayload<object>;
type AudioRow = Prisma.FieldAudioGetPayload<object>;
type EnvRow = Prisma.EnvironmentReadingGetPayload<object>;
type LimRow = Prisma.AccessLimitationGetPayload<object>;

export const fieldsOf = {
  record: (r: RecordRow) => ({ coverage: r.coverage, coverageJustification: s(r.coverageJustification), evaluatedParts: s(r.evaluatedParts), coverageLimitations: s(r.coverageLimitations), condition: r.condition ?? null, conditionNotes: s(r.conditionNotes) }),
  answer: (a: AnswerRow) => ({ value: (a.value as unknown) ?? null, notApplicable: a.notApplicable, naJustification: s(a.naJustification), notes: s(a.notes) }),
  occurrence: (o: OccRow) => ({ title: o.title, description: s(o.description), manifestationId: s(o.manifestationId), manifestationText: s(o.manifestationText), locationDetail: s(o.locationDetail),
    extentValue: num(o.extentValue), extentUnit: s(o.extentUnit), extentDescription: s(o.extentDescription), intensity: o.intensity ?? null, distribution: o.distribution ?? null, latitude: num(o.latitude), longitude: num(o.longitude), gpsAccuracyM: num(o.gpsAccuracyM), status: o.status }),
  measurement: (m: MeasRow) => ({ occurrenceId: s(m.occurrenceId), quantity: m.quantity, value: num(m.value), unit: m.unit, method: m.method, locationDetail: m.locationDetail, instrumentId: s(m.instrumentId), measuredAt: t(m.measuredAt), notes: s(m.notes), latitude: num(m.latitude), longitude: num(m.longitude), gpsAccuracyM: num(m.gpsAccuracyM), status: m.status }),
  photo: (p: PhotoRow) => ({ caption: s(p.caption), occurrenceId: s(p.occurrenceId), status: p.status }),
  audio: (a: AudioRow) => ({ transcript: s(a.transcript), transcriptStatus: a.transcriptStatus, occurrenceId: s(a.occurrenceId), status: a.status }),
  env: (e: EnvRow) => ({ observedAt: t(e.observedAt), weather: e.weather, temperatureC: num(e.temperatureC), humidityPct: num(e.humidityPct), recentRain: e.recentRain ?? null, notes: s(e.notes), status: e.status }),
  limitation: (l: LimRow) => ({ justification: l.justification, status: l.status }),
};

// ───────────── normalização do que chega do aparelho ─────────────

const txt = (v: unknown) => (v === null || v === undefined ? null : String(v).trim() || null);
const nbr = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const iso = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? "invalid" : d.toISOString();
};
const NUMERIC = new Set(["latitude", "longitude", "gpsAccuracyM", "temperatureC", "humidityPct", "value", "extentValue"]);
const TIMES = new Set(["measuredAt", "observedAt"]);

function normalize(kind: EntityKind, raw: Fields | null | undefined, crit?: CriterionDef): Fields {
  const out: Fields = {};
  if (!raw || typeof raw !== "object") return out;
  for (const f of ENTITY_FIELDS[kind] as readonly string[]) {
    if (!(f in raw)) continue;
    const v = raw[f];
    if (kind === "answer" && f === "value") out[f] = answerValue(crit, v);
    else if (f === "notApplicable") out[f] = v === true;
    else if (f === "recentRain") out[f] = v === true ? true : v === false ? false : null;
    else if (NUMERIC.has(f)) out[f] = nbr(v);
    else if (TIMES.has(f)) out[f] = iso(v);
    else out[f] = txt(v);
  }
  return out;
}

function answerValue(c: CriterionDef | undefined, v: unknown) {
  if (v === null || v === undefined || v === "") return null;
  switch (c?.responseType) {
    case "NUMBER": return nbr(v);
    case "YES_NO": return v === true || v === "true" ? true : v === false || v === "false" ? false : String(v);
    default: return typeof v === "string" ? v.trim() || null : v;
  }
}

const firstProblem = (p: Problems) => Object.values(p)[0];
const statusProblem = (f: Fields): Problems => (f.status !== undefined && f.status !== "ACTIVE" && f.status !== "INACTIVE" ? { status: "Situação inválida." } : {});

// ───────────── pacote para uso sem conexão (RF-049) ─────────────

async function criteriaFor(ctx: Ctx, comps: { id: string; typeId: string }[]) {
  const org = ctx.organizationId;
  const typeIds = [...new Set(comps.map((c) => c.typeId))];
  const compIds = comps.map((c) => c.id);
  const [typeCrit, exclusions, own] = await Promise.all([
    db.inspectionCriterion.findMany({ where: { organizationId: org, typeId: { in: typeIds }, status: "ACTIVE" }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] }),
    db.componentCriterionExclusion.findMany({ where: { organizationId: org, componentId: { in: compIds } } }),
    db.componentCriterion.findMany({ where: { organizationId: org, componentId: { in: compIds }, status: "ACTIVE" }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] }),
  ]);
  const ex = new Set(exclusions.map((e) => `${e.componentId}:${e.criterionId}`));
  const def = (k: (typeof typeCrit)[number] | (typeof own)[number], kind: "TYPE" | "OWN"): CriterionDef => ({
    key: `${kind === "TYPE" ? "t" : "o"}:${k.id}`, kind, id: k.id, code: k.code, label: k.label, description: k.description, responseType: k.responseType,
    required: k.required, unit: k.unit, minValue: num(k.minValue), maxValue: num(k.maxValue), options: k.options,
  });
  const map = new Map<string, CriterionDef[]>();
  for (const c of comps)
    map.set(c.id, [
      ...typeCrit.filter((k) => k.typeId === c.typeId && !ex.has(`${c.id}:${k.id}`)).map((k) => def(k, "TYPE")),
      ...own.filter((k) => k.componentId === c.id).map((k) => def(k, "OWN")),
    ]);
  return map;
}

export async function campaignPackage(ctx: Ctx, campaignId: string) {
  const c = await loadCampaign(ctx, campaignId);
  const org = ctx.organizationId;
  const geo = await loadGeometry(ctx, c.projectId);
  const [project, me, members, records, manifestations, instruments, envs, lims, conflicts] = await Promise.all([
    db.project.findFirst({ where: { id: c.projectId }, select: { id: true, code: true, name: true } }),
    db.user.findFirst({ where: { id: ctx.userId }, select: { id: true, name: true } }),
    db.campaignMember.findMany({ where: { campaignId }, include: { user: { select: { name: true } } } }),
    db.inspectionRecord.findMany({
      where: { campaignId }, orderBy: { sequence: "asc" },
      include: {
        component: { select: { id: true, publicCode: true, name: true, tag: true, typeId: true, locationId: true } },
        answers: true,
        occurrences: { where: { status: "ACTIVE" } },
        measurements: { where: { status: "ACTIVE" } },
        photos: { where: { status: "ACTIVE" }, include: { annotations: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 1 } } },
        audios: { where: { status: "ACTIVE" } },
      },
    }),
    db.manifestation.findMany({ where: { organizationId: org, status: "ACTIVE" }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
    db.instrument.findMany({ where: { organizationId: org, status: "ACTIVE" }, orderBy: { code: "asc" } }),
    db.environmentReading.findMany({ where: { campaignId, status: "ACTIVE" }, orderBy: { observedAt: "asc" } }),
    db.accessLimitation.findMany({ where: { campaignId, status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
    db.syncConflict.findMany({ where: { campaignId, status: "OPEN" }, orderBy: { createdAt: "asc" } }),
  ]);
  const crit = await criteriaFor(ctx, records.map((r) => r.component));
  const ids = [
    ...records.flatMap((r) => [r.updatedById, ...r.answers.map((a) => a.updatedById), ...r.occurrences.flatMap((o) => [o.createdById, o.updatedById]),
      ...r.measurements.map((m) => m.createdById), ...r.photos.map((p) => p.createdById), ...r.audios.map((a) => a.createdById)]),
    ...envs.map((e) => e.createdById), ...lims.map((l) => l.createdById), ...conflicts.map((k) => k.submittedById),
  ];
  const names = await userNames(ids);
  const who = (id: string) => names.get(id) ?? null;
  const today = new Date().toISOString().slice(0, 10);
  const canWrite = await requireFieldWriter(ctx, c).then(() => true, () => false);

  return {
    format: 1, serverTime: new Date().toISOString(), me: { id: ctx.userId, name: me?.name ?? "" },
    campaign: {
      id: c.id, code: c.code, title: c.title, scopeDescription: c.scopeDescription, plannedStart: c.plannedStart.toISOString().slice(0, 10),
      plannedEnd: c.plannedEnd.toISOString().slice(0, 10), campaignStatus: c.campaignStatus, projectId: c.projectId, projectName: project?.name ?? "",
      canWrite: canWrite && isOpenCampaign(c),
    },
    members: members.map((m) => ({ userId: m.userId, name: m.user.name, role: m.role })),
    records: records.map((r) => {
      const p = geo.pathOf(r.component.locationId, r.component.typeId);
      return {
        id: r.id, sequence: r.sequence, inScope: r.inScope, componentId: r.component.id, publicCode: r.component.publicCode, name: r.component.name, tag: r.component.tag,
        path: {
          area: p.area ? { kind: p.area.kind, id: p.area.id, name: p.area.name } : null,
          floor: p.floor ? { id: p.floor.id, name: p.floor.name } : null,
          room: p.room ? { id: p.room.id, name: p.room.name } : null,
          system: p.system ? { id: p.system.id, name: p.system.name } : null, type: p.type?.name ?? null,
          buildingId: p.buildingId, chainIds: p.chainIds,
        },
        fields: fieldsOf.record(r), fromAccessLimitation: r.accessLimitationId, criteria: crit.get(r.component.id) ?? [],
        updatedBy: r.version > 1 ? who(r.updatedById) : null, updatedAt: r.version > 1 ? ts(r.updatedAt) : null,
      };
    }),
    answers: records.flatMap((r) => r.answers.map((a) => ({
      key: `${r.id}:${a.criterionId ? `t:${a.criterionId}` : `o:${a.ownCriterionId}`}`, recordId: r.id, fields: fieldsOf.answer(a), updatedBy: who(a.updatedById), updatedAt: ts(a.updatedAt),
    }))),
    occurrences: records.flatMap((r) => r.occurrences.map((o) => ({ id: o.id, publicCode: o.publicCode, recordId: r.id, fields: fieldsOf.occurrence(o), createdBy: who(o.createdById), createdAt: ts(o.createdAt), updatedBy: who(o.updatedById), updatedAt: ts(o.updatedAt) }))),
    measurements: records.flatMap((r) => r.measurements.map((m) => ({ id: m.id, recordId: r.id, fields: fieldsOf.measurement(m), createdBy: who(m.createdById), createdAt: ts(m.createdAt) }))),
    photos: records.flatMap((r) => r.photos.map((p) => ({
      id: p.id, recordId: r.id, fields: fieldsOf.photo(p), url: `/api/field-files/photo/${p.id}`,
      annotationUrl: p.annotations[0] ? `/api/field-files/annotation/${p.annotations[0].id}` : null, latitude: num(p.latitude), longitude: num(p.longitude),
      createdBy: who(p.createdById), createdAt: ts(p.createdAt),
    }))),
    audios: records.flatMap((r) => r.audios.map((a) => ({ id: a.id, recordId: r.id, fields: fieldsOf.audio(a), url: `/api/field-files/audio/${a.id}`, durationSec: num(a.durationSec), createdBy: who(a.createdById), createdAt: ts(a.createdAt) }))),
    env: envs.map((e) => ({ id: e.id, fields: fieldsOf.env(e), createdBy: who(e.createdById), createdAt: ts(e.createdAt) })),
    limitations: lims.map((l) => ({ id: l.id, buildingId: l.buildingId, locationId: l.locationId, areaName: geo.areaName(l), fields: fieldsOf.limitation(l), createdBy: who(l.createdById), createdAt: ts(l.createdAt) })),
    manifestations,
    instruments: instruments.map((i) => ({ id: i.id, code: i.code, name: i.name, calibrationDueOn: i.calibrationDueOn?.toISOString().slice(0, 10) ?? null, calibrationExpired: !!i.calibrationDueOn && i.calibrationDueOn.toISOString().slice(0, 10) < today })),
    conflicts: conflicts.map((k) => ({ id: k.id, entityType: k.entityType, entityId: k.entityId, fields: k.fields, submittedBy: who(k.submittedById), createdAt: ts(k.createdAt) })),
  };
}
export type CampaignPackage = Awaited<ReturnType<typeof campaignPackage>>;

// ───────────── aplicação das operações (RF-050) ─────────────

type Applied = { result: "APPLIED" | "CONFLICT" | "REJECTED"; entityId?: string; message?: string; conflictFields?: string[] };
class Reject extends Error {}
const reject = (msg: string): never => { throw new Reject(msg); };

async function lockRow(tx: Tx, table: string, id: string) {
  await tx.$executeRawUnsafe(`SELECT 1 FROM "${table}" WHERE "id" = $1::uuid FOR UPDATE`, id);
}

async function loadRecordInCampaign(tx: Tx, c: InspectionCampaign, recordId: unknown) {
  if (!isUuid(recordId)) reject("Registro de inspeção inválido.");
  const r = await tx.inspectionRecord.findFirst({ where: { id: recordId as string, campaignId: c.id } });
  if (!r) reject("O registro de inspeção não pertence a esta campanha.");
  return r!;
}

/** Compara campo a campo: aplica o que só mudou no aparelho e devolve como conflito o que mudou nos dois lados. */
function merge(current: Fields, base: Fields | null, changes: Fields) {
  const apply: Fields = {};
  const conflicts: { field: string; base: unknown; server: unknown; client: unknown }[] = [];
  for (const [f, v] of Object.entries(changes)) {
    if (sameValue(current[f], v)) continue;
    if (base && f in base && sameValue(current[f], base[f])) apply[f] = v;
    else conflicts.push({ field: f, base: base?.[f] ?? null, server: current[f] ?? null, client: v });
  }
  return { apply, conflicts };
}

const dbVal = (f: string, v: unknown) => (TIMES.has(f) ? (v ? new Date(String(v)) : null) : v);
const toData = (fields: Fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, dbVal(k, v)]));

async function checkRefs(tx: Tx, ctx: Ctx, recordId: string | null, f: Fields) {
  if (f.manifestationId && !(await tx.manifestation.findFirst({ where: { id: String(f.manifestationId), organizationId: ctx.organizationId } })))
    reject("Manifestação inexistente.");
  if (f.instrumentId && !(await tx.instrument.findFirst({ where: { id: String(f.instrumentId), organizationId: ctx.organizationId } })))
    reject("Instrumento inexistente.");
  if (f.occurrenceId) {
    const o = await tx.fieldOccurrence.findFirst({ where: { id: String(f.occurrenceId), organizationId: ctx.organizationId } });
    if (!o || o.recordId !== recordId) reject("A ocorrência informada não é deste componente.");
  }
}

/** RF-045: componentes pendentes dentro do local inacessível passam a "inacessível", ligados à limitação. */
async function applyLimitationEffect(tx: Tx, ctx: Ctx, c: InspectionCampaign, lim: LimRow, geo: Geometry, active: boolean) {
  if (active) {
    const recs = await tx.inspectionRecord.findMany({ where: { campaignId: c.id, coverage: "PENDING" }, include: { component: { select: { typeId: true, locationId: true } } } });
    const hit = recs.filter((r) => geo.inArea(geo.pathOf(r.component.locationId, r.component.typeId), lim));
    for (const r of hit)
      await tx.inspectionRecord.update({
        where: { id: r.id },
        data: { coverage: "INACCESSIBLE", coverageJustification: `Local não acessado: ${lim.justification}`, accessLimitationId: lim.id, version: { increment: 1 }, updatedById: ctx.userId },
      });
    return hit.length;
  }
  const res = await tx.inspectionRecord.updateMany({
    where: { campaignId: c.id, accessLimitationId: lim.id, coverage: "INACCESSIBLE" },
    data: { coverage: "PENDING", coverageJustification: null, accessLimitationId: null, version: { increment: 1 }, updatedById: ctx.userId },
  });
  return res.count;
}

async function applySetOp(tx: Tx, ctx: Ctx, c: InspectionCampaign, op: SetOp, geo: () => Promise<Geometry>): Promise<Applied> {
  const kind = op.kind.split(".")[0] as EntityKind;
  if (!(kind in ENTITY_FIELDS)) reject("Operação desconhecida.");
  const deviceAt = iso(op.at);
  const devDate = deviceAt && deviceAt !== "invalid" ? new Date(deviceAt) : null;
  const who = { updatedById: ctx.userId };

  switch (kind) {
    case "record": {
      const r = await loadRecordInCampaign(tx, c, op.id);
      await lockRow(tx, "inspection_records", r.id);
      const cur = fieldsOf.record((await tx.inspectionRecord.findUnique({ where: { id: r.id } }))!);
      const { apply, conflicts } = merge(cur, normalize("record", op.base), normalize("record", op.changes));
      const merged = { ...cur, ...apply };
      const p = recordProblems(merged);
      if (Object.keys(p).length) reject(firstProblem(p));
      if (Object.keys(apply).length) {
        const extra = merged.coverage !== "INACCESSIBLE" ? { accessLimitationId: null } : {};
        await tx.inspectionRecord.update({ where: { id: r.id }, data: { ...toData(apply), ...extra, ...who, deviceUpdatedAt: devDate, version: { increment: 1 } } });
        await audit(tx, ctx, "inspection_record", r.id, "FIELD_UPDATE", { opId: op.opId, changes: apply });
      }
      return finish(tx, ctx, c, op, "record", r.id, conflicts);
    }
    case "answer": {
      const r = await loadRecordInCampaign(tx, c, op.recordId);
      const comp = await tx.component.findUnique({ where: { id: r.componentId }, select: { id: true, typeId: true } });
      const isOwn = !!op.ownCriterionId;
      const critId = isOwn ? op.ownCriterionId : op.criterionId;
      if (!isUuid(critId)) reject("Critério inválido.");
      const k = isOwn
        ? await tx.componentCriterion.findFirst({ where: { id: critId!, componentId: comp!.id } })
        : await tx.inspectionCriterion.findFirst({ where: { id: critId!, typeId: comp!.typeId } });
      if (!k) reject("O critério não pertence a este componente.");
      const def: CriterionDef = { key: "", kind: isOwn ? "OWN" : "TYPE", id: k!.id, code: k!.code, label: k!.label, description: k!.description, responseType: k!.responseType, required: k!.required, unit: k!.unit, minValue: num(k!.minValue), maxValue: num(k!.maxValue), options: k!.options };
      const where = isOwn ? { recordId: r.id, ownCriterionId: k!.id } : { recordId: r.id, criterionId: k!.id };
      await lockRow(tx, "inspection_records", r.id);
      const existing = await tx.criterionAnswer.findFirst({ where });
      const changes = normalize("answer", op.changes, def);
      if (!existing) {
        const merged = { value: null, notApplicable: false, naJustification: null, notes: null, ...changes };
        const p = answerProblems(def, merged);
        if (Object.keys(p).length) reject(firstProblem(p));
        const a = await tx.criterionAnswer.create({
          data: {
            organizationId: ctx.organizationId, recordId: r.id, criterionId: isOwn ? null : k!.id, ownCriterionId: isOwn ? k!.id : null, criterionCode: k!.code, criterionLabel: k!.label,
            value: merged.value === null ? Prisma.DbNull : (merged.value as Prisma.InputJsonValue), notApplicable: merged.notApplicable === true,
            naJustification: merged.naJustification as string | null, notes: merged.notes as string | null, createdById: ctx.userId, ...who, deviceUpdatedAt: devDate,
          },
        });
        await audit(tx, ctx, "criterion_answer", a.id, "FIELD_CREATE", { opId: op.opId, recordId: r.id, criterion: k!.code, changes: merged });
        return finish(tx, ctx, c, op, "answer", a.id, []);
      }
      const cur = fieldsOf.answer(existing);
      const { apply, conflicts } = merge(cur, normalize("answer", op.base, def), changes);
      const merged = { ...cur, ...apply };
      const p = answerProblems(def, merged);
      if (Object.keys(p).length) reject(firstProblem(p));
      if (Object.keys(apply).length) {
        const data: Prisma.CriterionAnswerUpdateInput = { ...who, deviceUpdatedAt: devDate, version: { increment: 1 } };
        if ("value" in apply) data.value = apply.value === null ? Prisma.DbNull : (apply.value as Prisma.InputJsonValue);
        if ("notApplicable" in apply) data.notApplicable = apply.notApplicable === true;
        if ("naJustification" in apply) data.naJustification = apply.naJustification as string | null;
        if ("notes" in apply) data.notes = apply.notes as string | null;
        await tx.criterionAnswer.update({ where: { id: existing.id }, data });
        await audit(tx, ctx, "criterion_answer", existing.id, "FIELD_UPDATE", { opId: op.opId, changes: apply });
      }
      return finish(tx, ctx, c, op, "answer", existing.id, conflicts);
    }
    case "occurrence":
    case "measurement": {
      if (!isUuid(op.id)) reject("Identificador inválido.");
      const isOcc = kind === "occurrence";
      const table = isOcc ? "field_occurrences" : "field_measurements";
      const existing = isOcc ? await tx.fieldOccurrence.findUnique({ where: { id: op.id } }) : await tx.fieldMeasurement.findUnique({ where: { id: op.id } });
      const changes = normalize(kind, op.changes);
      const check = (f: Fields) => ({ ...(isOcc ? occurrenceProblems(f) : measurementProblems(f)), ...statusProblem(f) });
      if (!existing) {
        const r = await loadRecordInCampaign(tx, c, op.recordId);
        const merged: Fields = { status: "ACTIVE", ...changes };
        const p = check(merged);
        if (Object.keys(p).length) reject(firstProblem(p));
        if (!isOcc && Date.parse(String(merged.measuredAt)) > Date.now() + 86_400_000) reject("A data da medição está no futuro.");
        await checkRefs(tx, ctx, r.id, merged);
        const base = { id: op.id, organizationId: ctx.organizationId, recordId: r.id, createdById: ctx.userId, ...who, deviceCreatedAt: devDate, deviceUpdatedAt: devDate };
        if (isOcc) await tx.fieldOccurrence.create({ data: { ...base, ...(toData(merged) as { title: string }) } });
        else await tx.fieldMeasurement.create({ data: { ...base, ...(toData(merged) as { quantity: string; value: number; unit: string; method: string; locationDetail: string; measuredAt: Date }) } });
        await audit(tx, ctx, isOcc ? "field_occurrence" : "field_measurement", op.id, "FIELD_CREATE", { opId: op.opId, recordId: r.id, changes: merged });
        return finish(tx, ctx, c, op, kind, op.id, []);
      }
      if (existing.organizationId !== ctx.organizationId) reject("Registro de outra organização.");
      await loadRecordInCampaign(tx, c, existing.recordId);
      await lockRow(tx, table, op.id);
      const cur: Fields = isOcc ? fieldsOf.occurrence(existing as OccRow) : fieldsOf.measurement(existing as MeasRow);
      const { apply, conflicts } = merge(cur, normalize(kind, op.base), changes);
      const merged = { ...cur, ...apply };
      const p = check(merged);
      if (Object.keys(p).length) reject(firstProblem(p));
      await checkRefs(tx, ctx, existing.recordId, apply);
      if (Object.keys(apply).length) {
        const data = { ...toData(apply), ...who, deviceUpdatedAt: devDate, version: { increment: 1 } };
        if (isOcc) await tx.fieldOccurrence.update({ where: { id: op.id }, data });
        else await tx.fieldMeasurement.update({ where: { id: op.id }, data });
        await audit(tx, ctx, isOcc ? "field_occurrence" : "field_measurement", op.id, "FIELD_UPDATE", { opId: op.opId, changes: apply });
      }
      return finish(tx, ctx, c, op, kind, op.id, conflicts);
    }
    case "photo":
    case "audio": {
      if (!isUuid(op.id)) reject("Identificador inválido.");
      const isPhoto = kind === "photo";
      const existing = isPhoto ? await tx.fieldPhoto.findUnique({ where: { id: op.id } }) : await tx.fieldAudio.findUnique({ where: { id: op.id } });
      if (!existing || existing.organizationId !== ctx.organizationId) reject("O arquivo ainda não foi recebido pelo servidor.");
      await loadRecordInCampaign(tx, c, existing!.recordId);
      await lockRow(tx, isPhoto ? "field_photos" : "field_audios", op.id);
      const cur: Fields = isPhoto ? fieldsOf.photo(existing as PhotoRow) : fieldsOf.audio(existing as AudioRow);
      const { apply, conflicts } = merge(cur, normalize(kind, op.base), normalize(kind, op.changes));
      const merged = { ...cur, ...apply };
      const p = { ...(isPhoto ? (typeof merged.caption === "string" && merged.caption.length > 500 ? { caption: "Máximo de 500 caracteres." } : {}) : audioProblems(merged)), ...statusProblem(merged) };
      if (Object.keys(p).length) reject(firstProblem(p));
      await checkRefs(tx, ctx, existing!.recordId, apply);
      if (Object.keys(apply).length) {
        if (isPhoto) await tx.fieldPhoto.update({ where: { id: op.id }, data: toData(apply) });
        else {
          const reviewed = apply.transcriptStatus === "REVIEWED" ? { transcriptReviewedById: ctx.userId, transcriptReviewedAt: new Date() }
            : "transcriptStatus" in apply || "transcript" in apply ? { transcriptReviewedById: null, transcriptReviewedAt: null } : {};
          const data = { ...toData(apply), ...reviewed, ...who, version: { increment: 1 } } as Prisma.FieldAudioUncheckedUpdateInput;
          if ("transcript" in apply && !("transcriptStatus" in apply) && merged.transcriptStatus === "REVIEWED") data.transcriptStatus = "DRAFT"; // texto mudou: volta a ser rascunho
          await tx.fieldAudio.update({ where: { id: op.id }, data });
        }
        await audit(tx, ctx, isPhoto ? "field_photo" : "field_audio", op.id, "FIELD_UPDATE", { opId: op.opId, changes: apply });
      }
      return finish(tx, ctx, c, op, kind, op.id, conflicts);
    }
    case "env": {
      if (!isUuid(op.id)) reject("Identificador inválido.");
      const existing = await tx.environmentReading.findUnique({ where: { id: op.id } });
      const changes = normalize("env", op.changes);
      if (!existing) {
        const merged: Fields = { status: "ACTIVE", ...changes };
        const p = { ...envProblems(merged), ...statusProblem(merged) };
        if (Object.keys(p).length) reject(firstProblem(p));
        await tx.environmentReading.create({ data: { id: op.id, organizationId: ctx.organizationId, campaignId: c.id, createdById: ctx.userId, ...who, deviceCreatedAt: devDate, ...(toData(merged) as { observedAt: Date; weather: "CLEAR" }) } });
        await audit(tx, ctx, "environment_reading", op.id, "FIELD_CREATE", { opId: op.opId, changes: merged });
        return finish(tx, ctx, c, op, kind, op.id, []);
      }
      if (existing.campaignId !== c.id) reject("Registro de outra campanha.");
      await lockRow(tx, "environment_readings", op.id);
      const cur = fieldsOf.env(existing);
      const { apply, conflicts } = merge(cur, normalize("env", op.base), changes);
      const merged = { ...cur, ...apply };
      const p = { ...envProblems(merged), ...statusProblem(merged) };
      if (Object.keys(p).length) reject(firstProblem(p));
      if (Object.keys(apply).length) {
        await tx.environmentReading.update({ where: { id: op.id }, data: { ...toData(apply), ...who, version: { increment: 1 } } });
        await audit(tx, ctx, "environment_reading", op.id, "FIELD_UPDATE", { opId: op.opId, changes: apply });
      }
      return finish(tx, ctx, c, op, kind, op.id, conflicts);
    }
    case "limitation": {
      if (!isUuid(op.id)) reject("Identificador inválido.");
      const existing = await tx.accessLimitation.findUnique({ where: { id: op.id } });
      const changes = normalize("limitation", op.changes);
      const g = await geo();
      if (!existing) {
        const buildingId = op.target?.buildingId ?? null, locationId = op.target?.locationId ?? null;
        if (!buildingId === !locationId) reject("Informe o local não acessado.");
        if (buildingId && !g.bMap.has(buildingId)) reject("Edificação de outro empreendimento.");
        if (locationId && !g.lMap.has(locationId)) reject("Local de outro empreendimento.");
        const merged: Fields = { status: "ACTIVE", ...changes };
        const p = { ...limitationProblems(merged), ...statusProblem(merged) };
        if (Object.keys(p).length) reject(firstProblem(p));
        const lim = await tx.accessLimitation.create({
          data: { id: op.id, organizationId: ctx.organizationId, campaignId: c.id, buildingId, locationId, justification: String(merged.justification), status: merged.status as "ACTIVE", createdById: ctx.userId, ...who, deviceCreatedAt: devDate },
        });
        const affected = lim.status === "ACTIVE" ? await applyLimitationEffect(tx, ctx, c, lim, g, true) : 0;
        await audit(tx, ctx, "access_limitation", op.id, "FIELD_CREATE", { opId: op.opId, area: g.areaName(lim), justification: lim.justification, affected });
        return finish(tx, ctx, c, op, kind, op.id, []);
      }
      if (existing.campaignId !== c.id) reject("Registro de outra campanha.");
      await lockRow(tx, "access_limitations", op.id);
      const cur = fieldsOf.limitation(existing);
      const { apply, conflicts } = merge(cur, normalize("limitation", op.base), changes);
      const merged = { ...cur, ...apply };
      const p = { ...limitationProblems(merged), ...statusProblem(merged) };
      if (Object.keys(p).length) reject(firstProblem(p));
      if (Object.keys(apply).length) {
        const lim = await tx.accessLimitation.update({ where: { id: op.id }, data: { ...toData(apply), ...who } });
        if ("status" in apply) await applyLimitationEffect(tx, ctx, c, lim, g, lim.status === "ACTIVE");
        await audit(tx, ctx, "access_limitation", op.id, "FIELD_UPDATE", { opId: op.opId, changes: apply });
      }
      return finish(tx, ctx, c, op, kind, op.id, conflicts);
    }
  }
  return reject("Operação desconhecida.");
}

async function finish(tx: Tx, ctx: Ctx, c: InspectionCampaign, op: SetOp, entityType: string, entityId: string, conflicts: { field: string }[]): Promise<Applied> {
  if (!conflicts.length) return { result: "APPLIED", entityId };
  await tx.syncConflict.create({ data: { organizationId: ctx.organizationId, campaignId: c.id, opId: op.opId, entityType, entityId, fields: conflicts as Prisma.InputJsonValue, submittedById: ctx.userId } });
  return {
    result: "CONFLICT", entityId, conflictFields: conflicts.map((k) => k.field),
    message: `Conflito: ${conflicts.length === 1 ? "um campo foi alterado" : `${conflicts.length} campos foram alterados`} também por outra pessoa. O valor do servidor foi mantido; resolva na tela da campanha.`,
  };
}

async function markStarted(tx: Tx, c: InspectionCampaign) {
  if (c.campaignStatus === "PLANNED") await tx.inspectionCampaign.update({ where: { id: c.id }, data: { campaignStatus: "IN_PROGRESS", startedAt: new Date() } });
}

async function recordOp(tx: Tx, ctx: Ctx, c: InspectionCampaign, op: { opId: string; kind: string; at?: string }, r: Applied) {
  const d = iso(op.at);
  await tx.syncOperation.create({
    data: {
      organizationId: ctx.organizationId, campaignId: c.id, opId: op.opId, userId: ctx.userId, kind: op.kind.slice(0, 40), entityId: r.entityId ?? null,
      result: r.result, message: r.message?.slice(0, 1000) ?? null, deviceAt: d && d !== "invalid" ? new Date(d) : null,
    },
  });
}

async function previous(opId: string, ctx: Ctx): Promise<OpResult | null> {
  const prev = await db.syncOperation.findUnique({ where: { opId } });
  if (!prev) return null;
  if (prev.organizationId !== ctx.organizationId) return { opId, result: "REJECTED", message: "Operação inválida." };
  return { opId, result: "DUPLICATE", message: prev.result === "REJECTED" ? prev.message ?? undefined : undefined };
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

async function runOne(ctx: Ctx, c: InspectionCampaign, op: { opId: string; kind: string; at?: string }, body: (tx: Tx) => Promise<Applied>): Promise<OpResult> {
  const dup = await previous(op.opId, ctx);
  if (dup) return dup;
  let r: Applied;
  try {
    r = await db.$transaction(async (tx) => {
      const out = await body(tx);
      await markStarted(tx, c);
      await recordOp(tx, ctx, c, op, out);
      return out;
    });
  } catch (e) {
    if (isUniqueViolation(e) && (await previous(op.opId, ctx))) return { opId: op.opId, result: "DUPLICATE" };
    const msg = e instanceof Reject ? e.message : e instanceof AppError && e.status < 500 ? e.message
      : e instanceof Error && /integrity:/.test(e.message) ? e.message.replace(/^[\s\S]*integrity:\s*/, "").split("\n")[0] : null;
    if (msg === null) throw e;
    r = { result: "REJECTED", message: msg };
    await db.$transaction((tx) => recordOp(tx, ctx, c, op, r)).catch(() => {});
  }
  return { opId: op.opId, result: r.result, message: r.message, conflictFields: r.conflictFields };
}

/** RF-050: recebe um lote de operações (sem arquivo), aplicadas em ordem, cada uma na sua transação. */
export async function syncOps(ctx: Ctx, campaignId: string, raw: unknown) {
  const c0 = await loadCampaign(ctx, campaignId);
  await requireFieldWriter(ctx, c0);
  const ops = (raw as { ops?: unknown })?.ops;
  if (!Array.isArray(ops) || ops.length > 200) throw invalid("Envie de 1 a 200 operações.");
  let geoCache: Geometry | null = null;
  const geo = async () => (geoCache ??= await loadGeometry(ctx, c0.projectId));
  const results: OpResult[] = [];
  for (const o of ops as FieldOp[]) {
    if (!o || !isUuid(o.opId) || typeof o.kind !== "string") { results.push({ opId: String(o?.opId ?? ""), result: "REJECTED", message: "Operação mal formada." }); continue; }
    if (isFileOp(o)) { results.push({ opId: o.opId, result: "REJECTED", message: "Arquivos são enviados um por vez." }); continue; }
    const c = await loadCampaign(ctx, campaignId);
    if (!isOpenCampaign(c)) {
      results.push(await runOne(ctx, c, o, async () => reject(`Campanha ${c.campaignStatus === "COMPLETED" ? "concluída" : "cancelada"}: a alteração não foi aceita.`)));
      continue;
    }
    results.push(await runOne(ctx, c, o, (tx) => applySetOp(tx, ctx, c, o as SetOp, geo)));
  }
  return { results, serverTime: new Date().toISOString() };
}

// ───────────── arquivos de campo (RF-038/039/041) ─────────────

const IMAGE: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
  "image/png": (b) => b.subarray(1, 4).toString("latin1") === "PNG",
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};
const AUDIO: Record<string, (b: Buffer) => boolean> = {
  "audio/webm": (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  "audio/ogg": (b) => b.subarray(0, 4).toString("latin1") === "OggS",
  "audio/mp4": (b) => b.subarray(4, 8).toString("latin1") === "ftyp",
  "audio/mpeg": (b) => b.subarray(0, 3).toString("latin1") === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  "audio/wav": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WAVE",
};
const EXT: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/mpeg": ".mp3", "audio/wav": ".wav" };

/** Identifica o tipo pelo conteúdo (não confia no nome nem no tipo informado pelo navegador). */
function sniff(data: Buffer, allowed: Record<string, (b: Buffer) => boolean>, what: string) {
  if (!data.length) reject("O arquivo está vazio.");
  if (data.length > MAX_ATTACHMENT_BYTES) reject("O arquivo excede o limite de 15 MB.");
  const mime = Object.keys(allowed).find((m) => data.length >= 12 && allowed[m](data));
  if (!mime) reject(`Formato de ${what} não aceito.`);
  return mime!;
}

/** RF-050: um arquivo por requisição (foto, anotação ou áudio). Reenvio do mesmo opId ou do mesmo id não duplica. */
export async function syncFile(ctx: Ctx, campaignId: string, rawOp: unknown, file: { data: Buffer } | null): Promise<OpResult> {
  const c = await loadCampaign(ctx, campaignId);
  await requireFieldWriter(ctx, c);
  const op = rawOp as FileOp;
  if (!op || !isUuid(op.opId) || !isUuid(op.id) || !isFileOp(op)) throw invalid("Operação de arquivo mal formada.");
  const dup = await previous(op.opId, ctx);
  if (dup) return dup;
  const exists = op.kind === "photo.add" ? await db.fieldPhoto.findUnique({ where: { id: op.id } })
    : op.kind === "audio.add" ? await db.fieldAudio.findUnique({ where: { id: op.id } }) : await db.photoAnnotation.findUnique({ where: { id: op.id } });
  if (exists) {
    if (exists.organizationId !== ctx.organizationId) return { opId: op.opId, result: "REJECTED", message: "Identificador já usado." };
    return { opId: op.opId, result: "DUPLICATE" };
  }
  if (!isOpenCampaign(c)) return runOne(ctx, c, op, async () => reject("Campanha encerrada: o arquivo não foi aceito."));
  if (!file) throw invalid("Arquivo ausente.");

  let key: string | null = null;
  const res = await runOne(ctx, c, op, async (tx) => {
    const isAudio = op.kind === "audio.add";
    const mime = sniff(file.data, isAudio ? AUDIO : IMAGE, isAudio ? "áudio" : "imagem");
    const sha256 = crypto.createHash("sha256").update(file.data).digest("hex");
    const fileName = safeFileName(op.fileName || `${op.kind.split(".")[0]}${EXT[mime]}`).replace(/\.[^.]+$/, "") + EXT[mime];
    const lat = nbr(op.latitude), lng = nbr(op.longitude), acc = nbr(op.gpsAccuracyM);
    const geoP = occurrenceProblems({ title: "x", latitude: lat, longitude: lng });
    if (geoP.latitude) reject(geoP.latitude);
    const d = iso(op.at);
    const devDate = d && d !== "invalid" ? new Date(d) : null;
    if (op.kind === "annotation.add") {
      const photo = await tx.fieldPhoto.findUnique({ where: { id: String(op.photoId) } });
      if (!photo || photo.organizationId !== ctx.organizationId) reject("A foto original ainda não foi recebida pelo servidor.");
      await loadRecordInCampaign(tx, c, photo!.recordId);
      const shapes = Array.isArray(op.shapes) ? op.shapes.slice(0, 500) : [];
      key = await saveFile(ctx.organizationId, `campo/${c.id}`, file.data);
      await tx.photoAnnotation.updateMany({ where: { photoId: photo!.id, status: "ACTIVE" }, data: { status: "INACTIVE" } });
      await tx.photoAnnotation.create({ data: { id: op.id, organizationId: ctx.organizationId, photoId: photo!.id, shapes: shapes as Prisma.InputJsonValue, mimeType: mime, sizeBytes: file.data.length, sha256, storageKey: key, createdById: ctx.userId, deviceCreatedAt: devDate } });
      await audit(tx, ctx, "photo_annotation", op.id, "FIELD_CREATE", { opId: op.opId, photoId: photo!.id, shapes: shapes.length, sha256 });
      return { result: "APPLIED", entityId: op.id };
    }
    const r = await loadRecordInCampaign(tx, c, op.recordId);
    if (op.occurrenceId) await checkRefs(tx, ctx, r.id, { occurrenceId: op.occurrenceId });
    key = await saveFile(ctx.organizationId, `campo/${c.id}`, file.data);
    const common = { id: op.id, organizationId: ctx.organizationId, recordId: r.id, occurrenceId: op.occurrenceId ?? null, fileName, mimeType: mime, sizeBytes: file.data.length, sha256, storageKey: key, createdById: ctx.userId, deviceCreatedAt: devDate };
    if (isAudio) {
      const dur = nbr(op.durationSec);
      await tx.fieldAudio.create({ data: { ...common, durationSec: dur !== null && Number.isFinite(dur) && dur >= 0 && dur < 100000 ? dur : null, updatedById: ctx.userId } });
    } else {
      const caption = txt(op.caption);
      if (caption && caption.length > 500) reject("Legenda com mais de 500 caracteres.");
      await tx.fieldPhoto.create({ data: { ...common, caption, latitude: lat, longitude: lng, gpsAccuracyM: acc } });
    }
    await audit(tx, ctx, isAudio ? "field_audio" : "field_photo", op.id, "FIELD_CREATE", { opId: op.opId, recordId: r.id, fileName, sizeBytes: file.data.length, sha256 });
    return { result: "APPLIED", entityId: op.id };
  }).catch(async (e) => { if (key) await removeFile(key).catch(() => {}); throw e; });
  if (res.result !== "APPLIED" && key) await removeFile(key).catch(() => {});
  return res;
}

export async function getFieldFile(ctx: Ctx, kind: string, id: string) {
  ensureUuid(id, "Arquivo");
  const where = { id, organizationId: ctx.organizationId };
  const row = kind === "photo" ? await db.fieldPhoto.findFirst({ where }) : kind === "audio" ? await db.fieldAudio.findFirst({ where })
    : kind === "annotation" ? await db.photoAnnotation.findFirst({ where }) : null;
  if (!row) throw notFound("Arquivo");
  const fileName = "fileName" in row ? row.fileName : `anotacao-${row.id}${path.extname(EXT[row.mimeType] ?? ".png")}`;
  return { data: await readFile(row.storageKey), mimeType: row.mimeType, fileName };
}

// ───────────── conflitos (RF-050) ─────────────

export async function listConflicts(ctx: Ctx, campaignId: string, all = false) {
  await loadCampaign(ctx, campaignId);
  const rows = await db.syncConflict.findMany({ where: { campaignId, ...(all ? {} : { status: "OPEN" }) }, orderBy: { createdAt: "desc" }, take: 200 });
  const names = await userNames(rows.flatMap((r) => [r.submittedById, r.resolvedById]));
  const recIds = new Set<string>();
  const label = new Map<string, string>();
  // Descrição legível do registro afetado.
  for (const r of rows) if (r.entityType === "record") recIds.add(r.entityId);
  const recs = await db.inspectionRecord.findMany({ where: { id: { in: [...recIds] } }, include: { component: { select: { publicCode: true, name: true } } } });
  for (const r of recs) label.set(r.id, `${r.component.publicCode} ${r.component.name}`);
  return rows.map((r) => ({
    id: r.id, entityType: r.entityType, entityId: r.entityId, entityLabel: label.get(r.entityId) ?? null, fields: r.fields, status: r.status,
    submittedBy: names.get(r.submittedById) ?? null, createdAt: ts(r.createdAt), resolvedBy: r.resolvedById ? names.get(r.resolvedById) ?? null : null, resolvedAt: r.resolvedAt ? ts(r.resolvedAt) : null,
  }));
}

export async function resolveConflict(ctx: Ctx, id: string, raw: unknown) {
  ensureUuid(id, "Conflito");
  const k = await db.syncConflict.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!k) throw notFound("Conflito");
  const c = await loadCampaign(ctx, k.campaignId);
  await requireFieldWriter(ctx, c);
  if (k.status !== "OPEN") throw conflict("RESOLVED", "Este conflito já foi resolvido.");
  const { choice } = conflictResolveSchema.parse(raw);
  if (choice === "CLIENT" && !isOpenCampaign(c)) throw conflict("CLOSED", "Campanha encerrada: só é possível manter o valor do servidor.");
  const fields = k.fields as { field: string; server: unknown; client: unknown }[];
  return db.$transaction(async (tx) => {
    if (choice === "CLIENT") {
      // Reaplica o valor do aparelho usando o valor atual do servidor como base (vence o aparelho).
      const kind = k.entityType as EntityKind;
      const cur = await currentFields(tx, kind, k.entityId);
      if (!cur) throw notFound("Registro");
      const op: SetOp = {
        opId: crypto.randomUUID(), kind: `${kind}.set`, at: new Date().toISOString(), id: k.entityId,
        base: Object.fromEntries(fields.map((f) => [f.field, cur.fields[f.field]])), changes: Object.fromEntries(fields.map((f) => [f.field, f.client])),
        ...(cur.answer ?? {}),
      };
      let geoCache: Geometry | null = null;
      try {
        await applySetOp(tx, ctx, c, op, async () => (geoCache ??= await loadGeometry(ctx, c.projectId)));
      } catch (e) {
        if (e instanceof Reject) throw invalid(`Não foi possível aplicar o valor do aparelho: ${e.message}`);
        throw e;
      }
    }
    const u = await tx.syncConflict.update({ where: { id }, data: { status: choice === "CLIENT" ? "APPLIED_CLIENT" : "KEPT_SERVER", resolvedById: ctx.userId, resolvedAt: new Date() } });
    await audit(tx, ctx, "sync_conflict", id, "RESOLVE", { choice, entityType: k.entityType, entityId: k.entityId });
    return { id: u.id, status: u.status };
  });
}

async function currentFields(tx: Tx, kind: EntityKind, id: string): Promise<{ fields: Fields; answer?: Partial<SetOp> } | null> {
  switch (kind) {
    case "record": { const r = await tx.inspectionRecord.findUnique({ where: { id } }); return r && { fields: fieldsOf.record(r) }; }
    case "answer": {
      const a = await tx.criterionAnswer.findUnique({ where: { id } });
      return a && { fields: fieldsOf.answer(a), answer: { recordId: a.recordId, criterionId: a.criterionId, ownCriterionId: a.ownCriterionId } };
    }
    case "occurrence": { const r = await tx.fieldOccurrence.findUnique({ where: { id } }); return r && { fields: fieldsOf.occurrence(r) }; }
    case "measurement": { const r = await tx.fieldMeasurement.findUnique({ where: { id } }); return r && { fields: fieldsOf.measurement(r) }; }
    case "photo": { const r = await tx.fieldPhoto.findUnique({ where: { id } }); return r && { fields: fieldsOf.photo(r) }; }
    case "audio": { const r = await tx.fieldAudio.findUnique({ where: { id } }); return r && { fields: fieldsOf.audio(r) }; }
    case "env": { const r = await tx.environmentReading.findUnique({ where: { id } }); return r && { fields: fieldsOf.env(r) }; }
    case "limitation": { const r = await tx.accessLimitation.findUnique({ where: { id } }); return r && { fields: fieldsOf.limitation(r) }; }
  }
}
