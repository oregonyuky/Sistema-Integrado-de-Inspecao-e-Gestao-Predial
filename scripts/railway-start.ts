/**
 * Início do SIIGP no Railway (`npm start` nesta branch).
 *
 * 1. Confere as variáveis obrigatórias e o volume dos anexos.
 * 2. Aplica as migrações pendentes (sem binários do Prisma; uma por vez, com trava no banco).
 * 3. Cria a organização e o primeiro administrador, se ainda não existirem (prisma/seed.ts).
 * 4. Sobe o Next.js na porta que o Railway define (PORT).
 *
 * Migrações e seed rodam aqui, e não num "pre-deploy", porque o pre-deploy do Railway roda em
 * outro contêiner, sem o volume montado.
 */
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { applyMigrations } from "./db-apply";
import { storageIsPersistent, storageRoot } from "../src/server/storage";

const log = (m: string) => console.log(`[siigp] ${m}`);
function fail(m: string): never {
  console.error(`[siigp] ERRO: ${m}`);
  process.exit(1);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) fail("DATABASE_URL não está definida. No serviço do SIIGP, crie a variável DATABASE_URL = ${{Postgres.DATABASE_URL}}.");
  if ((process.env.SESSION_SECRET ?? "").length < 32) fail("SESSION_SECRET precisa ter pelo menos 32 caracteres aleatórios (veja docs/DEPLOY-RAILWAY.md, passo 4).");

  const dir = storageRoot();
  if (!storageIsPersistent()) {
    if (process.env.ALLOW_EPHEMERAL_STORAGE !== "true")
      fail(`os anexos iriam para ${dir}, que NÃO é um volume e é apagado a cada deploy. Crie um volume no serviço (Mount path: /data) e faça um novo deploy. Para testar mesmo assim, defina ALLOW_EPHEMERAL_STORAGE=true.`);
    log(`ATENÇÃO: anexos em disco temporário (${dir}); serão perdidos no próximo deploy.`);
  }
  fs.mkdirSync(dir, { recursive: true });
  log(`Anexos em ${dir}`);

  // Migrações com trava: se dois contêineres subirem juntos, um espera o outro.
  const lock = new Client({ connectionString: url });
  await lock.connect();
  try {
    await lock.query("SELECT pg_advisory_lock(472301)");
    const applied = await applyMigrations(url);
    log(applied.length ? `Migrações aplicadas: ${applied.length} (${applied[applied.length - 1]})` : "Banco já atualizado.");
  } finally {
    await lock.query("SELECT pg_advisory_unlock(472301)").catch(() => {});
    await lock.end();
  }

  const nm = path.join(process.cwd(), "node_modules");
  const seed = spawnSync(process.execPath, [path.join(nm, "tsx", "dist", "cli.mjs"), "prisma/seed.ts"], { stdio: "inherit", env: process.env });
  if (seed.status !== 0) fail("o seed falhou (veja a mensagem acima). No primeiro deploy, defina SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD (12+ caracteres).");

  const port = process.env.PORT || "3000";
  log(`Iniciando o Next.js na porta ${port}`);
  const next = spawn(process.execPath, [path.join(nm, "next", "dist", "bin", "next"), "start", "-H", "0.0.0.0", "-p", port], { stdio: "inherit", env: process.env });
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => next.kill(sig));
  next.on("exit", (code, signal) => process.exit(code ?? (signal ? 0 : 1)));
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
