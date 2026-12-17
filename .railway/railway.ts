/**
 * SIIGP no Railway — infraestrutura como código (opcional).
 *
 * Cria, num projeto do Railway: o PostgreSQL, o volume dos anexos e o serviço web ligado à branch "Railway".
 * Uso (com a CLI do Railway instalada e o projeto já criado):
 *   railway login && railway link
 *   railway config plan      # mostra o que vai mudar
 *   railway config apply     # aplica
 * Depois, no painel: Settings › Networking › Generate Domain (o domínio público não fica neste arquivo).
 *
 * Quem preferir fazer tudo pelo painel não precisa deste arquivo: veja docs/DEPLOY-RAILWAY.md.
 * O Railway NÃO lê esta pasta nos deploys; ela só é usada pelo comando `railway config`.
 */
import { defineRailway, github, postgres, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const db = postgres("Postgres");
  const anexos = volume("siigp-anexos", { sizeMB: 5000 });

  const web = service("siigp", {
    source: github("oregonyuky/Sistema-Integrado-de-Inspecao-e-Gestao-Predial", { branch: "Railway" }),
    build: "npm run build",
    start: "npm start",
    healthcheck: "/api/health",
    healthcheckTimeout: 300,
    volumeMounts: { "/data": anexos },
    env: {
      NODE_ENV: "production",
      DATABASE_URL: db.env.DATABASE_URL,
      SESSION_SECRET: { generator: "${{secret(64)}}", isSealed: true },
      COOKIE_SECURE: "true",
      STORAGE_DIR: "/data/storage",
      SEED_ORG_NAME: { defaultValue: "Minha Organização", description: "Nome da organização criada no primeiro deploy" },
      SEED_ADMIN_NAME: { defaultValue: "Administrador", description: "Nome do primeiro administrador" },
      SEED_ADMIN_EMAIL: { defaultValue: "admin@example.com", description: "E-mail de login do primeiro administrador (troque)" },
      // Senha inicial gerada (24 caracteres). Veja em Variables e troque-a depois do primeiro acesso.
      SEED_ADMIN_PASSWORD: { generator: "${{secret(24)}}", description: "Senha inicial do primeiro administrador" },
    },
  });

  return project("SIIGP", { resources: [db, anexos, web] });
});
