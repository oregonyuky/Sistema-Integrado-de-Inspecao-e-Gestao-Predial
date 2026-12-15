"use client";
/**
 * Estado do app de campo: cópia do servidor (pacote) + alterações locais ainda não confirmadas.
 * Toda alteração é gravada no aparelho na hora (RF-048) e enviada quando houver conexão (RF-049/RF-050).
 * A tela sempre mostra: pacote + operações pendentes aplicadas em ordem.
 */
import {
  answerProblems, isFileOp, occurrenceProblems, recordProblems, type CriterionDef, type EntityKind, type FieldOp, type Fields, type FileOp, type OpResult, type SetOp,
} from "@/lib/field";
import { idb, newId, type LocalCampaign, type OutboxItem, type Pkg } from "./db";

type Rec = Pkg["records"][number];
export type PhotoE = Pkg["photos"][number] & { annotationLocalId?: string; local?: boolean };
export type AudioE = Pkg["audios"][number] & { local?: boolean };
type AnyEntity = { id?: string; key?: string; recordId?: string; fields: Fields; local?: boolean; createdBy?: string | null; createdAt?: string; updatedBy?: string | null; updatedAt?: string | null };

class NetworkError extends Error {}
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function http<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try { res = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init }); } catch { throw new NetworkError("Sem conexão."); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(res.status, (data as { error?: { message?: string } } | null)?.error?.message ?? `Erro ${res.status}`);
  return data as T;
}

export const answerKey = (recordId: string, c: Pick<CriterionDef, "kind" | "id">) => `${recordId}:${c.kind === "TYPE" ? "t" : "o"}:${c.id}`;
const inArea = (path: Rec["path"], t: { buildingId?: string | null; locationId?: string | null }) =>
  t.buildingId ? path.buildingId === t.buildingId : !!t.locationId && path.chainIds.includes(t.locationId);

