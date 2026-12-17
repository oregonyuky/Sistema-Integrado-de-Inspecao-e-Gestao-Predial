/**
 * RF-166: gera a cópia de segurança (banco + anexos) num arquivo .zip conferível.
 *
 *   npm run backup                       → backups/siigp-AAAAMMDD-HHMMSS.zip
 *   npm run backup -- --out arquivo.zip
 *   npm run backup -- --verify arquivo.zip   → só confere o arquivo (SHA-256 de cada parte)
 *
 * Usa DATABASE_URL e a pasta de anexos (STORAGE_DIR; no Railway, o volume).
 */
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { createBackup, verifyBackup } from "../src/server/backup";
import { storageRoot } from "../src/server/storage";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const verify = arg("--verify");
  if (verify) {
    const r = await verifyBackup(await fs.readFile(verify));
    if (!r.ok) { console.error("Cópia com problemas:\n- " + r.problems.join("\n- ")); process.exit(1); }
    const m = r.manifest!;
    console.log(`Cópia íntegra: ${m.tables.length} tabelas, ${m.tables.reduce((s, t) => s + t.rows, 0)} linhas, ${m.files.length} anexos, gerada em ${m.createdAt}.`);
    return;
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const out = arg("--out") ?? path.join("backups", `siigp-${stamp}.zip`);
  const { data, manifest } = await createBackup(url, storageRoot());
  await fs.mkdir(path.dirname(path.resolve(out)), { recursive: true });
  await fs.writeFile(out, data, { mode: 0o600 });
  console.log(`Cópia gerada: ${out} (${(data.length / 1024 / 1024).toFixed(1)} MB) — ${manifest.tables.length} tabelas, ${manifest.tables.reduce((s, t) => s + t.rows, 0)} linhas, ${manifest.files.length} anexos.`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
