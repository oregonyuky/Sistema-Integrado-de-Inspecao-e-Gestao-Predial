"use client";
/**
 * Armazenamento local do app de campo (IndexedDB). Sobrevive a fechar o navegador e a reiniciar o aparelho.
 * - campaigns: cópia da campanha baixada do servidor (pacote).
 * - outbox: alterações feitas no aparelho, na ordem, até o servidor confirmar.
 * - files: fotos, anotações e áudios ainda guardados no aparelho.
 */
import type { FieldOp } from "@/lib/field";
import type { CampaignPackage } from "@/server/services/field-sync";

export type Pkg = CampaignPackage;
export type LocalCampaign = { campaignId: string; userId: string; savedAt: string; pkg: Pkg };
export type OutboxItem = {
  opId: string; campaignId: string; userId: string; seq: number; entityKey: string;
  status: "draft" | "pending" | "rejected"; message?: string; op: FieldOp; createdAt: string;
};

const DB = "siigp-campo";
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore("campaigns", { keyPath: "campaignId" });
      const o = d.createObjectStore("outbox", { keyPath: "opId" });
      o.createIndex("campaign", "campaignId");
      d.createObjectStore("files");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { dbp = null; reject(r.error); };
  }));
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function store(name: string, mode: IDBTransactionMode = "readonly") {
  return (await open()).transaction(name, mode).objectStore(name);
}
/** Grava e só resolve quando a transação foi efetivada no disco. */
async function write(name: string, fn: (s: IDBObjectStore) => void) {
  const tx = (await open()).transaction(name, "readwrite");
  fn(tx.objectStore(name));
  await new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
}

export const idb = {
  getCampaign: async (id: string) => (await req((await store("campaigns")).get(id))) as LocalCampaign | undefined,
  listCampaigns: async () => (await req((await store("campaigns")).getAll())) as LocalCampaign[],
  putCampaign: (c: LocalCampaign) => write("campaigns", (s) => s.put(c)),
  deleteCampaign: (id: string) => write("campaigns", (s) => s.delete(id)),
  outbox: async (campaignId: string) => {
    const s = await store("outbox");
    const all = (await req(s.index("campaign").getAll(campaignId))) as OutboxItem[];
    return all.sort((a, b) => a.seq - b.seq);
  },
  putOps: (items: OutboxItem[]) => write("outbox", (s) => items.forEach((i) => s.put(i))),
  deleteOps: (ids: string[]) => write("outbox", (s) => ids.forEach((i) => s.delete(i))),
  getFile: async (key: string) => (await req((await store("files")).get(key))) as Blob | undefined,
  putFile: (key: string, b: Blob) => write("files", (s) => s.put(b, key)),
  deleteFile: (key: string) => write("files", (s) => s.delete(key)),
};

/** UUID também fora de HTTPS (crypto.randomUUID só existe em contexto seguro). */
export function newId(): string {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
