import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { Client } from "pg";

/**
 * MOD-15 — RF-166: cópia de segurança e restauração controlada.
 *
 * A cópia é um arquivo .zip com:
 *  - manifest.json: versão do formato, migrações aplicadas, e para cada tabela o número de linhas, o SHA-256 do arquivo
 *    de dados e uma "impressão digital" do conteúdo calculada pelo próprio PostgreSQL; valores das sequências;
 *    lista dos anexos com tamanho e SHA-256.
 *  - data/<tabela>.json: as linhas de cada tabela (instantâneo consistente: uma única transação REPEATABLE READ).
 *  - files/<chave>: os anexos do armazenamento (STORAGE_DIR).
 *
 * A restauração só acontece num banco **vazio** com as **mesmas migrações** e numa pasta de anexos vazia.
 * Os dados entram numa única transação, com os gatilhos de regra desligados apenas durante a carga
 * (as chaves estrangeiras, unicidades e CHECKs continuam valendo). Antes de confirmar, o número de linhas e a
 * impressão digital de cada tabela são recalculados no banco restaurado e comparados com a cópia;
 * qualquer diferença desfaz tudo. Os anexos são gravados e conferidos pelo SHA-256.
 */

export const BACKUP_FORMAT = "siigp-backup/1";
type TableInfo = { name: string; rows: number; fileSha256: string; fingerprint: string };
export type Manifest = {
  format: string; createdAt: string; database: string; serverVersion: string;
  migrations: string[]; tables: TableInfo[]; sequences: { name: string; table: string; column: string; value: string; isCalled: boolean }[];
  files: { key: string; size: number; sha256: string }[];
};

const sha256 = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest("hex");
const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;

async function connect(url: string) {
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query("SET TIME ZONE 'UTC'; SET extra_float_digits = 3; SET DateStyle = 'ISO, YMD'; SET IntervalStyle = 'iso_8601'");
  return c;
}

async function listTables(c: Client) {
  const r = await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`);
  return r.rows.map((x) => x.tablename as string);
}

/** Impressão digital do conteúdo: MD5 das linhas em JSON, ordenadas, calculada pelo PostgreSQL. */
async function fingerprint(c: Client, table: string) {
  const r = await c.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x, E'\\n' ORDER BY x), '')) AS h FROM (SELECT row_to_json(t)::text AS x FROM ${qi(table)} t) s`);
  return { rows: r.rows[0].n as number, fingerprint: r.rows[0].h as string };
}

async function sequences(c: Client) {
  const r = await c.query(`
    SELECT s.relname AS name, t.relname AS "table", a.attname AS "column"
    FROM pg_class s JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i') JOIN pg_class t ON t.oid = d.refobjid
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid JOIN pg_namespace n ON n.oid = s.relnamespace
    WHERE s.relkind = 'S' AND n.nspname = 'public' ORDER BY s.relname`);
  const out: Manifest["sequences"] = [];
  for (const s of r.rows) {
    const v = await c.query(`SELECT last_value::text AS v, is_called FROM ${qi(s.name)}`);
    out.push({ name: s.name, table: s.table, column: s.column, value: v.rows[0].v, isCalled: v.rows[0].is_called });
  }
  return out;
}

async function walk(dir: string, base = dir): Promise<string[]> {
  let entries: import("node:fs").Dirent[];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
  const out: string[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full, base)));
    else if (e.isFile()) out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out.sort();
}

