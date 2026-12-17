# Publicar o SIIGP no Railway (plano Hobby)

Este guia vale para a branch **`Railway`**. No projeto do Railway ficam três peças:

| Peça | Para quê |
|---|---|
| Serviço **siigp** (esta branch do GitHub) | Roda o sistema (Next.js) |
| **PostgreSQL** do Railway | Banco de dados |
| **Volume** montado em `/data` | Fotos, anexos e relatórios emitidos (sobrevivem a novos deploys) |

O que esta branch faz sozinha a cada deploy (`npm start` → `scripts/railway-start.ts`):
1. confere as variáveis e se os anexos estão no volume. Se não houver volume, o sistema **não sobe** e diz o motivo no log, para não perder fotos;
2. aplica as migrações pendentes no banco;
3. cria a organização e o primeiro administrador, se ainda não existirem;
4. inicia o sistema na porta que o Railway define.

Por isso não é preciso configurar "Pre-deploy command": no Railway ele roda em outro contêiner, sem o volume.

## Passo 1 — Criar o projeto com o código

1. Em railway.com, clique em **New Project › Deploy from GitHub repo** e escolha o repositório do SIIGP (dê acesso ao GitHub se ele pedir).
2. Abra o serviço criado e vá em **Settings › Source**. Em **Branch**, escolha **`Railway`**.
3. Renomeie o serviço para `siigp` (Settings, no topo), se quiser.

O primeiro deploy pode falhar enquanto os passos abaixo não estiverem prontos. Isso é esperado.

## Passo 2 — Criar o banco

No projeto, clique em **+ New › Database › PostgreSQL**. O Railway cria o serviço **Postgres**.

## Passo 3 — Criar o volume dos anexos

1. Clique com o botão direito no serviço **siigp** (ou use **+ New › Volume**) e escolha **Attach volume**.
2. Em **Mount path**, digite **`/data`**.

No plano Hobby o volume tem 5 GB.

## Passo 4 — Variáveis do serviço siigp

Abra o serviço **siigp › Variables › Raw Editor** e cole, trocando os valores entre `< >`:

```
DATABASE_URL=${{Postgres.DATABASE_URL}}
SESSION_SECRET=<texto aleatório com 48 caracteres ou mais>
COOKIE_SECURE=true
STORAGE_DIR=/data/storage
SEED_ORG_NAME=<nome da sua organização>
SEED_ADMIN_NAME=<seu nome>
SEED_ADMIN_EMAIL=<seu e-mail de login>
SEED_ADMIN_PASSWORD=<senha forte, mínimo 12 caracteres>
```

- `${{Postgres.DATABASE_URL}}` é uma referência: o Railway preenche com o endereço interno do banco. Se você deu outro nome ao serviço do banco, troque `Postgres` por esse nome.
- **Para gerar o `SESSION_SECRET`** no Windows (PowerShell):
  ```powershell
  $b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
  ```
  No Linux ou macOS: `openssl rand -base64 48`. Não troque esse valor depois, porque isso desconecta todo mundo.
- **O administrador é criado só uma vez.** Mudar `SEED_ADMIN_PASSWORD` depois não altera um administrador que já existe. Depois do primeiro acesso, você pode apagar essa variável.

Clique em **Deploy** (ou **Apply changes**) para salvar.

## Passo 5 — Verificação de saúde (recomendado)

Em **siigp › Settings › Deploy**:
- **Healthcheck Path:** `/api/health`
- **Custom Start Command:** deixe **vazio** (o padrão é `npm start`).
- **Pre-deploy Command:** deixe **vazio**.

## Passo 6 — Endereço público

Em **siigp › Settings › Networking**, clique em **Generate Domain**. O endereço fica parecido com `https://siigp-production-xxxx.up.railway.app`. Se tiver domínio próprio, use **Custom Domain**.

## Passo 7 — Conferir

1. Em **Deployments › View logs**, o deploy deve mostrar:
   ```
   [siigp] Anexos em /data/storage
   [siigp] Migrações aplicadas: 30 (...)
   Administrador criado: <seu e-mail>
   [siigp] Iniciando o Next.js na porta ...
   ```
2. Abra `https://<seu-endereço>/api/health`. A resposta esperada é `{"status":"ok","anexos":"permanente"}`.
3. Entre no sistema com o e-mail e a senha do passo 4.

## Depois de publicado

- **Atualizar:** faça commit e push na branch `Railway`. O Railway publica sozinho e aplica as migrações novas ao iniciar.
- **Trazer novidades da `main`:**
  ```bash
  git checkout Railway
  git merge main
  git push
  ```
