# Publicar o SIIGP de graça: Render + Neon

Este guia vale para a branch **`Render`** e não tem custo. O sistema usa duas peças gratuitas:

| Peça | Onde | Para quê |
|---|---|---|
| Serviço web gratuito | Render (`render.yaml`, nome `siigp`) | Roda o sistema (Next.js) |
| PostgreSQL gratuito | Neon (neon.com), criado à parte | Banco de dados **e** os anexos e fotos |

Por que não usar o banco gratuito do próprio Render: ele **expira após 30 dias**. O banco gratuito do Neon não tem prazo e não pede cartão.
Por que os arquivos vão para o banco: o serviço gratuito do Render **apaga os arquivos gravados em disco** a cada reinício. Com `STORAGE_DRIVER=database`, anexos e fotos ficam na tabela `stored_files` do PostgreSQL.

## Limites do plano gratuito

- **O serviço dorme após 15 minutos sem acesso.** O primeiro acesso depois disso leva cerca de 1 minuto, com uma tela de carregamento do Render.
- **O banco gratuito do Neon tem 1 GB por projeto.** Esse espaço é dividido entre os dados e os arquivos, e cada foto ou anexo pode ter até 15 MB.
  - Quando chega no limite, novos cadastros e envios falham até você liberar espaço ou mudar de plano. O Neon não cobra nada sozinho.
- **O Neon também desliga o banco quando ele fica parado.** Ele volta automaticamente no próximo acesso.
- **Sem backup automático garantido.** Faça cópias de vez em quando (veja "Backup" abaixo).

Os limites mudam: confira em render.com/pricing e neon.com/pricing.

## Passo 1 — Criar o banco no Neon

1. Crie uma conta em neon.com (pode entrar com o GitHub).
2. Crie um **projeto**, com Postgres 16 ou mais novo. Escolha a região **AWS US East (N. Virginia)**, perto do servidor do Render.
3. No painel do projeto, clique em **Connect**:
   - **Desligue** a opção *Connection pooling*. As migrações precisam da conexão **direta**, cujo endereço **não** tem `-pooler`.
   - Copie a *connection string*. Ela tem este formato:
     `postgresql://usuario:senha@ep-xxxx.us-east-1.aws.neon.tech/neondb?sslmode=require`
   - Se ela terminar com `&channel_binding=require`, apague esse trecho e mantenha só `?sslmode=require`.

## Passo 2 — Criar o serviço no Render

1. Crie uma conta em render.com e conecte o GitHub. Dê acesso ao repositório.
2. Clique em **New › Blueprint**, escolha o repositório e a branch **`Render`**.
3. Preencha as variáveis pedidas:

   | Variável | O que colocar |
   |---|---|
   | `DATABASE_URL` | A connection string **direta** do Neon (passo 1) |
   | `SEED_ORG_NAME` | Nome da sua organização |
   | `SEED_ADMIN_NAME` | Seu nome |
   | `SEED_ADMIN_EMAIL` | E-mail de login do primeiro administrador |
   | `SEED_ADMIN_PASSWORD` | Senha forte, **mínimo de 12 caracteres**. Guarde-a. |

   O Render gera o `SESSION_SECRET` sozinho.
4. Clique em **Deploy Blueprint**. O primeiro build leva alguns minutos e, no fim, aplica as migrações e cria o administrador.
5. Abra o endereço do serviço (`https://siigp-xxxx.onrender.com`) e entre com o e-mail e a senha que você definiu.
6. Confira a saúde do serviço em `/api/health`. A resposta esperada é `{"status":"ok"}`.

## Depois de publicado

- **Atualizar:** faça commit e push na branch `Render`. O Render publica sozinho e aplica as migrações novas no build.
- **Trazer novidades da `main`:** `git checkout Render && git merge main && git push`.
- **Catálogo inicial (opcional):** o plano gratuito não tem Shell. Rode o comando do seu computador, apontando para o banco do Neon. No PowerShell:
  ```powershell
  $env:DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require"; npm run db:seed:catalog
  ```
  Não use `--demo` nem `db:seed:demo` em produção.
- **Backup do banco** (dados e arquivos), do seu computador, com o PostgreSQL instalado:
  ```powershell
  pg_dump "postgresql://...neon.tech/neondb?sslmode=require" -Fc -f siigp-backup.dump
  ```
- **Mudar a senha do administrador:** o sistema ainda não tem uma tela de troca de senha. Mudar `SEED_ADMIN_PASSWORD` depois do primeiro deploy **não** altera um administrador que já existe.

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Build falha com "Defina SEED_ADMIN_PASSWORD…" | Senha vazia ou curta | Corrija em Environment e clique em **Manual Deploy** |
| Build falha em `prisma migrate deploy` (P1001, P1017 ou um erro de "advisory lock") | Connection string errada, ou do tipo *pooled* | Use a conexão **direta** do Neon (sem `-pooler`) com `?sslmode=require` |
| Build falha com P3009 / P3018 | Uma migração falhou antes | Do seu computador: `npx prisma migrate resolve --rolled-back <nome>` com o `DATABASE_URL` do Neon, depois **Manual Deploy** |
| Primeiro acesso demora | O serviço estava dormindo | Normal no plano gratuito |
| Envio de foto ou anexo falha com erro interno | Banco do Neon cheio (1 GB) | Veja o uso no painel do Neon |
| Login não mantém a sessão | Acesso por `http://` | Use sempre `https://` |

## Se um dia quiser pagar

O sistema também funciona com disco permanente (`STORAGE_DRIVER=disk`, o padrão) e banco do Render. Nesse caso:
- use `plan: starter` com um bloco `disk:` montado em `/var/data` e `STORAGE_DIR=/var/data/storage`;
- use `preDeployCommand: npm run db:migrate && npm run db:seed`;
- use um banco Render `basic-256mb`.

Os arquivos que já estão no banco continuam legíveis depois da troca.