/** Gera a cópia de segurança do banco e dos anexos. */
export async function createBackup(databaseUrl: string, storageDir: string): Promise<{ data: Buffer; manifest: Manifest }> {
  const c = await connect(databaseUrl);
  const zip = new JSZip();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const migrations = (await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`)).rows.map((r) => r.migration_name as string);
    const tables: TableInfo[] = [];
    for (const t of await listTables(c)) {
      const json = (await c.query(`SELECT coalesce(json_agg(t), '[]'::json)::text AS j FROM ${qi(t)} t`)).rows[0].j as string;
      const fp = await fingerprint(c, t);
      zip.file(`data/${t}.json`, json);
      tables.push({ name: t, rows: fp.rows, fileSha256: sha256(json), fingerprint: fp.fingerprint });
    }
    const seqs = await sequences(c);
    const db = (await c.query("SELECT current_database() AS d, current_setting('server_version') AS v")).rows[0];
    await c.query("COMMIT");
    const files: Manifest["files"] = [];
    for (const key of await walk(path.resolve(storageDir))) {
      const data = await fs.readFile(path.join(path.resolve(storageDir), key));
      zip.file(`files/${key}`, data);
      files.push({ key, size: data.length, sha256: sha256(data) });
    }
    const manifest: Manifest = { format: BACKUP_FORMAT, createdAt: new Date().toISOString(), database: db.d, serverVersion: db.v, migrations, tables, sequences: seqs, files };
    zip.file("manifest.json", JSON.stringify(manifest, null, 2));
    return { data: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } }), manifest };
  } finally {
    await c.end();
  }
}

/** Confere o arquivo de cópia (formato e SHA-256 de cada parte) sem restaurar nada. */
export async function verifyBackup(data: Buffer) {
  const problems: string[] = [];
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(data); } catch { return { ok: false, problems: ["O arquivo não é uma cópia de segurança válida (zip ilegível)."], manifest: null }; }
  const mf = zip.file("manifest.json");
  if (!mf) return { ok: false, problems: ["manifest.json ausente."], manifest: null };
  let manifest: Manifest;
  try { manifest = JSON.parse(await mf.async("string")); } catch { return { ok: false, problems: ["manifest.json ilegível."], manifest: null }; }
  if (manifest.format !== BACKUP_FORMAT) problems.push(`Formato desconhecido: ${manifest.format}.`);
  for (const t of manifest.tables ?? []) {
    const f = zip.file(`data/${t.name}.json`);
    if (!f) { problems.push(`Dados da tabela ${t.name} ausentes.`); continue; }
    const text = await f.async("string");
    if (sha256(text) !== t.fileSha256) problems.push(`Dados da tabela ${t.name} alterados (SHA-256 diferente).`);
  }
  for (const x of manifest.files ?? []) {
    const f = zip.file(`files/${x.key}`);
    if (!f) { problems.push(`Anexo ${x.key} ausente.`); continue; }
    const b = await f.async("nodebuffer");
    if (b.length !== x.size || sha256(b) !== x.sha256) problems.push(`Anexo ${x.key} alterado (SHA-256 diferente).`);
  }
  return { ok: problems.length === 0, problems, manifest };
}

/** Ordem de carga: tabelas referenciadas antes das que as referenciam (autorreferências vão no mesmo comando). */
async function loadOrder(c: Client, tables: string[]) {
  const r = await c.query(`
    SELECT c1.relname AS child, c2.relname AS parent FROM pg_constraint k
    JOIN pg_class c1 ON c1.oid = k.conrelid JOIN pg_class c2 ON c2.oid = k.confrelid JOIN pg_namespace n ON n.oid = c1.relnamespace
    WHERE k.contype = 'f' AND n.nspname = 'public' AND c1.oid <> c2.oid`);
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const e of r.rows) deps.get(e.child)?.add(e.parent);
  const order: string[] = []; const done = new Set<string>();
  while (order.length < tables.length) {
    const next = tables.filter((t) => !done.has(t) && [...deps.get(t)!].every((p) => done.has(p) || !deps.has(p)));
    if (!next.length) throw new Error("Há dependência circular entre tabelas; a restauração automática não é possível.");
    for (const t of next) { order.push(t); done.add(t); }
  }
  return order;
}

export type RestoreReport = { tables: { name: string; rows: number; ok: boolean }[]; files: number; sequences: number };

/**
 * Restaura a cópia num banco vazio e numa pasta de anexos vazia, conferindo a integridade.
 * Lança erro (e não deixa nada gravado no banco) se a cópia estiver alterada, o destino não estiver vazio,
 * as migrações forem diferentes ou a conferência final não bater.
 */
export async function restoreBackup(data: Buffer, targetUrl: string, targetStorageDir: string): Promise<RestoreReport> {
  const v = await verifyBackup(data);
  if (!v.ok || !v.manifest) throw new Error(`Cópia com problemas: ${v.problems.join(" ")}`);
  const m = v.manifest;
  const zip = await JSZip.loadAsync(data);
  const storage = path.resolve(targetStorageDir);
  if ((await walk(storage)).length) throw new Error(`A pasta de anexos de destino não está vazia: ${storage}`);

  const c = await connect(targetUrl);
  try {
    const migs = (await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`).catch(() => ({ rows: [] }))).rows.map((r) => r.migration_name as string);
    if (JSON.stringify(migs) !== JSON.stringify(m.migrations))
      throw new Error(`As migrações do destino (${migs.length}) não são as mesmas da cópia (${m.migrations.length}). Aplique as migrações da mesma versão do sistema no banco vazio e tente de novo.`);
    const tables = await listTables(c);
    const names = m.tables.map((t) => t.name);
    const missing = names.filter((t) => !tables.includes(t)); const extra = tables.filter((t) => !names.includes(t));
    if (missing.length || extra.length) throw new Error(`As tabelas do destino não conferem com a cópia (faltam: ${missing.join(", ") || "—"}; sobram: ${extra.join(", ") || "—"}).`);
    for (const t of tables) {
      const n = (await c.query(`SELECT EXISTS (SELECT 1 FROM ${qi(t)}) AS e`)).rows[0].e;
      if (n) throw new Error(`O banco de destino não está vazio (tabela ${t} tem dados). A restauração só é feita em banco vazio.`);
    }
    const order = await loadOrder(c, tables);
    const report: RestoreReport = { tables: [], files: 0, sequences: 0 };
    await c.query("BEGIN");
    try {
      for (const t of tables) await c.query(`ALTER TABLE ${qi(t)} DISABLE TRIGGER USER`);
      for (const t of order) {
        const json = await zip.file(`data/${t}.json`)!.async("string");
        await c.query(`INSERT INTO ${qi(t)} SELECT * FROM json_populate_recordset(NULL::${qi(t)}, $1::json)`, [json]);
      }
      for (const t of tables) await c.query(`ALTER TABLE ${qi(t)} ENABLE TRIGGER USER`);
      for (const s of m.sequences) {
        await c.query(`SELECT setval($1::regclass, $2::bigint, $3)`, [qi(s.name), s.value, s.isCalled]);
        report.sequences++;
      }
      // Conferência no banco restaurado, antes de confirmar.
      for (const t of m.tables) {
        const fp = await fingerprint(c, t.name);
        const ok = fp.rows === t.rows && fp.fingerprint === t.fingerprint;
        report.tables.push({ name: t.name, rows: fp.rows, ok });
      }
      const bad = report.tables.filter((t) => !t.ok);
      if (bad.length) throw new Error(`A conferência falhou nas tabelas: ${bad.map((t) => t.name).join(", ")}. Nada foi gravado.`);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    }
  } finally {
    await c.end();
  }
  const report2 = { files: 0 };
  for (const x of m.files) {
    const b = await zip.file(`files/${x.key}`)!.async("nodebuffer");
    const full = path.resolve(storage, x.key);
    if (!full.startsWith(storage + path.sep)) throw new Error(`Chave de anexo inválida: ${x.key}`);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, b, { mode: 0o600 });
    if (sha256(await fs.readFile(full)) !== x.sha256) throw new Error(`Anexo ${x.key} gravado com conteúdo diferente.`);
    report2.files++;
  }
  // Recalcula o relatório final (as tabelas já foram conferidas dentro da transação).
  const c2 = await connect(targetUrl);
  try {
    const tables: RestoreReport["tables"] = [];
    for (const t of m.tables) { const fp = await fingerprint(c2, t.name); tables.push({ name: t.name, rows: fp.rows, ok: fp.rows === t.rows && fp.fingerprint === t.fingerprint }); }
    return { tables, files: report2.files, sequences: m.sequences.length };
  } finally {
    await c2.end();
  }
}
