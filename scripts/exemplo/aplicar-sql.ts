/**
 * Aplica um arquivo SQL no banco do DATABASE_URL, sem precisar do psql instalado.
 * Uso: npm run db:exemplo                     (aplica prisma/exemplo/dados-exemplo-siigp.sql)
 *      npm run db:exemplo -- outro-arquivo.sql
 * Linhas de comando do psql (começadas por "\") são ignoradas.
 */
import "dotenv/config";
import fs from "node:fs";
import { Client } from "pg";

async function main() {
  const file = process.argv[2] ?? "prisma/exemplo/dados-exemplo-siigp.sql";
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = fs.readFileSync(file, "utf8").split("\n").filter((l) => !l.startsWith("\\")).join("\n");
  const c = new Client({ connectionString: url });
  c.on("notice", (n) => console.log(n.message));
  await c.connect();
  try {
    await c.query(sql);
    console.log(`Arquivo aplicado: ${file}`);
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}
main().catch((e) => { console.error(`ERRO: ${e instanceof Error ? e.message : e}`); process.exit(1); });