/** Aplica uma operação sobre o pacote (mesma regra do servidor). Usado para exibir e para registrar o que o servidor confirmou. */
export function applyOp(pkg: Pkg, op: FieldOp, me: string, local = false, skip: string[] = []): Pkg {
  const at = op.at;
  if (isFileOp(op)) {
    if (op.kind === "photo.add" && !pkg.photos.some((p) => p.id === op.id))
      (pkg.photos as PhotoE[]).push({ id: op.id, recordId: op.recordId!, fields: { caption: op.caption ?? null, occurrenceId: op.occurrenceId ?? null, status: "ACTIVE" }, url: "", annotationUrl: null, latitude: op.latitude ?? null, longitude: op.longitude ?? null, createdBy: me, createdAt: at, local } as PhotoE);
    if (op.kind === "audio.add" && !pkg.audios.some((p) => p.id === op.id))
      (pkg.audios as AudioE[]).push({ id: op.id, recordId: op.recordId!, fields: { transcript: null, transcriptStatus: "NONE", occurrenceId: op.occurrenceId ?? null, status: "ACTIVE" }, url: "", durationSec: op.durationSec ?? null, createdBy: me, createdAt: at, local } as AudioE);
    if (op.kind === "annotation.add") { const p = pkg.photos.find((x) => x.id === op.photoId) as PhotoE | undefined; if (p) p.annotationLocalId = op.id; }
    return pkg;
  }
  const changes = Object.fromEntries(Object.entries(op.changes).filter(([k]) => !skip.includes(k)));
  const kind = op.kind.split(".")[0] as EntityKind;
  const upsert = (list: AnyEntity[], match: (e: AnyEntity) => boolean, create: () => AnyEntity) => {
    const e = list.find(match);
    if (e) { Object.assign(e.fields, changes); if (local) e.local = true; e.updatedBy = me; e.updatedAt = at; return e; }
    const n = create(); list.push(n); return n;
  };
  switch (kind) {
    case "record": {
      const r = pkg.records.find((x) => x.id === op.id);
      if (r) {
        const prev = r.fields.coverage;
        Object.assign(r.fields, changes);
        if ("coverage" in changes && changes.coverage !== "INACCESSIBLE") r.fromAccessLimitation = null;
        if (prev !== r.fields.coverage || Object.keys(changes).length) { r.updatedBy = me; r.updatedAt = at; }
      }
      break;
    }
    case "answer": {
      const key = `${op.recordId}:${op.criterionId ? `t:${op.criterionId}` : `o:${op.ownCriterionId}`}`;
      upsert(pkg.answers as AnyEntity[], (e) => e.key === key, () => ({ key, recordId: op.recordId, fields: { value: null, notApplicable: false, naJustification: null, notes: null, ...changes }, updatedBy: me, updatedAt: at, local }));
      break;
    }
    case "occurrence": case "measurement": case "env": {
      const list = (kind === "occurrence" ? pkg.occurrences : kind === "measurement" ? pkg.measurements : pkg.env) as AnyEntity[];
      upsert(list, (e) => e.id === op.id, () => ({ id: op.id, recordId: op.recordId, fields: { status: "ACTIVE", ...changes }, createdBy: me, createdAt: at, updatedBy: me, updatedAt: at, local }));
      break;
    }
    case "photo": case "audio": {
      const list = (kind === "photo" ? pkg.photos : pkg.audios) as AnyEntity[];
      const e = list.find((x) => x.id === op.id);
      if (e) {
        const wasReviewed = e.fields.transcriptStatus === "REVIEWED";
        Object.assign(e.fields, changes);
        if (kind === "audio" && "transcript" in changes && !("transcriptStatus" in changes) && wasReviewed) e.fields.transcriptStatus = "DRAFT";
      }
      break;
    }
    case "limitation": {
      const existing = pkg.limitations.find((l) => l.id === op.id);
      if (!existing) {
        const t = op.target ?? {};
        const f = { status: "ACTIVE", ...changes } as { justification: string; status: string };
        (pkg.limitations as unknown[]).push({ id: op.id, buildingId: t.buildingId ?? null, locationId: t.locationId ?? null, areaName: t.label ?? "Local", fields: f, createdBy: me, createdAt: at, local });
        if (f.status === "ACTIVE")
          for (const r of pkg.records)
            if (r.fields.coverage === "PENDING" && inArea(r.path, t)) Object.assign(r.fields, { coverage: "INACCESSIBLE", coverageJustification: `Local não acessado: ${f.justification}` }), (r.fromAccessLimitation = op.id);
      } else {
        const was = existing.fields.status;
        Object.assign(existing.fields, changes);
        if (was === "ACTIVE" && existing.fields.status === "INACTIVE")
          for (const r of pkg.records)
            if (r.fromAccessLimitation === op.id && r.fields.coverage === "INACCESSIBLE") Object.assign(r.fields, { coverage: "PENDING", coverageJustification: null }), (r.fromAccessLimitation = null);
      }
      break;
    }
  }
  return pkg;
}

export type SyncState = {
  online: boolean; syncing: boolean; lastSync: string | null; lastSaved: string | null; error: string | null; needLogin: boolean;
  notices: string[]; shellReady: boolean;
};

export class FieldStore {
  pkg: Pkg; items: OutboxItem[]; view: Pkg; sync: SyncState;
  private inFlight = new Set<string>();
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private version = 0;

  private constructor(public campaignId: string, public local: LocalCampaign, items: OutboxItem[]) {
    this.pkg = local.pkg; this.items = items; this.view = this.derive();
    this.sync = { online: typeof navigator === "undefined" ? true : navigator.onLine, syncing: false, lastSync: null, lastSaved: null, error: null, needLogin: false, notices: [], shellReady: !!(local as { shellCachedAt?: string }).shellCachedAt };
  }

