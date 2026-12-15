# Publicar o SIIGP no Render

Este guia vale para a branch **`Render`**. O arquivo [`render.yaml`](../render.yaml), na raiz, descreve tudo o que o Render cria (um "Blueprint"):

| Recurso | Nome no Render | Para quê |
|---|---|---|
| Serviço web Node | `siigp` | Roda o Next.js (`npm start`) |
| Disco permanente (5 GB) | `siigp-arquivos`, montado em `/var/data` | Anexos do histórico e fotos dos componentes (`STORAGE_DIR=/var/data/storage`) |
| PostgreSQL 16 | `siigp-db` | Banco de dados |

A cada versão publicada, o Render executa automaticamente:
1. **Build:** `npm ci && npm run build`
2. **Pré-deploy:** `npm run db:migrate && npm run db:seed`. Aplica as migrações novas e cria o administrador inicial, se ainda não existir. O seed **não** altera um administrador que já existe e **não** cria dados de demonstração.
3. **Início:** `npm start`, com verificação de saúde em `/api/health`.

## Custos

O Blueprint usa planos **pagos**: serviço `starter` e banco `basic-256mb`. Motivos:
- Só os planos pagos têm **disco permanente**. Sem ele, os anexos e as fotos se perdem a cada reinício.
- O banco gratuito do Render **expira após 30 dias**.

Os preços mudam: confira em render.com/pricing antes de criar. Para só testar de graça, veja "Variante gratuita" no fim deste guia.

## Passo a passo (primeira vez)

1. **Crie a conta** em render.com e conecte o seu GitHub. Dê acesso ao repositório `Sistema-Integrado-de-Inspecao-e-Gestao-Predial`.
2. No painel, clique em **New › Blueprint**.
3. Escolha o repositório e a branch **`Render`**. O Render lê o `render.yaml` e mostra os 3 recursos.
4. Preencha as variáveis pedidas (as marcadas `sync: false`):

   | Variável | Exemplo | Observação |
   |---|---|---|
   | `SEED_ORG_NAME` | `Minha Empresa de Inspeção` | Nome da organização |
   | `SEED_ADMIN_NAME` | `Felipe` | Nome do primeiro administrador |
   | `SEED_ADMIN_EMAIL` | `voce@empresa.com.br` | E-mail de login |
   | `SEED_ADMIN_PASSWORD` | *(uma senha forte)* | **Mínimo de 12 caracteres.** Guarde-a. |

   `SESSION_SECRET` é gerado pelo próprio Render. `DATABASE_URL` vem do banco criado, `STORAGE_DIR` já aponta para o disco e `COOKIE_SECURE=true` exige HTTPS, que o Render fornece.
5. Clique em **Apply** / **Deploy Blueprint**. O primeiro deploy demora alguns minutos.
6. Quando terminar, abra o endereço `https://siigp-xxxx.onrender.com` mostrado no serviço `siigp` e entre com o e-mail e a senha do passo 4.
7. Confira a saúde do serviço em `https://siigp-xxxx.onrender.com/api/health`. A resposta esperada é `{"status":"ok"}`.

## Depois de publicado

- **Atualizar:** faça commit e push na branch `Render`. O Render publica sozinho (`autoDeployTrigger: commit`), aplicando as migrações antes.
- **Trazer novidades da `main`:** `git checkout Render && git merge main && git push`.
- **Catálogo inicial (opcional):** no serviço `siigp`, abra **Shell** e rode `npm run db:seed:catalog`. **Não** use `--demo` nem `npm run db:seed:demo` em produção, porque eles criam dados fictícios.
- **Domínio próprio:** em Settings › Custom Domains.
- **Trocar a senha do admin:** o sistema ainda não tem uma tela de troca de senha. Mudar `SEED_ADMIN_PASSWORD` depois do primeiro deploy **não** altera a senha de um administrador que já existe.
- **Backups:**
  - O banco pago tem cópias automáticas no painel do Render; confira a retenção do seu plano.
  - O disco não é copiado pelo banco. Use os snapshots do disco no painel e confira a retenção.
- **Logs:** a aba Logs do serviço mostra os erros internos (`[siigp] erro interno: …`).

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Pré-deploy falha com "Defina SEED_ADMIN_PASSWORD…" | Senha vazia ou com menos de 12 caracteres | Ajuste em Environment e faça **Manual Deploy** |
| Pré-deploy falha com erro P3009 / P3018 | Uma migração falhou antes | Veja o log. Depois de corrigir: Shell › `npx prisma migrate resolve --rolled-back <nome>` e novo deploy |
| "Ocorreu um erro inesperado" em alguma tela | Ver o log `[siigp] erro interno` | Envie o trecho do log para diagnóstico |
| Fotos e anexos somem após reinício | Serviço sem disco (plano gratuito) | Use um plano pago com disco |
| Login não mantém a sessão | Acesso por `http://` com `COOKIE_SECURE=true` | Use sempre o endereço `https://` |

## Variante gratuita (só para testar)

Serve para mostrar o sistema por alguns dias, **sem guardar arquivos**. Os limites do plano gratuito:
- o serviço dorme após 15 minutos parado;
- o banco expira em 30 dias;
- anexos e fotos se perdem quando o serviço reinicia.

No `render.yaml` (numa cópia sua):
1. Troque `plan: starter` por `plan: free` e `plan: basic-256mb` por `plan: free`.
2. Remova o bloco `disk:` e a linha `preDeployCommand:`.
3. Troque o `buildCommand` por: `npm ci && npm run build && npm run db:migrate && npm run db:seed`.
4. Troque `STORAGE_DIR` por `./storage`.