- **Catálogo técnico inicial (opcional),** pela CLI do Railway (`npm i -g @railway/cli`, depois `railway login` e `railway link` na pasta do projeto):
  ```bash
  railway ssh            # abre um terminal dentro do serviço siigp
  npm run db:seed:catalog
  exit
  ```
  Na primeira vez, o `railway ssh` pede para cadastrar uma chave SSH. Não use `--demo` nem `db:seed:demo` em produção.
- **App de campo sem internet:** funciona, porque o endereço do Railway é HTTPS.

## Cópia de segurança

Segundo o suporte do Railway, os **backups automáticos de volume e do PostgreSQL** (aba **Backups**) **não estão disponíveis no Hobby**, só no Pro. Confira na sua conta: se a aba Backups aparecer liberada, ative um agendamento diário no **Postgres** e no **siigp**.

Sem ela, use a cópia do próprio sistema, que leva o banco e os anexos juntos:

1. Gere a cópia dentro do serviço:
   ```bash
   railway ssh
   npm run backup -- --out /data/backups/siigp-2026-12-17.zip
   npm run backup -- --verify /data/backups/siigp-2026-12-17.zip
   exit
   ```
2. **Leve a cópia para fora do Railway.** Uma cópia que só existe no mesmo volume não protege contra a perda dele. Num terminal **Git Bash**, **Prompt de Comando** ou macOS/Linux (não use o Windows PowerShell 5, que corrompe arquivos binários nesse tipo de redirecionamento):
   ```bash
   railway ssh -- cat /data/backups/siigp-2026-12-17.zip > siigp-2026-12-17.zip
   ```
   Depois confira no seu computador: `npm run backup -- --verify siigp-2026-12-17.zip`.
3. Apague as cópias antigas de `/data/backups`, porque elas ocupam os 5 GB do volume.

Não consegui testar o `railway ssh` aqui. Se o download pelo passo 2 não funcionar, me avise que preparo outra forma.

Restaurar: veja "Cópia de segurança (RF-166)" no README. A restauração é feita num banco **vazio**, por exemplo um segundo PostgreSQL criado no mesmo projeto.

## Custos

- O Hobby inclui um valor de uso por mês; o que passar disso é cobrado pelo uso de CPU, memória, volume e tráfego.
- Neste plano o serviço fica sempre ligado, sem "dormir". Acompanhe em **Usage** no painel. Os valores mudam; confira em railway.com/pricing.

## Problemas comuns

| Sintoma no log | Causa provável | O que fazer |
|---|---|---|
| `os anexos iriam para ..., que NÃO é um volume` | Volume não criado ou montado em outro caminho | Passo 3, com Mount path `/data`, e novo deploy |
| `DATABASE_URL não está definida` | Variável ausente | Passo 4 |
| `SESSION_SECRET precisa ter pelo menos 32 caracteres` | Segredo curto ou vazio | Passo 4 |
| `o seed falhou` com "Defina SEED_ADMIN_PASSWORD" | Primeiro deploy sem senha do administrador | Passo 4 |
| `ECONNREFUSED` ou `ENOTFOUND postgres.railway.internal` | Banco ainda subindo ou nome do serviço diferente | Aguarde e faça **Redeploy**; confira o nome em `${{...DATABASE_URL}}` |
| `Falha na migration ...` | Migração falhou no meio | Copie a mensagem do log e me envie; nada é aplicado pela metade |
| Login não mantém a sessão | Acesso por `http://` | Use sempre `https://` |
| `/api/health` responde `"anexos":"temporario"` | Anexos fora do volume | Confira `STORAGE_DIR=/data/storage` e o volume |

## Alternativa: criar tudo pela CLI (infraestrutura como código)

O arquivo `.railway/railway.ts` descreve as mesmas peças (banco, volume, serviço, variáveis, verificação de saúde). Ele gera o `SESSION_SECRET` e uma senha inicial do administrador, que você vê em **Variables**.

```bash
npm i -g @railway/cli     # versão 5.42.1 ou mais nova
railway login
railway link              # escolha o projeto
railway config plan       # mostra o que vai ser criado
railway config apply
```

Depois, gere o domínio (passo 6) e troque `SEED_ADMIN_EMAIL` em Variables antes do primeiro acesso.

Não consegui rodar `railway config plan` aqui, porque ele precisa da sua conta. O arquivo foi conferido contra os tipos do pacote `railway` 3.23.1. Se o `plan` apontar algum erro, siga pelo painel (passos 1 a 7).

O antigo `railway.json` não é usado: o Railway descontinuou esse formato e não o lê para serviços novos.