  /** Abre a campanha guardada no aparelho; se não houver, baixa do servidor (exige conexão). */
  static async open(campaignId: string): Promise<FieldStore> {
    let local = await idb.getCampaign(campaignId);
    if (!local) local = await FieldStore.download(campaignId);
    return new FieldStore(campaignId, local, await idb.outbox(campaignId));
  }

  static async download(campaignId: string): Promise<LocalCampaign> {
    const pkg = await http<Pkg>(`/api/campaigns/${campaignId}/package`);
    const prev = await idb.getCampaign(campaignId);
    const local: LocalCampaign = { ...(prev ?? {}), campaignId, userId: pkg.me.id, savedAt: new Date().toISOString(), pkg };
    await idb.putCampaign(local);
    return local;
  }

  static describe(e: unknown) {
    if (e instanceof NetworkError) return "Sem conexão com o servidor.";
    if (e instanceof HttpError) return e.status === 401 ? "Sessão expirada: entre novamente para baixar ou enviar." : e.message;
    return e instanceof Error ? e.message : "Erro inesperado.";
  }
  static isAuth(e: unknown) { return e instanceof HttpError && e.status === 401; }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  private emit() { this.version++; this.listeners.forEach((f) => f()); }
  private derive() {
    const v = structuredClone(this.pkg);
    for (const i of this.items) if (i.status !== "rejected") applyOp(v, i.op, this.pkg.me.name, true);
    return v;
  }
  private changed() { this.view = this.derive(); this.emit(); }
  setOnline(on: boolean) { this.sync = { ...this.sync, online: on }; this.emit(); if (on) this.schedule(500); }
  get pending() { return this.items.filter((i) => i.status !== "rejected").length; }
  get drafts() { return this.items.filter((i) => i.status === "draft"); }
  get rejected() { return this.items.filter((i) => i.status === "rejected"); }
  get writable() { return this.pkg.campaign.canWrite; }

  private entityFields(kind: EntityKind, key: string): Fields | null {
    const v = this.view;
    const find = (l: AnyEntity[], k: (e: AnyEntity) => string | undefined) => l.find((e) => k(e) === key)?.fields ?? null;
    switch (kind) {
      case "record": return find(v.records as unknown as AnyEntity[], (e) => e.id);
      case "answer": return find(v.answers as AnyEntity[], (e) => e.key);
      case "occurrence": return find(v.occurrences as AnyEntity[], (e) => e.id);
      case "measurement": return find(v.measurements as AnyEntity[], (e) => e.id);
      case "photo": return find(v.photos as AnyEntity[], (e) => e.id);
      case "audio": return find(v.audios as AnyEntity[], (e) => e.id);
      case "env": return find(v.env as AnyEntity[], (e) => e.id);
      case "limitation": return find(v.limitations as unknown as AnyEntity[], (e) => e.id);
    }
  }

  private problemsFor(kind: EntityKind, key: string, merged: Fields) {
    if (kind === "record") return recordProblems(merged);
    if (kind === "occurrence") return occurrenceProblems(merged);
    if (kind === "answer") {
      const [recordId, k, id] = key.split(":");
      const c = this.view.records.find((r) => r.id === recordId)?.criteria.find((x) => x.key === `${k}:${id}`);
      return c ? answerProblems(c, merged) : {};
    }
    return {};
  }

