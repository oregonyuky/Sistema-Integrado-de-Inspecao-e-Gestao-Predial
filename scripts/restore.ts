/**
 * RF-166: restauração controlada de uma cópia de segurança, com conferência de integridade.
 *
 *   npm run restore -- --file backups/siigp-....zip --target-url postgresql://.../banco_vazio --target-storage ./storage-restaurado --confirm
 *
 * O banco de destino precisa estar VAZIO e com as MESMAS migrações (rode antes, nele: DATABASE_URL=... npm run db:apply).
 * A pasta de anexos de destino precisa estar vazia. Nada é sobrescrito: se qualquer conferência falhar, o banco fica como estava.
 */
import "dotenv/config";
import fs from "node:fs/promises";
import { restoreBackup } from "../src/server/backup";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const file = arg("--file"); const url = arg("--target-url"); const storage = arg("--target-storage");
  if (!file || !url || !storage) throw new Error("Informe --file, --target-url e --target-storage.");
  if (!process.argv.includes("--confirm")) throw new Error("Confirme com --confirm (a restauração grava dados no banco de destino).");
  if (process.env.DATABASE_URL && url === process.env.DATABASE_URL) console.warn("Atenção: o destino é o mesmo banco do DATABASE_URL. Ele precisa estar vazio.");
  const r = await restoreBackup(await fs.readFile(file), url, storage);
  const rows = r.tables.reduce((s, t) => s + t.rows, 0);
  console.log(`Restauração concluída e conferida: ${r.tables.length} tabelas (${rows} linhas) com conteúdo idêntico à cópia, ${r.sequences} sequências, ${r.files} anexos com SHA-256 conferido.`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