  /** RF-048: grava a alteração no aparelho imediatamente e agenda o envio. Edições seguidas no mesmo item viram uma só operação. */
  async set(kind: EntityKind, id: string, changes: Fields, extra: Partial<SetOp> = {}) {
    if (!this.writable) throw new Error("Esta campanha não aceita registros (encerrada ou sem permissão).");
    const key = kind === "answer" ? `${extra.recordId}:${extra.criterionId ? `t:${extra.criterionId}` : `o:${extra.ownCriterionId}`}` : id;
    const entityKey = `${kind}:${key}`;
    const current = this.entityFields(kind, key);
    const open = [...this.items].reverse().find((i) => i.entityKey === entityKey && i.status !== "rejected" && !this.inFlight.has(i.opId));
    let item: OutboxItem;
    if (open) {
      const op = open.op as SetOp;
      const base = op.base === null ? null : { ...Object.fromEntries(Object.keys(changes).filter((f) => !(f in op.base!)).map((f) => [f, current?.[f] ?? null])), ...op.base };
      item = { ...open, op: { ...op, at: new Date().toISOString(), base, changes: { ...op.changes, ...changes } } };
    } else {
      const op: SetOp = {
        opId: newId(), kind: `${kind}.set` as SetOp["kind"], at: new Date().toISOString(), id: kind === "answer" ? key : id,
        base: current ? Object.fromEntries(Object.keys(changes).map((f) => [f, current[f] ?? null])) : null, changes, ...extra,
      };
      item = { opId: op.opId, campaignId: this.campaignId, userId: this.pkg.me.id, seq: Date.now() * 1000 + (this.items.length % 1000), entityKey, status: "pending", op, createdAt: op.at };
    }
    const merged = { ...(current ?? {}), ...(item.op as SetOp).changes };
    item.status = Object.keys(this.problemsFor(kind, key, merged)).length ? "draft" : "pending";
    await idb.putOps([item]);
    this.items = open ? this.items.map((i) => (i.opId === open.opId ? item : i)) : [...this.items, item];
    this.sync = { ...this.sync, lastSaved: new Date().toISOString() };
    this.changed();
    if (item.status === "pending") this.schedule();
  }

  /** Foto, anotação ou áudio: o arquivo fica no aparelho até o servidor confirmar o recebimento. */
  async addFile(op: Omit<FileOp, "opId" | "at">, blob: Blob) {
    if (!this.writable) throw new Error("Esta campanha não aceita registros.");
    const full: FileOp = { ...op, opId: newId(), at: new Date().toISOString() };
    await idb.putFile(op.id, blob);
    const item: OutboxItem = { opId: full.opId, campaignId: this.campaignId, userId: this.pkg.me.id, seq: Date.now() * 1000 + (this.items.length % 1000), entityKey: `${op.kind}:${op.id}`, status: "pending", op: full, createdAt: full.at };
    await idb.putOps([item]);
    this.items = [...this.items, item];
    this.sync = { ...this.sync, lastSaved: full.at };
    this.changed();
    this.schedule();
  }

  async discard(opId: string) {
    const it = this.items.find((i) => i.opId === opId);
    await idb.deleteOps([opId]);
    if (it && isFileOp(it.op)) await idb.deleteFile(it.op.id).catch(() => {});
    this.items = this.items.filter((i) => i.opId !== opId);
    this.changed();
  }

  schedule(ms = 1500) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.syncNow(); }, ms);
  }

  private async persist() {
    this.local = { ...this.local, pkg: this.pkg, savedAt: new Date().toISOString() };
    await idb.putCampaign(this.local);
  }

  private async handle(results: OpResult[]) {
    const me = this.pkg.me.name;
    const done: string[] = []; const rejected: OutboxItem[] = []; const notices: string[] = [];
    for (const r of results) {
      const it = this.items.find((i) => i.opId === r.opId);
      if (!it) continue;
      if (r.result === "APPLIED" || (r.result === "DUPLICATE" && !r.message)) { this.pkg = applyOp(this.pkg, it.op, me); done.push(it.opId); }
      else if (r.result === "CONFLICT") { this.pkg = applyOp(this.pkg, it.op, me, false, r.conflictFields ?? []); done.push(it.opId); notices.push(r.message ?? "Conflito registrado."); }
      else rejected.push({ ...it, status: "rejected", message: r.message ?? "Não aceito pelo servidor." });
    }
    await this.persist();
    if (rejected.length) await idb.putOps(rejected);
    if (done.length) await idb.deleteOps(done);
    this.items = this.items.filter((i) => !done.includes(i.opId)).map((i) => rejected.find((x) => x.opId === i.opId) ?? i);
    if (notices.length) this.sync = { ...this.sync, notices: [...this.sync.notices, ...notices].slice(-10) };
    this.changed();
  }

  /** RF-050: envia na ordem; para no primeiro erro de rede e retoma de onde parou na próxima vez. */
  async syncNow() {
    if (this.sync.syncing) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) { this.sync = { ...this.sync, online: false }; this.emit(); return; }
    this.sync = { ...this.sync, syncing: true, error: null }; this.emit();
    let sent = false;
    try {
      for (let guard = 0; guard < 500; guard++) {
        const queue = this.items.filter((i) => i.status === "pending" && i.userId === this.pkg.me.id);
        if (!queue.length) break;
        const first = queue[0];
        if (isFileOp(first.op)) {
          const blob = await idb.getFile(first.op.id);
          if (!blob) { await this.handle([{ opId: first.opId, result: "REJECTED", message: "O arquivo não está mais no aparelho." }]); continue; }
          const form = new FormData();
          form.append("op", JSON.stringify(first.op));
          form.append("file", blob, first.op.fileName);
          this.inFlight.add(first.opId);
          const r = await http<OpResult>(`/api/campaigns/${this.campaignId}/sync-file`, { method: "POST", body: form });
          await this.handle([r]);
        } else {
          const batch: OutboxItem[] = [];
          for (const i of queue) { if (isFileOp(i.op) || batch.length >= 50) break; batch.push(i); }
          batch.forEach((i) => this.inFlight.add(i.opId));
          const r = await http<{ results: OpResult[] }>(`/api/campaigns/${this.campaignId}/sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ops: batch.map((i) => i.op) }) });
          await this.handle(r.results);
        }
        this.inFlight.clear();
        sent = true;
      }
      if (sent || !this.sync.lastSync) await this.refresh();
      this.sync = { ...this.sync, lastSync: new Date().toISOString(), needLogin: false, online: true };
    } catch (e) {
      this.sync = { ...this.sync, error: FieldStore.describe(e), needLogin: FieldStore.isAuth(e), online: !(e instanceof NetworkError) && this.sync.online };
    } finally {
      this.inFlight.clear();
      this.sync = { ...this.sync, syncing: false };
      this.changed();
    }
  }

  /** Baixa a cópia atualizada do servidor (dados de outras pessoas, conflitos) mantendo o que ainda não foi enviado. */
  async refresh() {
    const pkg = await http<Pkg>(`/api/campaigns/${this.campaignId}/package`);
    this.pkg = pkg;
    await this.persist();
    this.changed();
  }

  async markShellReady() {
    this.local = { ...this.local, shellCachedAt: new Date().toISOString() } as LocalCampaign;
    await idb.putCampaign({ ...this.local, pkg: this.pkg });
    this.sync = { ...this.sync, shellReady: true }; this.emit();
  }

  async resolveConflict(id: string, choice: "SERVER" | "CLIENT") {
    await http(`/api/sync-conflicts/${id}/resolve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ choice }) });
    await this.refresh();
  }

  dismissNotices() { this.sync = { ...this.sync, notices: [] }; this.emit(); }

  /** Remove a campanha do aparelho (só sem pendências), liberando espaço. */
  async removeFromDevice() {
    if (this.items.length) throw new Error("Há registros ainda não enviados. Sincronize ou descarte antes de remover.");
    for (const p of this.pkg.photos as PhotoE[]) { await idb.deleteFile(p.id).catch(() => {}); if (p.annotationLocalId) await idb.deleteFile(p.annotationLocalId).catch(() => {}); }
    for (const a of this.pkg.audios) await idb.deleteFile(a.id).catch(() => {});
    await idb.deleteCampaign(this.campaignId);
  }
}
