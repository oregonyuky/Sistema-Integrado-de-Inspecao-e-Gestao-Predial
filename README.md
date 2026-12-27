# Sistema Integrado de Inspecao e Gestao-Predial

O objetivo futuro da plataforma é permitir que engenheiros realizem inspeções prediais, registrem ocorrências, caracterizem manifestações patológicas, realizem diagnósticos, elaborem laudos técnicos, planos de manutenção, planos de reforma e disponibilizem dashboards gerenciais aos clientes.

> **Branch `Railway`:** versão preparada para publicar no Railway (plano Hobby), com PostgreSQL do Railway e volume para os anexos. Passo a passo em [docs/DEPLOY-RAILWAY.md](docs/DEPLOY-RAILWAY.md). Nesta branch, `npm start` aplica as migrações, cria o primeiro administrador e inicia o sistema (`scripts/railway-start.ts`). Para rodar localmente sem isso, use `npm run start:next`.

---

# Módulo RF01 — Cadastro e Gestão de Empreendimentos

## Como executar
```bash
cp .env.example .env            # ajuste DATABASE_URL, SESSION_SECRET (≥32 caracteres), SEED_*
npm install
npx prisma generate
npm run db:migrate              # prisma migrate deploy  (alternativa sem binários do Prisma: npm run db:apply)
npm run db:seed                 # cria organização + usuário ADMIN a partir de SEED_*
npm run db:seed:demo            # (opcional) dados de demonstração: "Condomínio Residencial Atenas"
npm run db:seed:catalog         # (opcional, MOD-02) catálogo inicial genérico; com --demo também cria componentes e a árvore NH01–NH05 de exemplo no ATENAS
npm run dev                     # http://localhost:3000   |   produção: npm run build && npm start
npm test                        # exige TEST_DATABASE_URL apontando para um banco VAZIO/descartável (é resetado!)
```
Anexos são gravados em `STORAGE_DIR` (fora de `public/`) e só são servidos por `/api/attachments/:id`, autenticado.

> 📖 Guia completo de todas as telas (RF01, MOD-02, melhorias, MOD-03 a MOD-12 e MOD-14): **[README-TELAS.md](README-TELAS.md)**

## Telas do sistema e como funcionam

As capturas abaixo foram tiradas do sistema rodando com os dados de demonstração (`npm run db:seed:demo`).

### Entrada (login)
![Login](docs/screenshots/01-login.png)

Acesso com e-mail e senha. A sessão fica num cookie protegido (HttpOnly) e expira em 8 horas. Após várias tentativas erradas o acesso é bloqueado por alguns minutos. Todo dado é isolado por organização: cada usuário só enxerga os registros da própria organização.

### Perfis de acesso
| Perfil | O que pode |
|---|---|
| Administrador | Tudo, inclusive desativar e reativar clientes e empreendimentos |
| Editor | Criar e editar cadastros, estrutura, responsáveis e histórico |
| Consulta | Somente ler. Dados pessoais (CPF, e-mail e telefone de pessoa física) aparecem parcialmente ocultos (LGPD) |

As permissões são conferidas no servidor, não apenas escondendo botões.

### Empreendimentos (lista)
![Lista de empreendimentos](docs/screenshots/02-empreendimentos.png)

Lista paginada com busca por nome, código ou cidade e filtros por tipo e situação (ativos, inativos, todos). De cada linha é possível abrir, editar e desativar. Desativar sempre pede confirmação e nunca apaga dados: o empreendimento fica somente para consulta e pode ser reativado.

### Clientes
![Lista de clientes](docs/screenshots/03-clientes.png)

Cadastro de pessoas físicas e jurídicas. A busca aceita nome, nome fantasia ou CPF/CNPJ. CPF e CNPJ são validados (inclusive o CNPJ alfanumérico) e não podem se repetir dentro da organização. Um cliente com empreendimentos aparece com a contagem deles.

![Validação do formulário de cliente](docs/screenshots/04-cliente-formulario-validacao.png)

O formulário é dividido em seções (identificação, contato, endereço, observações), marca os campos obrigatórios com asterisco e mostra a mensagem de erro junto de cada campo. Dentro do cliente aparece a lista dos empreendimentos dele.

### Visão geral do empreendimento
![Visão geral](docs/screenshots/05-visao-geral.png)

Todo empreendimento tem quatro abas: Visão geral, Estrutura física, Responsáveis e Histórico. A visão geral mostra os indicadores (edificações, pavimentos, ambientes, unidades privativas e áreas comuns) **calculados na hora a partir dos registros**, nunca digitados à mão. Mostra também dados gerais, caracterização técnica (a idade da edificação é calculada pelo ano de construção; se ele não existir, usa a idade estimada informada), os responsáveis vigentes e a data da última atualização.

### Formulário do empreendimento
![Formulário do empreendimento](docs/screenshots/06-empreendimento-formulario.png)

Três seções navegáveis pelas abas no topo: dados básicos (cliente, código único, nome, tipo), endereço e localização, e caracterização técnica (áreas, ano, uso, tipologia, sistema construtivo, ampliações e reformas). Seções com erro ficam marcadas com um ponto vermelho.

### Estrutura física
![Estrutura física](docs/screenshots/07-estrutura-fisica.png)

Árvore hierárquica: **edificação → pavimento → ambiente/área/unidade → itens internos**. Também aceita áreas sem edificação (piscina, jardins, estacionamento). Ao clicar num item, o painel da direita mostra o caminho, tipo, classificação (área comum, privativa ou não classificada), medidas e as ações:

- **Criar** no nível certo: nova edificação, novo pavimento, novo item dentro do selecionado. Unidades privativas guardam só tipo e área, sem dados de moradores.
- **Editar**, **reordenar** (setas) e **buscar** por nome ou código (a busca mostra o item com seus níveis acima).
- **Desativar** o item desativa também o que está dentro dele, após confirmação. Nada é apagado e dá para reativar.
- Códigos são únicos dentro de cada edificação.

![Mover item](docs/screenshots/08-mover-item.png)

**Mover** leva o item e tudo o que está dentro dele para outro local. O sistema impede mover um item para dentro dele mesmo e códigos repetidos no destino.

### Responsáveis
![Responsáveis](docs/screenshots/09-responsaveis.png)

Síndico, administradora, zelador, responsável técnico etc., cada um com função e **período** (início e término). O mesmo responsável não pode ter dois períodos sobrepostos na mesma função. É possível vincular alguém já cadastrado ou cadastrar um novo na hora, editar o vínculo e **desvincular** (encerrar na data escolhida). O filtro alterna entre vigentes, encerrados e todos. Responsáveis são contatos do empreendimento, não usuários do sistema. A tela "Responsáveis" do menu lateral é o cadastro geral dessas pessoas.

### Histórico
![Histórico](docs/screenshots/10-historico.png)

Linha do tempo do empreendimento (construção, ampliação, reforma, mudança de uso, incidentes, ocorrências relevantes e atualizações cadastrais), com filtros por categoria e período e ordem crescente ou decrescente. Cada registro pode ter anexos (PDF, imagens, planilhas, documentos), com limite de 15 MB, baixados só por usuários autenticados. Registros **nunca são apagados**: são **anulados com um motivo obrigatório**, ficam visíveis ao marcar "Incluir anulados" e podem ser restaurados. Toda alteração fica registrada na auditoria.

### No celular
| Estrutura física | Lista de clientes |
|---|---|
| ![Estrutura no celular](docs/screenshots/11-mobile-estrutura.png) | ![Clientes no celular](docs/screenshots/12-mobile-clientes.png) |

A interface se adapta a telas pequenas: o menu lateral vira um botão "Menu", as tabelas viram cartões e a árvore e o painel de detalhes ficam empilhados.

## Pendências e limitações reais
- Limite de tentativas de login é em memória (um processo); em produção com várias instâncias use Redis/gateway.
- Anexos em disco local; em produção usar armazenamento de objetos com acesso privado.
- Não há tela de gestão de usuários (fora do RF01); usuários são criados por seed/SQL.
- Sem exclusão física de cadastros (por desenho); a árvore não oferece "excluir", apenas desativar.
- Testes de interface são scripts Playwright ad hoc (não versionados como suíte); a cobertura automatizada versionada é de serviços/API/banco.
- Seletor de cliente no formulário de empreendimento lista os 50 primeiros ativos (com filtro por texto).
- Um vínculo de responsável encerrado "hoje" continua vigente até o fim do dia (a data de término vale inclusive).
- `npm run db:apply` foi criado porque o download dos binários do Prisma estava bloqueado no ambiente de desenvolvimento; em máquina normal use `npm run db:migrate` (não testado fora desse ambiente).
- Interface testada apenas no Chromium (desktop e 390 px); sem auditoria com leitor de tela.
- Fora do escopo (não implementado): inspeções, ocorrências, laudos, planos, dashboards e gestão de usuários.


---

# Módulo MOD-02 — Catálogo técnico e sistemas prediais (RF-011 a RF-022)

Telas explicadas em [README-TELAS.md](README-TELAS.md). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # aplica 2 migrações novas (20260201000000_catalog e ..._catalog_integrity)
npm run db:seed:catalog   # opcional: catálogo inicial genérico
npm run dev
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-011 | Catálogo mestre | Implementado |
| RF-012 | ID único e imutável do componente | Implementado (gerado e protegido por gatilho no banco) |
| RF-013 | Hierarquia sistema/subsistema/tipo/componente | Implementado |
| RF-014 | Componente vinculado a local do empreendimento | Implementado |
| RF-015 | Inclusão de itens | Implementado |
| RF-016 | Edição preservando referências | Implementado |
| RF-017 | Desativação sem apagar histórico | Implementado |
| RF-018 | Sistemas selecionados por empreendimento | Implementado |
| RF-019 | Biblioteca normativa (norma/edição/seção) e vínculo | Implementado |
| RF-020 | Critérios e formulário por tipo | Implementado (define o formulário; **não há ainda execução de inspeção**) |
| RF-021 | Manifestações e classificações distintas | Implementado |
| RF-022 | Histórico do componente | **PARCIAL**: só alterações de cadastro; inspeções/ocorrências dependem de RF-035/RF-037, não implementados |

## Tabelas e API
11 tabelas novas (`catalog_items`, `components`, `project_systems`, `norms`, `norm_editions`, `norm_sections`, `catalog_item_norm_sections`, `inspection_criteria`, `manifestations`, `technical_classifications`, `manifestation_classifications`) e 39 rotas novas (`/api/catalog`, `/api/components`, `/api/norms`, `/api/criteria`, `/api/manifestations`, `/api/classifications`, `/api/projects/:id/systems|components` e ações `deactivate`/`reactivate`).

## Testes executados
`npm test`: **132 testes passando** (81 do RF01 + 51 do MOD-02) contra PostgreSQL real, incluindo gatilhos do banco, permissões e isolamento entre organizações. A interface foi percorrida por script Playwright (Chromium, desktop e 390 px) com criação de critério, subsistema e componente; esse script não está versionado.

## Limitações do MOD-02
- RF-022 parcial (acima).
- O tipo de um componente e o empreendimento dele não podem ser alterados depois de criados (decisão de projeto, para preservar histórico).
- Desativar/reativar itens do catálogo exige Administrador; não há exclusão física.
- O catálogo é por organização (não há catálogo global compartilhado).
- O seed do catálogo é genérico; das normas traz só código, título e ano, com a seção "1 – Escopo" como espaço reservado — **a equipe técnica deve cadastrar as seções reais**. Nenhum texto de norma foi transcrito.
- Sem importação/exportação em massa do catálogo; sem leitor de tela testado; verificado só no Chromium.

---

# Melhorias (dez/2026): tipos de área, intervenções e hierarquia NH01–NH05

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-3--melhorias-dez2026-tipos-de-área-intervenções-e-hierarquia-nh01nh05). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # aplica 4 migrações novas (20261201000000…, …000100_improvements, …000200_improvements_integrity, …000300_classification_level)
npm run db:seed:catalog   # opcional: acrescenta o sistema estrutural, campos técnicos de exemplo e, com --demo, a árvore NH no ATENAS
npm run dev
```

## O que foi feito
| Etapa | Pedido | Situação |
|---|---|---|
| 1 | Tipos de área sem edificação: manter os padrão e permitir "+ Novo tipo" no seletor, válido para toda a organização e para novos empreendimentos | Feito |
| 2 | Intervenções (Manutenção, Reforma, Demolição, Ampliação + tipos do usuário), com áreas por categoria (coberta, descoberta, subsolo + categorias do usuário) e vínculo com os componentes | Feito |
| 3 | Árvore NH01 bloco/local › NH02 pavimento › NH03 sistema por pavimento › NH04 tipo › NH05 componente | Feito |
| 3 | Sistemas de pavimentos diferentes ligados entre si (continuidade) | Feito, como **sistema integrado** |
| 3 | Parametrização do componente: campos técnicos por tipo, definidos no catálogo (opção A) | Feito |
| 3 | Parametrização da inspeção: critérios herdados do tipo + critérios próprios + dispensa de critério herdado | Feito |
| 3 | Fotos de identificação do componente | Feito |
| — | Registro de inspeção em campo com fotos e anomalias | **Não feito**: depende do módulo de inspeções (RF-035 em diante) |

## Decisões tomadas onde não havia resposta (podem ser revistas)
- **Intervenção** é um registro próprio (tipo, nome, datas, situação, local opcional), com áreas por categoria e componentes vinculados. Uma reforma na mesma área é outra intervenção.
- **Continuidade entre pavimentos** usa um "sistema integrado" com nome, que reúne os sistemas de cada pavimento, em vez de ligar pavimento a pavimento.
- **Critérios por componente**: o componente herda os do tipo e pode ter critérios próprios ou dispensar um herdado.
- **Tipos de área personalizados** só aparecem em "Nova área sem edificação" (primeiro nível do empreendimento).
- Sistemas (NH03) podem ser cadastrados em **pavimentos** e em **áreas de primeiro nível** (sem pavimento). Ambientes internos não recebem sistemas.
- NH01 ganhou os tipos de edificação **Área de lazer** e **Local específico**. Estacionamento já existia.

## Tabela de manifestações
A tabela tem uma coluna por dimensão (Gravidade, Origem, Urgência, além de Risco e Outra quando estão em uso). As classificações de gravidade, risco e urgência ganharam um **Nível (1 a 4)**, que define a barra e a cor. As classificações já cadastradas ficam sem nível até serem editadas. O `npm run db:seed:catalog` preenche o nível das classificações de exemplo que ele mesmo criou.

## Dados existentes
Nada é apagado nem convertido. Os componentes antigos continuam funcionando sem sistema de pavimento: podem ser ligados depois pela edição ("Pavimento › sistema"). O texto livre "Ampliações" do empreendimento foi mantido.

## Testes executados
`npm test`: **164 testes passando** (81 RF01 + 51 MOD-02 + 32 das melhorias) contra PostgreSQL real, incluindo gatilhos do banco, permissões e isolamento entre organizações. As 7 migrações foram aplicadas em um banco novo com um usuário **sem** permissão de criar no banco (o mesmo cenário do erro "permissão negada"). A interface foi percorrida por um script Playwright não versionado (Chromium, desktop e 390 px): criar tipo de área, árvore NH, novo componente no sistema, parametrização, critério próprio, foto, campos técnicos, intervenção com áreas e componente, sistemas integrados.

## Limitações das melhorias
- Não há execução de inspeção: os critérios definem o formulário, mas ainda não há onde responder, registrar anomalias ou fotografar em campo.
- Fotos ficam em disco local (`STORAGE_DIR`), como os anexos do histórico. Não há miniaturas nem compressão.
- O componente só tem um local. Uma tubulação que atravessa pavimentos é cadastrada por trecho em cada pavimento, e os trechos são ligados pelo sistema integrado.
- Ao editar uma intervenção, a lista de áreas e de componentes é regravada inteira. A mudança fica na auditoria, mas a tela não mostra o histórico de cada linha.
- Os tipos de área personalizados não aparecem dentro de edificações.

---

# MOD-03 — Gestão documental e levantamento de dados

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-4--gestão-documental-e-levantamento-de-dados-mod-03). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # aplica 2 migrações novas: 20261215000000_documents e 20261215000100_documents_integrity
npm run db:seed:demo      # opcional: no ATENAS, cria checklist, 2 documentos, 3 registros de anamnese e 1 avaliação em rascunho (só uma vez)
npm run dev
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-023 | Checklist documental | Implementado (itens padrão por tipo + itens avulsos) |
| RF-024 | Upload de PDF, imagens e planilhas | Implementado (PDF, PNG, JPG, WEBP, XLSX, XLS, CSV, DOCX, TXT; tipo conferido pelo conteúdo do arquivo) |
| RF-025 | Controle de recebimento | Implementado (pendente, solicitado, recebido, indisponível com motivo; prazo vencido) |
| RF-026 | Classificação de documentos | Implementado (projeto, manual, laudo, ART, RRT, certificado, outro; tipos prontos + tipos do usuário) |
| RF-027 | Análise documental e ressalvas | Implementado (análises imutáveis; correção por anulação com motivo) |
| RF-028 | Controle de validade | Implementado (válido, a vencer em 30 dias, vencido, vencimento não informado) |
| RF-029 | Vínculo com sistemas e componentes | Implementado (aparece na ficha do componente) |
| RF-030 | Histórico e versões | Implementado (versões imutáveis no banco + auditoria) |
| RF-031 | Anamnese | Implementado |
| RF-170 | Avaliação da manutenção | Implementado; **vínculo com a campanha PARCIAL** (texto livre) |
| RF-171 | Avaliação do uso | Implementado; **vínculo com a campanha PARCIAL** (texto livre) |

A especificação pede a avaliação "vinculada à campanha", mas o cadastro de campanhas (RF-032) e o RF-084 ainda não existem. Por isso o campo "Campanha / referência da inspeção" é texto livre. Quando a campanha existir, ele deve virar um vínculo de verdade.

## Regras garantidas também no banco de dados
- Uma versão de arquivo não pode ser alterada nem apagada.
- Uma avaliação finalizada não pode ser alterada, e as recomendações e fontes dela também não.
- Uma análise só pode ser anulada com motivo, e o resultado "conforme com ressalvas" exige as ressalvas.
- Situação "indisponível" exige motivo, "solicitado" exige data e "recebido" exige data.
- O vencimento não pode ser anterior à emissão.
- O vínculo aponta para um sistema **ou** um componente, e o componente precisa ser do mesmo empreendimento.
- O responsável, o sistema e o componente citados na anamnese precisam ser da mesma organização e do mesmo empreendimento.

## Tabelas e API
11 tabelas novas: `document_types`, `document_requirements`, `documents`, `document_versions`, `document_links`, `document_analyses`, `anamnesis_entries`, `technical_evaluations`, `evaluation_recommendations`, `evaluation_documents` e `evaluation_anamnesis`.

29 rotas novas:
- `/api/document-types`;
- `/api/projects/:id/document-requirements` (+ `/defaults`), `/api/document-requirements/:id` (+ `/status`);
- `/api/projects/:id/documents` (envio em multipart), `/api/documents/:id` (+ `/versions`, `/analyses`, `/links`);
- `/api/document-versions/:id/file` (download autenticado), `/api/document-analyses/:id/void`, `/api/document-links/:id`;
- `/api/projects/:id/anamnesis`, `/api/anamnesis/:id`;
- `/api/projects/:id/evaluations`, `/api/evaluations/:id` (+ `/finalize`);
- as ações `deactivate` e `reactivate`.

## Testes executados
`npm test`: **188 testes passando** contra PostgreSQL real, dos quais 24 são do MOD-03. Eles cobrem:
- tipos de arquivo aceitos e recusados;
- checklist e situação;
- validade;
- versões e a imutabilidade delas no banco;
- análise e anulação;
- vínculos;
- anamnese;
- rascunho, finalização e trava da avaliação;
- permissões do Leitor;
- isolamento entre organizações.

`tsc --noEmit` e `next build` passaram sem erros. As 10 migrações foram aplicadas em um banco novo com um usuário sem permissão de criar no banco, e o `db:seed:demo` rodou duas vezes nesse banco sem duplicar dados.

A interface foi percorrida por um script Playwright não versionado (Chromium, desktop e 390 px):
- enviar documento;
- nova versão;
- vínculo;
- análise;
- anamnese, incluindo o erro de relato sem informante;
- avaliação do uso, incluindo o erro ao finalizar incompleta e depois a finalização;
- documentos na ficha do componente.

## Limitações do MOD-03
- O vínculo com a campanha é texto livre (acima).
- Não há aviso automático (e-mail ou notificação) de documento vencendo. O aviso aparece só nas telas, e o cálculo usa a data de hoje no fuso `APP_TIMEZONE`.
- Não há visualização do arquivo dentro do sistema: o arquivo é baixado. Também não há leitura de texto (OCR) nem busca dentro do conteúdo dos arquivos.
- O limite é de 15 MB por arquivo. Os arquivos ficam em `STORAGE_DIR`, em disco local. No branch `Render` eles ficam no banco.
- A avaliação finalizada não pode ser reaberta. Para corrigir, registre uma nova e desative a anterior.
- A anamnese não substitui o Histórico nem as Intervenções do RF01: a aba mostra os dois como "outras fontes", sem copiar os dados.
- Não há relatório ou laudo impresso das avaliações. Isso fica para o módulo de laudos.
- Ajuste de layout: a classe `stack` usada como contêiner de várias telas antigas não tinha espaçamento definido. Agora tem 16 px entre blocos, e as regras de "tabela vira cartões" no celular valem só para tabelas. Isso muda levemente o espaçamento de telas do MOD-02 (Componentes, Sistemas, Intervenções, Normas).

---

# MOD-04 — Aplicativo de inspeção em campo

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-5--aplicativo-de-inspeção-em-campo-mod-04). O "aplicativo" é uma parte do próprio sistema (`/campo`) feita para celular. Ela abre no navegador, pode ser instalada na tela inicial e funciona sem internet. **Não é um app de loja (Android/iOS).**

Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # aplica 2 migrações novas: 20261220000000_field_inspection e 20261220000100_field_inspection_integrity
npm run db:seed:demo      # opcional: cria 2 instrumentos de exemplo (a campanha é criada pela tela)
npm run build && npm start
```

> ⚠️ **O modo sem internet exige HTTPS** (ou `localhost`). O service worker, o GPS e o microfone só funcionam em conexão segura. Abrindo o servidor pelo IP da rede (`http://192.168.x.x:3000`) o app funciona conectado, mas não guarda as telas para uso offline, não lê o GPS e não grava áudio. No Render a conexão já é HTTPS. O modo offline só funciona no modo de produção (`npm run build && npm start`), não no `npm run dev`.

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-032 | Campanha com escopo, datas e responsáveis | Implementado (a equipe é formada pelos usuários do sistema) |
| RF-033 | Roteiro conforme escopo e sistemas | Implementado (gerar e atualizar sem perder dados) |
| RF-034 | Navegação bloco › pavimento › ambiente › sistema › componente | Implementado |
| RF-035 | Checklist individual por componente e campanha | Implementado (critérios do tipo, sem os dispensados, mais os próprios do componente) |
| RF-036 | Condição separada da cobertura | Implementado |
| RF-037 | Várias ocorrências por componente | Implementado (teste com duas ocorrências no mesmo registro) |
| RF-038 | Fotos vinculadas aos registros de campo | Implementado (componente e ocorrência) |
| RF-039 | Anotações preservando o original | Implementado (o banco impede alterar ou apagar o original) |
| RF-040 | Georreferenciamento | Implementado em ocorrências, fotos e medidas, só quando o usuário autoriza. Não lê o GPS gravado dentro da foto (EXIF) |
| RF-041 | Áudio com transcrição revisável | **PARCIAL**: grava o áudio e a transcrição é **digitada** e revisada. **Não há transcrição automática** |
| RF-042 | Medidas: valor, unidade, método, local | Implementado |
| RF-043 | Instrumentos | Implementado (cadastro com validade da calibração e alerta de calibração vencida) |
| RF-044 | Condições ambientais | Implementado (tempo, temperatura, umidade, chuva recente, observações) |
| RF-045 | Locais não acessados com justificativa | Implementado (justificativa obrigatória e local incluído no resumo) |
| RF-046 | Inspeção parcial | Implementado (partes avaliadas e limitações obrigatórias) |
| RF-047 | Não aplicabilidade com justificativa | Implementado (por critério e por componente) |
| RF-048 | Salvamento automático | Implementado (sem botão de salvar; rascunho incompleto fica no aparelho) |
| RF-049 | Modo offline | Implementado. Testado: depois de baixar a campanha, em modo avião, registra condição, ocorrência, medida e foto, e os dados continuam lá depois de fechar e reabrir o navegador |
| RF-050 | Sincronização com confirmação, retomada e conflitos | Implementado: cada operação tem identificador único, reenviar não duplica, o conflito é detectado por campo e resolvido na web ou no app. Um arquivo interrompido no meio é reenviado inteiro |
| RF-051 | Progresso: pendentes, parciais, não aplicáveis | Implementado (web e app) |
| RF-052 | Autor de cada registro | Implementado (quem criou e quem alterou por último) |
| RF-053 | Data e hora de criação e alteração | Implementado (hora do servidor e hora do aparelho quando registrado offline) |

## Regras garantidas também no banco de dados
- Foto original, anotação e arquivo de áudio não podem ser alterados nem apagados.
- Registros de campo não são apagados: são desativados ("removidos").
- Parcial exige partes avaliadas e limitações. Inacessível e não aplicável exigem justificativa. Critério não aplicável exige justificativa. Local não acessado exige justificativa.
- O critério respondido precisa ser do tipo do componente ou próprio dele.
- Ocorrência, medida, foto e áudio de um componente só podem se ligar a ocorrências do mesmo componente.
- Coordenadas precisam ser válidas e vir completas (latitude e longitude juntas).
- O registro de sincronização não pode ser alterado nem apagado.
- Autor, campanha e componente de um registro não mudam depois de criados.

## Tabelas e API
16 tabelas novas: `inspection_campaigns`, `campaign_members`, `campaign_scope_areas`, `campaign_scope_systems`, `inspection_records`, `criterion_answers`, `field_occurrences`, `instruments`, `field_measurements`, `field_photos`, `photo_annotations`, `field_audios`, `environment_readings`, `access_limitations`, `sync_operations` e `sync_conflicts`.

19 rotas novas:
- `/api/projects/:id/campaigns`;
- `/api/campaigns/:id` (+ `/status`, `/route-items`, `/records`, `/package`, `/sync`, `/sync-file`, `/conflicts`, `/sync-log`);
- `/api/sync-conflicts/:id/resolve`;
- `/api/inspection-records/:id`;
- `/api/field-files/:tipo/:id` (foto, anotação ou áudio, com sessão);
- `/api/instruments` (+ `:id`, `deactivate`, `reactivate`);
- `/api/users`;
- `/api/my-campaigns`.

Arquivos novos fora da API:
- `public/sw.js`: guarda as telas do app de campo; nunca guarda dados da API;
- `public/campo.webmanifest` e os ícones;
- os dados locais ficam no IndexedDB do navegador (`src/field/`).

## Testes executados
`npm test`: **212 testes passando** contra PostgreSQL real, dos quais 24 são do MOD-04. Eles cobrem:
- campanha, roteiro e atualização do escopo;
- caminho bloco › pavimento › ambiente › sistema;
- critérios herdados, dispensados e próprios;
- validação das respostas e não aplicável;
- cobertura e condição;
- duas ocorrências no mesmo registro;
- foto, anotação com o original intacto, áudio e transcrição;
- medida com instrumento e condições ambientais;
- local não acessado e o resumo;
- reenvio sem duplicar, conflito por campo e resolução;
- autor e horários;
- permissões (equipe, Leitor, campanha encerrada, outra organização);
- regras do banco.

`tsc --noEmit` e `next build` passaram sem erros. As 12 migrações foram aplicadas em um banco novo com um usuário sem permissão de criar no banco, e o `db:seed:demo` rodou duas vezes sem duplicar.

**Teste no navegador** (Chromium via Playwright, tela de 390 px, script não versionado):
1. Criei a campanha pela tela e gerei o roteiro.
2. Abri o app de campo e esperei "Pronto para abrir sem internet".
3. Liguei o modo sem rede (`setOffline`) e recarreguei a página.
4. Registrei cobertura, condição, resposta, ocorrência, medida e foto com anotação.
5. Fechei a aba e abri outra, ainda sem rede: tudo estava lá.
6. Religuei a rede: "Tudo enviado". O servidor recebeu 1 ocorrência, 1 medida e 1 foto anotada, e sincronizar de novo não duplicou nada.

Um segundo teste **fechou o navegador inteiro** (perfil persistente), reabriu sem rede, conferiu a condição ambiental registrada offline e a enviou ao reconectar.

As telas web novas não têm rolagem horizontal a 390 px.

## Limitações do MOD-04
- **Não foi testado em celular de verdade** (Android ou iPhone), só no Chromium emulando celular. No iPhone (Safari) o armazenamento offline tem regras próprias: o Safari pode apagar os dados locais de sites pouco usados. O app pede ao navegador para mantê-los (`storage.persist`), mas isso não é garantido no iOS.
- A **gravação de áudio** não foi testada no navegador automatizado, que não tem microfone. O envio e a transcrição foram testados no servidor.
- Não há transcrição automática do áudio (RF-041 parcial).
- Fotos e áudios de **outras pessoas** só aparecem no app com conexão. Sem conexão aparecem só os dados (legenda, quem registrou). As fotos tiradas no próprio aparelho ficam disponíveis offline.
- Os arquivos ficam no aparelho até a campanha ser removida dele ("Remover do aparelho").
- ~~Não existe tela de cadastro de usuários.~~ Resolvido no MOD-05: há uma tela mínima de Usuários (só administrador).
- Na web, os registros de campo são só para consulta. A edição é feita no app de campo, que também funciona no computador.
- Uma nova anotação substitui a anterior na exibição. A anterior fica guardada no banco.
- O vínculo "campanha" das avaliações do MOD-03 (RF-170/171) **continua em texto livre**: ainda não foi ligado às campanhas criadas aqui.

---

# MOD-05 — Caracterização e classificação de ocorrências

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-6--caracterização-e-classificação-de-ocorrências-mod-05). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # aplica 2 migrações novas: 20261228000000_occurrence_analysis e 20261228000100_occurrence_analysis_integrity
npm run db:seed:demo      # opcional: cria a revisora técnica de demonstração revisor.demo@example.com (mesma senha do administrador)
npm run build && npm start
```
As ocorrências que já existiam recebem o código OCR-000001, OCR-000002… na própria migração.

> ⚠️ O usuário `revisor.demo@example.com` existe só para demonstrar a validação, que exige uma pessoa diferente de quem enviou o diagnóstico. Desative-o na tela **Usuários** fora de demonstrações.

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-054 | ID único e permanente da ocorrência | Implementado (OCR-000001, gerado e protegido pelo banco, independente do componente) |
| RF-055 | Classificação normativa, com não conformidades documentais separadas | Implementado: tipo de irregularidade, seções da biblioteca de normas, referência em texto e classificações técnicas do MOD-02. As NC documentais ficam em outra tabela e outra lista (NCD-000001) |
| RF-056 | Selecionar ou descrever a manifestação | Implementado (catálogo ou texto, na web e no app de campo) |
| RF-057 | Vínculo com componente e ponto específico | Implementado (componente, local do ponto, descrição do ponto e GPS) |
| RF-058 | Extensão, intensidade e distribuição | Implementado, com "não se aplica" (web e app de campo) |
| RF-059 | Hipótese fundamentada ou causa indeterminada | Implementado. Testado que registrar a causa não cria diagnóstico |
| RF-060 | Mecanismo de deterioração | Implementado (identificado ou hipótese) |
| RF-061 | Efeitos observados e potenciais | Implementado |
| RF-062 | Riscos à segurança, habitabilidade e funcionalidade | Implementado (nível por dimensão e descrição; filtro por risco) |
| RF-063 | Evolução, evidências temporais ou não avaliada | Implementado, com vínculo à mesma ocorrência em campanha anterior |
| RF-064 | Fotos, documentos e medições como evidências | Implementado (inclui áudios) |
| RF-065 | Investigação complementar | Implementado (necessidade, encaminhamento, prazo, resultado e laudo) |
| RF-066 | Conclusão técnica ou investigação inconclusiva fundamentada | Implementado. Exige causa registrada e, se conclusivo, ao menos uma evidência |
| RF-067 | Prognóstico | Implementado (evolução provável e consequências, com fundamentação obrigatória) |
| RF-068 | Revisão e aprovação por profissional autorizado | Implementado: revisor técnico com registro CREA/CAU, diferente de quem enviou. **PARCIAL quanto ao RF-153**, que não existe: a "autorização" é uma marcação feita pelo administrador, **sem conferência do registro no CREA/CAU** |

**Tipos de irregularidade padrão.** A lista que já vem cadastrada é: anomalia endógena, exógena, natural e funcional, e falha de uso, operação ou manutenção. Ela segue a divisão em anomalias e falhas usada na literatura de inspeção predial ligada à ABNT NBR 16747. **Não transcrevi texto da norma.** A equipe técnica deve conferir essa lista com a edição da norma que usa e acrescentar tipos pelo botão "+ Novo tipo".

## Regras garantidas também no banco de dados
- O código OCR/NCD é gerado pelo banco e não pode ser alterado.
- Hipótese de causa exige descrição e fundamentação. Causa indeterminada exige justificativa. Mecanismo exige descrição. Evolução exige evidência ou motivo. Extensão com valor exige unidade.
- Ponto da ocorrência só pode ser um local do mesmo empreendimento. A ocorrência anterior precisa ser do mesmo componente, em outra campanha. Documentos ligados precisam ser do mesmo empreendimento.
- Diagnóstico enviado ou aprovado precisa estar completo. Aprovação só por revisor técnico ativo, diferente de quem enviou, com o registro gravado.
- Diagnóstico enviado ou aprovado não muda. O aprovado só pode virar "substituído". Fica no máximo um aprovado e um em elaboração por ocorrência.
- Diagnósticos, pareceres de revisão, investigações e não conformidades não são apagados.
- Revisor técnico precisa ter o registro profissional preenchido.

## Tabelas e API
7 tabelas novas: `occurrence_classifications`, `occurrence_norm_sections`, `occurrence_documents`, `occurrence_investigations`, `occurrence_diagnoses`, `diagnosis_reviews` e `document_nonconformities`. Também ganharam colunas novas:
- `field_occurrences`: código e caracterização;
- `users`: `technical_reviewer` e `professional_registry`;
- a lista de opções ganhou o valor `IRREGULARITY_TYPE`.

21 rotas novas:
- `/api/projects/:id/occurrences`;
- `/api/occurrences/:id` (+ `/evidence`, `/documents`, `/investigations`, `/diagnoses`);
- `/api/occurrence-documents/:id`, `/api/occurrence-investigations/:id`;
- `/api/diagnoses/:id` (+ `/submit`, `/review`);
- `/api/projects/:id/nonconformities`, `/api/nonconformities/:id` (+ `/resolve`, `/reopen`, `/deactivate`, `/reactivate`);
- `/api/admin/users` (+ `:id`, `/deactivate`, `/reactivate`).

## Testes executados
`npm test`: **228 testes passando** contra PostgreSQL real, dos quais 16 são do MOD-05. Eles cobrem:
- IDs distintos e permanentes para duas ocorrências do mesmo componente;
- manifestação do catálogo e descrita;
- tipo de irregularidade, normas e uma classificação por tipo;
- ponto de outro empreendimento recusado;
- caracterização, inclusive pelo app de campo;
- causa sem gerar diagnóstico;
- riscos e filtro;
- evolução ligada à campanha anterior;
- evidências de outro componente recusadas;
- investigação com as regras de encaminhamento e conclusão;
- diagnóstico inconclusivo, prognóstico sem fundamentação, conclusivo sem evidência;
- validação: sem registro, quem enviou, devolução sem comentário;
- trava do aprovado no banco e revisão que substitui;
- usuários e revisores;
- não conformidades documentais separadas.

`tsc --noEmit` e `next build` passaram sem erros. As 14 migrações foram aplicadas em um banco novo com um usuário sem permissão de criar no banco, e o `db:seed:demo` rodou duas vezes sem duplicar.

**Teste no navegador** (Chromium via Playwright, script não versionado):
1. Abri a ocorrência pela lista.
2. Preenchi classificação, caracterização, causa e mecanismo, riscos e evolução.
3. Vinculei a foto e a medida como evidências e registrei a investigação.
4. Elaborei, editei e enviei o diagnóstico.
5. Entrei como a revisora de demonstração e aprovei.
6. Criei uma não conformidade documental.

Sem erros de página. A ficha não tem rolagem horizontal a 390 px.

## Limitações do MOD-05
- RF-068 parcial (acima): o registro profissional não é conferido no CREA/CAU, e não há assinatura digital.
- A análise (classificação, causa, riscos, evolução, investigação, diagnóstico) é feita **só na web**. O app de campo registra apenas manifestação, ponto e caracterização.
- Os tipos de irregularidade padrão precisam ser conferidos pela equipe técnica (acima).
- Não há relatório ou laudo impresso com as ocorrências e diagnósticos.
- Usuários: a tela é mínima, sem troca de senha nem recuperação de acesso. A senha inicial é digitada e exibida em texto no formulário do administrador.
- Uma evidência (foto, medida ou áudio) só pode estar ligada a uma ocorrência por vez.

---

# MOD-06 — Prioridades e risco · MOD-07 — Central de análise técnica

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-7--prioridades-e-risco-mod-06-e-central-de-análise-técnica-mod-07). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # aplica 2 migrações novas: 20270105000000_priority_analysis e 20270105000100_priority_analysis_integrity
npm run build && npm start
```
Os critérios de P1, P2 e P3 e a matriz auxiliar 3×3 são criados automaticamente no primeiro acesso de cada organização.

> ⚠️ **Critérios de prioridade.** A ABNT NBR 16747 classifica as recomendações em três patamares de prioridade. Os textos padrão de P1, P2 e P3 foram **redigidos para o sistema** e **não reproduzem a norma**. A equipe técnica deve conferi-los, ajustar a redação no menu **Prioridade e risco** e ligar cada critério à seção da norma na biblioteca.

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-069 | P1/P2/P3 conforme critério normativo | Implementado. O profissional escolhe e consulta o critério, e nada é deduzido da manifestação. Os textos padrão precisam ser conferidos (acima) |
| RF-070 | Justificativa obrigatória | Implementado: a validação é bloqueada sem justificativa, no serviço e no banco |
| RF-071 | Matriz auxiliar separada da prioridade | Implementado (probabilidade × consequência, resultado e faixa gravados na avaliação) |
| RF-072 | Risco à segurança | Implementado: faixa em destaque para perfis de edição e registro de comunicação imediata. **Não envia** e-mail nem SMS |
| RF-073 | Prazo de tratamento | Implementado (obrigatório para validar) |
| RF-074 | Reclassificação justificada | Implementado (motivo obrigatório) |
| RF-075 | Metodologia auxiliar configurável | Implementado (administrador, níveis de 2 a 10, faixas). Só aceita resultado como produto dos dois eixos |
| RF-076 | Histórico de prioridades | Implementado (avaliações imutáveis depois de validadas, nada é apagado) |
| RF-077 | Central de ocorrências por campanha | Implementado |
| RF-078 | Filtros por sistema, localização e prioridade | Implementado |
| RF-079 | Complementar registros preservando alterações | Implementado (histórico com valor anterior e novo, campo e escritório) |
| RF-080 | Comparação entre campanhas | Implementado (persistentes, novas, não reencontradas). Depende do vínculo "mesma ocorrência" feito na ficha: **não há correspondência automática** |
| RF-081 | Diagnóstico com evidências e limitações | Implementado (campo de limitações e evidências gravadas no envio) |
| RF-082 | Causas e mecanismos relacionados ao diagnóstico | Implementado (gravados no envio) |
| RF-083 | Cenários de evolução | Implementado |
| RF-084 | Recomendação técnica | Implementado (REC-000001; corretiva, preventiva, investigativa) |
| RF-085 | Encaminhar para especialista | Implementado pela investigação complementar do MOD-05, listada nas pendências |
| RF-086 | Autor, revisor, versão e aprovação | Implementado (diagnóstico e prioridade) |
| RF-087 | Pendências técnicas | Implementado (motivos por ocorrência e investigações pendentes) |

## Regras garantidas também no banco de dados
- A avaliação validada exige justificativa, prazo e um validador que seja revisor técnico ativo.
- Fica no máximo uma avaliação validada e uma proposta por ocorrência.
- A avaliação validada não muda, só pode virar "substituída", e as avaliações não são apagadas.
- Risco imediato exige as medidas. Comunicações de risco não podem ser alteradas nem apagadas.
- A matriz exige os dois níveis.
- Cenários e o que foi gravado no envio do diagnóstico ficam travados depois do envio.
- Recomendações têm código REC imutável e não são apagadas.

## Tabelas e API
6 tabelas novas: `priority_criteria`, `risk_methodologies`, `priority_assessments`, `safety_communications`, `technical_recommendations` e `diagnosis_scenarios`. Também ganharam colunas novas:
- `field_occurrences`: `current_priority`, `priority_deadline` e `immediate_risk`;
- `occurrence_diagnoses`: `limitations`, `cause_snapshot` e `evidence_snapshot`.

23 rotas novas:
- `/api/priority-criteria`, `/api/risk-methodologies` (+ `:id`, `deactivate`, `reactivate`);
- `/api/occurrences/:id/priorities`, `/api/priority-assessments/:id` (+ `/validate`, `/discard`);
- `/api/occurrences/:id/communications`, `/api/projects/:id/immediate-risks`;
- `/api/occurrences/:id/recommendations`, `/api/recommendations/:id` (+ status);
- `/api/diagnoses/:id/scenarios`, `/api/diagnosis-scenarios/:id`;
- `/api/occurrences/:id/history`, `/api/projects/:id/occurrence-comparison`, `/api/projects/:id/pending-investigations`.

## Testes executados
`npm test`: **239 testes passando** contra PostgreSQL real, dos quais 11 são do MOD-06/07. Eles cobrem:
- critério do nível certo e nada deduzido;
- validação bloqueada sem justificativa e sem prazo, e só pelo revisor;
- matriz separada da prioridade e configurável, sem alterar o histórico;
- risco imediato com destaque só para perfis de edição e comunicação imutável;
- reclassificação com motivo e histórico preservado;
- filtros de sistema, localização e prioridade;
- histórico com valor anterior e novo;
- comparação entre campanhas;
- diagnóstico com limitações, cenários e o que foi gravado no envio;
- recomendações;
- pendências.

`tsc --noEmit` e `next build` passaram sem erros. As 16 migrações foram aplicadas em um banco novo com um usuário sem permissão de criar no banco.

**Teste no navegador** (Chromium via Playwright, script não versionado):
1. Propus P2 pela tela.
2. Como a revisora, a validação **foi bloqueada** por falta de justificativa e prazo.
3. A revisora completou a proposta (com a matriz auxiliar) e validou.
4. O administrador reclassificou para P1 com risco imediato e motivo, e a revisora validou.
5. Registrei a comunicação imediata e uma recomendação, e conferi o histórico.
6. Usei os filtros (P1), as pendências e a comparação entre CAMP-002 e CAMP-003.
7. Conferi a faixa de risco em outra aba do empreendimento.

Sem erros de página. Central e ficha sem rolagem horizontal a 390 px.

## Limitações do MOD-06/07
- Textos padrão dos critérios a conferir com a norma (acima).
- O alerta de risco imediato aparece só nas telas, sem e-mail nem SMS. As notificações estão previstas no MOD-14.
- Na comparação, a correspondência entre ocorrências de campanhas diferentes é manual.
- A metodologia auxiliar usa sempre o produto dos dois eixos (não há fórmulas como a do GUT com três fatores).
- O formulário de comunicação imediata pede a data e a hora em texto (AAAA-MM-DDTHH:MM), já preenchidas com o momento atual.

---

# MOD-11 — Plano de ação e gestão de ocorrências

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-8--plano-de-ação-mod-11). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # 2 migrações novas: 20270110000000_action_plan e 20270110000100_action_plan_integrity
npm run build && npm start
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-125 | Gerar plano a partir de recomendações e ocorrências | Implementado. O plano e as ações são criados em uma única operação, e nada é criado se faltar prazo ou responsável |
| RF-126 | Ação individualizada | Implementado (ACT-000001, imutável, ligada à ocorrência e, se houver, à recomendação) |
| RF-127 | Responsável pela execução | Implementado (cadastro de Responsáveis, precisa estar ativo). Trocar o responsável exige motivo |
| RF-128 | Prazo de conclusão | Implementado (obrigatório, com indicação de atraso). Trocar o prazo exige motivo |
| RF-129 | Prioridade técnica sem confundir com status gerencial | Implementado. A prioridade é lida da ocorrência (validada no MOD-06) e mostrada em coluna própria. A ação não guarda uma cópia dela |
| RF-130 | Justificativa | Implementado (obrigatória, também no banco) |
| RF-131 | Pendente, em andamento, concluída e bloqueada | Implementado. O bloqueio exige motivo |
| RF-132 | Evidências de execução | Implementado (descrição e arquivo opcional, guardado com SHA-256. A evidência pode ser ocultada, não apagada) |
| RF-133 | Validação por usuário autorizado | Implementado: aprovação ou devolução por **revisor técnico** (a marca definida pelo administrador). Os perfis formais do RF-153 chegam no MOD-14 |
| RF-134 | Reinspeção | Implementado (data, resultado, observações e campanha opcional; só pode ser acrescentada) |
| RF-135 | Encerramento com validação | Implementado: **uma ação que exige validação não é encerrada sem aprovação registrada**. Isso vale no serviço e em um CHECK do banco. Encerrar também exige evidência |
| RF-136 | Histórico da ação | Implementado (cada mudança com autor, hora, valor anterior e novo, e o motivo quando há) |

## Regras garantidas também no banco de dados
- Códigos PLA e ACT imutáveis.
- Justificativa obrigatória e motivo de bloqueio obrigatório.
- A ação só fica **concluída com a aprovação registrada**, quando exige validação.
- Só um revisor técnico ativo da organização aprova ou devolve. Uma aprovação não pode ser desfeita.
- A exigência de validação não pode ser retirada depois que a validação é pedida.
- **Ação concluída não muda** (só pode ser desativada).
- A ocorrência precisa ser do empreendimento do plano, e a recomendação precisa ser da ocorrência.
- Evidências não mudam e reinspeções só podem ser acrescentadas.
- Nenhum desses registros pode ser apagado.

## Tabelas e API
4 tabelas novas: `action_plans`, `action_items`, `action_evidences` e `action_reinspections`. 21 rotas novas:
- `/api/projects/:id/action-plans` (GET e POST, este gera o plano), `/api/projects/:id/action-sources`, `/api/projects/:id/actions` (filtros);
- `/api/action-plans/:id` (+ `actions`, `deactivate`, `reactivate`);
- `/api/actions/:id` (+ `status`, `evidences`, `request-validation`, `review`, `reinspections`, `history`, `deactivate`, `reactivate`);
- `/api/action-evidences/:id` (arquivo, + `deactivate`, `reactivate`);
- `/api/occurrences/:id/actions`.

## Testes executados
`npm test`: **247 testes passando** contra PostgreSQL real, dos quais 8 são do MOD-11. Eles cobrem:
- geração do plano (com recusa total quando falta prazo ou responsável);
- ação avulsa com campos obrigatórios;
- recomendação de outra ocorrência recusada;
- prioridade técnica separada da situação, filtros e atraso;
- transições de situação e bloqueio com motivo;
- arquivo de evidência válido e arquivo falso recusado;
- validação só pelo revisor, devolução com motivo e novo pedido;
- **encerramento bloqueado sem aprovação, no serviço e no banco**;
- ação concluída imutável;
- reinspeção;
- histórico com responsável, prazo e motivo;
- isolamento entre organizações e entre empreendimentos.

`tsc --noEmit` e `next build` passaram sem erros. As 18 migrações foram aplicadas em um banco novo, com o seed de demonstração rodado duas vezes.

**Teste no navegador** (Chromium via Playwright, script não versionado):
1. Criei um plano com REC-000001 e OCR-000002. A tela recusou por falta de prazo para OCR-000002 e aceitou depois que preenchi o prazo padrão.
2. Iniciei a ação. Concluir foi recusado sem evidência e, depois de anexar uma foto, recusado de novo por falta de aprovação.
3. Pedi a validação. A revisora aprovou, e a ação foi concluída com uma observação.
4. Registrei a reinspeção.
5. Bloqueei a outra ação com motivo e mudei o prazo com motivo, e conferi o histórico.
6. Conferi o quadro de ações na ficha da ocorrência.

Sem erros de página. Lista e ficha sem rolagem horizontal a 390 px.

## Limitações do MOD-11
- "Usuário autorizado" é o revisor técnico. Perfis e permissões por módulo e operação chegam no MOD-14.
- O responsável é um cadastro de pessoa ou empresa (Responsáveis), não um usuário do sistema. Não há aviso por e-mail ao responsável.
- A reinspeção é um registro na própria ação. Ela não cria uma nova ocorrência nem se liga automaticamente a um registro do app de campo.
- O arquivo de evidência segue o armazenamento atual (pasta `storage/` no `main`; banco de dados na branch Render).

---

# MOD-08 — Laudo de inspeção predial

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-9--laudo-de-inspeção-predial-mod-08). Há exemplos de PDF e DOCX gerados em [docs/exemplos](docs/exemplos). Para atualizar um clone existente:
```bash
git pull && npm install          # novas dependências: pdfkit e docx
npx prisma generate
npm run db:migrate               # 2 migrações novas: 20270115000000_reports e 20270115000100_reports_integrity
npm run build && npm start
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-088 | Modelo estruturado e versionado | Implementado. O modelo tem 13 seções fixas, e o administrador edita títulos e textos de abertura. Cada edição gera uma nova versão, e as anteriores ficam imutáveis no banco. **Não é possível acrescentar, retirar ou reordenar seções** |
| RF-089 | Contratante e empreendimento | Implementado (do cadastro) |
| RF-090 | Descrição técnica da edificação | Implementado (texto do profissional, características cadastradas, edificações e sistemas) |
| RF-091 | Metodologia, datas e procedimentos | Implementado (texto, procedimentos, datas, equipe, escopo e instrumentos da campanha) |
| RF-092 | Documentos solicitados, recebidos e analisados | Implementado (checklist com a situação de cada item e as análises registradas) |
| RF-093 | Anamnese | Implementado (os registros escolhidos) |
| RF-094 | Sistemas inspecionados e não inspecionados | Implementado (por sistema, itens não inspecionados com o motivo, itens parciais e sistemas fora do escopo) |
| RF-095 | Irregularidades e evidências selecionadas | Implementado (ocorrências e fotos escolhidas uma a uma; fotos em PNG ou JPEG incorporadas ao arquivo) |
| RF-096 | Classificações e prioridades validadas | Implementado: **só entram prioridades validadas e diagnósticos aprovados**. O que falta vira ressalva |
| RF-097 | Recomendações | Implementado (consolidadas por prioridade) |
| RF-098 | Conclusão pelo responsável técnico | Implementado. A conclusão é obrigatória, e **só o responsável técnico indicado emite** (regra também no banco) |
| RF-099 | Limitações e ressalvas | Implementado (texto do profissional e ressalvas encontradas nos registros) |
| RF-100 | Identificação profissional e ART/RRT | Implementado (usuário com registro profissional, tipo ART/RRT/TRT e número; obrigatórios para emitir) |
| RF-101 | PDF e DOCX | Implementado. Os dois formatos são gerados com os dados da revisão escolhida. Teste: um DOCX da demonstração foi aberto no LibreOffice e convertido em PDF de 6 páginas, e o PDF foi lido com `pdfinfo` e `pdftotext` |
| RF-102 | Revisões e versões emitidas | Implementado: o conteúdo emitido fica **congelado** (JSON e SHA-256), e uma nova revisão não altera a anterior. Isso foi testado mudando a ocorrência depois da emissão. O banco impede alterar ou apagar revisões emitidas |
| RF-172 | Avaliações de manutenção e uso no laudo | Implementado (resultado, fundamentação, conclusão, recomendações e ressalvas). Uma avaliação em rascunho na seleção bloqueia a emissão |

## Regras garantidas também no banco de dados
- Código LAU imutável.
- Revisão nasce em elaboração.
- **Revisão emitida tem conteúdo, hash, data, emissor, conclusão, responsável técnico e ART/RRT.**
- O emissor é o responsável técnico, e ele precisa ter registro profissional.
- Revisão emitida não muda, a não ser para passar a "substituída", e revisão substituída não muda mais.
- Há no máximo uma revisão em elaboração e uma emitida por laudo.
- Versões do modelo são imutáveis.
- Nada disso pode ser apagado.

## Tabelas e API
3 tabelas novas: `report_templates`, `reports` e `report_revisions`. 13 rotas novas:
- `/api/projects/:id/reports` (GET e POST);
- `/api/reports/:id` (+ `options`, `revisions`, `deactivate`, `reactivate`);
- `/api/report-revisions/:id` (PUT, + `content`, `issue`, `export?format=pdf|docx`);
- `/api/report-templates` e `/api/report-templates/:id/versions`.

## Testes executados
`npm test`: **254 testes passando** contra PostgreSQL real, dos quais 7 são do MOD-08. Eles cobrem:
- modelo versionado e imutável;
- consolidação de todas as seções a partir de um cenário com foto, prioridade validada, recomendação, anamnese, avaliação finalizada e item sem acesso;
- seleção de outra campanha recusada;
- **PDF**, conferido assim:
  - cabeçalho `%PDF-` e `%%EOF`;
  - mais de 2 páginas;
  - imagem incorporada;
  - texto extraído, com "MINUTA" só no rascunho;
- **DOCX**, conferido assim:
  - ZIP válido;
  - `word/document.xml` com os dados;
  - imagem incorporada;
- emissão bloqueada por falta de dados, emissão por quem não é o responsável recusada (serviço e banco), emissão pelo responsável;
- revisão emitida imutável;
- nova revisão que não altera o conteúdo nem o DOCX da anterior;
- avaliação em rascunho bloqueando a emissão;
- isolamento entre organizações.

`tsc --noEmit` e `next build` passaram sem erros. As 20 migrações foram aplicadas em um banco novo, com o seed rodado duas vezes.

**Teste no navegador** (Chromium via Playwright, script não versionado):
1. Criei o laudo da CAMP-002, preenchi os campos e indiquei a revisora demo como responsável. Para o administrador, o botão "Emitir" ficou desabilitado.
2. A revisora emitiu a revisão.
3. Baixei o PDF (7 páginas) e o DOCX pela tela.
4. Abri uma nova revisão com motivo.
5. Conferi a tela do modelo.

Sem erros de página. Telas sem rolagem horizontal a 390 px.

## Laudo no modelo completo (NBR 16747)
O PDF e o DOCX do laudo seguem o modelo de laudo de inspeção predial da organização:
- **Abertura:** capa com quadro de identificação, controle do documento, histórico de revisões e sumário.
- **14 seções:**
  1. identificação do solicitante e responsável legal;
  2. objetivo e finalidade;
  3. caracterização e setores;
  4. referências técnicas, requisitos dos usuários e terminologia;
  5. metodologia, etapas, característica da vistoria e datas e condições por dia;
  6. matriz documental solicitado × disponibilizado, análise e pendências;
  7. anamnese;
  8. abrangência (contemplado, limitado e instrumentos);
  9. constatações em ficha;
  10. patamares, quadro consolidado e diretrizes P1;
  11. avaliação da manutenção e do uso;
  12. plano consolidado com responsável e modelo de encerramento;
  13. conclusões, parecer global e limitações;
  14. encerramento com assinatura e relação de anexos.
- **Anexos:**
  - A — registro fotográfico;
  - B — fichas de vistoria;
  - C — checklist de documentação;
  - D — ficha de anamnese;
  - E — matriz de controle das recomendações.

**Origem do conteúdo:**
- **Dados do sistema:** o conteúdo vem dos registros: cliente, responsáveis do empreendimento (síndico), campanha, leituras ambientais, checklist de documentos, normas da biblioteca ligadas aos sistemas, ocorrências, plano de ação e avaliações.
- **Campos novos da revisão:** quatro campos são redigidos na revisão: objetivo, representante durante a vistoria, análise documental e parecer global. Eles vêm da migração `20270220000000_report_model_fields`.
- **Textos de critérios:** terminologia, patamares, etapas e diretrizes entram sempre.

Revisões emitidas antes desta versão continuam saindo com o conteúdo congelado que tinham, sem as partes novas.

## Limitações do MOD-08
- **Fontes do PDF:** o PDF usa as fontes padrão (Helvetica, codificação WinAnsi), que cobrem o português. Símbolos fora dela são trocados (ex.: "²" vira "2" e "→" vira "->"). O DOCX mantém todos os caracteres.
- **Fotos:** fotos WEBP não são incorporadas; só a legenda aparece, com aviso.
- **Modelo:** as seções têm conteúdo e ordem fixos. Não há editor livre de layout nem logotipo da empresa.
- **Assinatura:** a emissão registra quem emitiu e quando, mas **não é uma assinatura digital ICP-Brasil**. O PDF não sai assinado.
- **Revisões emitidas antes de uma correção:** o PDF e o DOCX são gerados de novo a partir do conteúdo congelado. Melhorias no desenho do arquivo valem também para revisões antigas, mas o texto delas não muda. Por isso o exemplo mostra "construtora.." com ponto duplo: a revisão foi emitida antes de essa pontuação ser corrigida.

---

# MOD-09 — Plano de manutenção predial

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-10--plano-de-manutenção-mod-09). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # 2 migrações novas: 20270120000000_maintenance_plan e 20270120000100_maintenance_plan_integrity
npm run build && npm start
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-103 | Atividades por sistema ou componente | Implementado (MNT-000001). Exatamente um dos dois, também no banco. O sistema precisa estar selecionado no empreendimento |
| RF-104 | Periodicidade conforme referências | Implementado. A cada N dias, semanas, meses ou anos, ou uma vez só. A **referência que justifica a periodicidade é obrigatória**. **O sistema não sugere periodicidades por conta própria**: o profissional informa |
| RF-105 | Tipo de manutenção | Implementado (preventiva, corretiva, rotineira e preditiva) |
| RF-106 | Procedimento e verificação | Implementado (os dois obrigatórios) |
| RF-107 | Equipe ou empresa responsável | Implementado (cadastro de Responsáveis, precisa estar ativo) |
| RF-108 | Normas, manuais e projetos | Implementado (documentos do empreendimento, seções da biblioteca de normas e texto livre) |
| RF-109 | Materiais, equipamentos e mão de obra | Implementado (texto) |
| RF-110 | Custo estimado | Implementado (por execução, com base do custo). O calendário soma o custo do período e o custo realizado |
| RF-111 | Calendário pela periodicidade | Implementado (calculado no período do plano; meses curtos usam o último dia) |
| RF-112 | Evidências de execução | Implementado (execução ligada a uma data prevista, com comprovações e arquivo. A execução pode ser anulada com motivo, nunca apagada) |
| RF-113 | Previstas, realizadas, atrasadas e pendentes | Implementado. **Pendente** = vence nos próximos 30 dias; **atrasada** = venceu sem execução |
| RF-114 | Revisão conforme inspeções e intervenções, com versões | Implementado: a versão publicada é uma cópia congelada (JSON e SHA-256) com origem (inspeção com campanha, intervenção, periódica…) e motivo. Versões não mudam no banco. O sistema avisa quando há alterações não publicadas |

## Regras garantidas também no banco de dados
- Códigos PMP e MNT imutáveis.
- A atividade aponta para exatamente um alvo: um sistema (que precisa ser do tipo sistema no catálogo) ou um componente do mesmo empreendimento.
- A periodicidade precisa ser coerente: "uma vez só" sem intervalo; os outros tipos com intervalo de 1 a 1000.
- Referência da periodicidade, procedimento e verificação são obrigatórios. Custos não podem ser negativos.
- Uma única execução ativa por data prevista. Uma execução anulada exige motivo, e os dados da execução não mudam.
- Comprovações e versões publicadas só podem ser acrescentadas.
- Documentos e campanhas ligados precisam ser do mesmo empreendimento.
- Nada disso pode ser apagado.

## Tabelas e API
7 tabelas novas: `maintenance_plans`, `maintenance_activities`, `maintenance_activity_documents`, `maintenance_activity_norms`, `maintenance_executions`, `maintenance_evidences` e `maintenance_plan_revisions`. 16 rotas novas:
- `/api/projects/:id/maintenance-plans`;
- `/api/maintenance-plans/:id` (+ `options`, `activities`, `calendar?state=&from=&to=`, `revisions`, `deactivate`, `reactivate`);
- `/api/maintenance-activities/:id` (+ `executions`, `deactivate`, `reactivate`);
- `/api/maintenance-executions/:id/void` e `/evidences`;
- `/api/maintenance-evidences/:id`;
- `/api/maintenance-plan-revisions/:id`.

## Testes executados
`npm test`: **260 testes passando**, dos quais 6 são do MOD-09. Eles cobrem:
- cálculo de datas (fim do mês, semanas, ano bissexto, situação de cada data);
- atividade com todos os campos e recusas por falta de referência, intervalo, verificação ou sistema;
- alvo e periodicidade conferidos no banco;
- calendário com atrasadas, pendentes e previstas, filtro e resumo;
- execução fora da série ou com data futura recusada, execução repetida recusada, comprovação com arquivo, anulação com motivo e imutabilidade;
- versões 1, 2 (após inspeção) e 3 (após intervenção), com o conteúdo da v1 preservado e o histórico de valores;
- isolamento entre organizações.

`tsc` e `next build` passaram sem erros. As 22 migrações foram aplicadas em um banco novo, com o seed rodado duas vezes.

**Teste no navegador:**
1. Criei o plano e duas atividades (quadro elétrico mensal e reservatórios a cada 6 meses).
2. Conferi o calendário com atrasadas e pendentes.
3. Registrei uma execução com custo e anexei a foto do checklist.
4. Publiquei a v1.
5. Mudei a periodicidade para quinzenal e publiquei a v2 "após inspeção" (CAMP-002).
6. Abri a v1, que continua mensal.

Sem erros de página e sem rolagem horizontal a 390 px.

## Limitações do MOD-09
- O sistema **não traz uma tabela de periodicidades da NBR 5674 ou dos fabricantes**: o profissional informa a periodicidade e a referência.
- Uma revisão não altera as datas já executadas. Se a nova periodicidade não passar por uma data executada, essa execução continua no histórico, mas deixa de aparecer no calendário.
- Não há envio de lembretes por e-mail.
- O calendário é exportado dentro do Programa de Manutenção (abaixo). Os dados em planilha estão no MOD-15.

## Programa de Manutenção Predial (NBR 5674) em PDF e DOCX
Na tela do plano, os botões **PDF** e **DOCX** geram o programa completo.

**Abertura:** capa, controle do documento, histórico de revisões (versões publicadas) e sumário.

**18 seções:**
1. Apresentação.
2. Objetivos.
3. Referências e normas indicadas nas atividades.
4. Caracterização e inventário dos sistemas (S01, S02…).
5. Diretrizes: modalidades, responsáveis e periodicidades.
6. Programa preventivo por sistema.
7. Rotineiro.
8. Cronograma anual de 12 meses e previsão orçamentária (previsto × realizado).
9. Priorização.
10. Corretivas, com as ações em aberto do plano de ação.
11. Inspeções periódicas.
12. Contratação.
13. Gestão documental, com os documentos do empreendimento.
14. Indicadores calculados pelo sistema: cumprimento, preventivas no prazo, corretivas pendentes, prazo médio, desvio orçamentário, reincidência e índice de documentação.
15. Responsabilidades.
16. Revisão.
17. Disposições finais.
18. Aprovação.

**Anexos:**
- **Anexo I:** checklist.
- **Anexo II:** modelo de ordem de serviço.
- **Anexo III:** livro de registro com as execuções.
- **Anexo IV:** cadastro de equipamentos.
- **Anexo V:** matriz de controle com última e próxima execução.
- **Anexo VI:** rastreabilidade.

O documento mostra o conteúdo atual do plano. Se houver alterações não publicadas, o rodapé avisa.

**Sem dado no sistema:**
- **Taxa de retrabalho:** não é registrada, então sai como "Não registrado no sistema".
- **Responsáveis por sigla:** a classificação EML/EC/EE do modelo não existe no cadastro. No lugar dela sai a lista dos responsáveis das atividades.

---

# MOD-10 — Plano de reforma

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-11--plano-de-reforma-mod-10). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # 2 migrações novas: 20270125000000_renovations e 20270125000100_renovations_integrity
npm run build && npm start
```
> O MOD-02 já tinha o **histórico de intervenções** (o que foi feito no prédio). O MOD-10 é outro cadastro: o **planejamento e o acompanhamento** de uma reforma nova.

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-115 | Necessidade de reforma ligada às recomendações | Implementado (REF-000001; recomendações do mesmo empreendimento, conferidas no banco) |
| RF-116 | Escopo e limites | Implementado (exigido para iniciar a execução) |
| RF-117 | Memorial descritivo | Implementado (texto) |
| RF-118 | Projetos e detalhamentos | Implementado. Os documentos da aba Documentos são ligados à reforma com uma finalidade. **O envio do arquivo é feito na aba Documentos**, não na tela da reforma |
| RF-119 | Responsáveis, ART/RRT e documentação | Implementado (função, tipo e número obrigatórios, e arquivo opcional) |
| RF-120 | Comparar propostas técnicas e comerciais | Implementado (tabela com menor preço, menor prazo, maior nota e validade). A escolha exige justificativa, com uma única proposta escolhida no banco. **Não há cálculo de pontuação ponderada técnica e preço** |
| RF-121 | Etapas e prazos | Implementado (início e término previstos e reais, e indicação de atraso) |
| RF-122 | Custos estimados e contratados | Implementado (itens por etapa, totais e diferença) |
| RF-123 | Avanço físico e evidências | Implementado. O avanço é a média ponderada das etapas, e cada apontamento fica guardado com evidências; nem um nem outro pode ser alterado no banco. **Não há avanço financeiro (medições)** |
| RF-124 | Documentação final e aceite | Implementado. O aceite fica bloqueado sem 100% em todas as etapas ou sem documento de entrega. O banco exige a data, quem aceitou e quem registrou o aceite, e a reforma entregue não muda mais |

## Regras garantidas também no banco de dados
- Código REF imutável.
- Necessidade obrigatória. Cancelamento só com motivo.
- **Entrega só com aceite registrado.**
- Reforma entregue ou cancelada não pode ser alterada.
- Responsável com ART, RRT ou TRT e número.
- Proposta com valores coerentes, no máximo uma escolhida e só com justificativa.
- Etapas com término igual ou posterior ao início, peso maior que zero e avanço de 0 a 100.
- Itens de orçamento com algum custo, nunca negativo.
- Apontamentos e evidências só podem ser acrescentados.
- Recomendações, documentos e etapas ligados precisam ser da mesma reforma e do mesmo empreendimento.

## Tabelas e API
9 tabelas novas: `renovations`, `renovation_recommendations`, `renovation_responsibles`, `renovation_documents`, `renovation_proposals`, `renovation_stages`, `renovation_budget_items`, `renovation_progress` e `renovation_evidences`. 23 rotas novas:
- `/api/projects/:id/renovations`;
- `/api/renovations/:id` (+ `phase`, `responsibles`, `documents`, `proposals`, `stages`, `budget`, `accept`, `deactivate`, `reactivate`);
- `/api/renovation-proposals/:id` (+ `select`, `deactivate`, `reactivate`);
- `/api/renovation-stages/:id` (+ `progress`);
- `/api/renovation-budget/:id`;
- `/api/renovation-documents/:id`;
- `/api/renovation-responsibles/:id/...`;
- `/api/renovation-progress/:id/evidences`;
- `/api/renovation-evidences/:id`.

## Testes executados
`npm test`: **266 testes passando**, dos quais 6 são do MOD-10. Eles cobrem:
- necessidade com recomendações, inclusive recomendação de outro empreendimento recusada;
- projeto ligado e duplicado recusado;
- responsável com ART;
- 3 propostas comparadas (melhor preço, prazo e nota), escolha com justificativa e escolha única no banco;
- etapas e datas inválidas, orçamento e totais;
- avanço ponderado (1×100 + 3×40)/4 = 55%, data futura e percentual inválido recusados, evidência com arquivo, apontamento imutável;
- aceite bloqueado e liberado, reforma entregue imutável no banco;
- cancelamento com motivo;
- isolamento entre organizações.

`tsc` e `next build` passaram sem erros. As 24 migrações foram aplicadas em um banco novo, com o seed rodado duas vezes.

**Teste no navegador** (fluxo completo na tela):
1. Criei a reforma ligada à REC-000001 e preenchi escopo, limites e memorial.
2. Liguei o projeto e incluí o responsável com ART e o arquivo.
3. Cadastrei 3 propostas e escolhi uma.
4. Cadastrei 2 etapas e 3 itens de orçamento.
5. Iniciei a execução e apontei 100% e 40%, com foto.
6. O aceite foi bloqueado, com a mensagem indicando a etapa e o documento que faltavam.
7. Concluí a etapa, liguei o termo de garantia e registrei o aceite.

Sem erros de página e sem rolagem horizontal a 390 px.

## Limitações do MOD-10
- O memorial é um texto livre, sem modelo nem geração de arquivo.
- Não há medição financeira nem pagamentos por etapa.
- Não há gráfico de Gantt: o cronograma é uma tabela.
- Os documentos precisam ser enviados antes, na aba Documentos.
- A reforma entregue **não é lançada automaticamente** no histórico de intervenções do MOD-02.

---

# MOD-14 — Usuários, perfis, permissões e governança

Telas explicadas em [README-TELAS.md](README-TELAS.md#parte-12--usuários-perfis-permissões-e-governança-mod-14). Para atualizar um clone existente:
```bash
git pull && npm install && npx prisma generate
npm run db:migrate        # 2 migrações novas: 20270201000000_access_control e 20270201000100_access_control_integrity
npm run build && npm start
npm run db:seed -- --demo # opcional: cria inspetor.demo e cliente.demo (só ATENAS) e marca revisor.demo como Revisor
```
> **Usuários existentes:** a migração dá o perfil **Administrador** a quem já era administrador e **Engenheiro** aos demais. Quem era "consulta" continua só com leitura, e todos continuam vendo todos os empreendimentos. Ajuste os perfis em **Usuários** depois de atualizar.

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-151 | Cadastro de usuários | Implementado (criar, editar, desativar; senha inicial definida pelo administrador). **Não há troca de senha pelo próprio usuário nem recuperação por e-mail** |
| RF-152 | Perfis administrador, engenheiro, inspetor, revisor e cliente | Implementado. O perfil define o papel de operação, e o banco garante a coerência: o revisor exige registro profissional e o cliente nunca valida |
| RF-153 | Permissões por organização, empreendimento, módulo e operação | Implementado: a matriz padrão por perfil × 12 módulos × 4 operações pode ser ajustada pela organização. **O bloqueio é central na API**: cada rota é classificada por módulo e operação; para quem só acessa os empreendimentos liberados, a rota é resolvida até o empreendimento e o acesso negado responde 404. Rotas sem classificação de empreendimento são **bloqueadas** para esses usuários |
| RF-154 | Atribuição de tarefas | Implementado (TAR-000001, tipo, campanha, prazo; responsável com acesso e permissão, também garantido no banco; notificação e conclusão) |
| RF-155 | Identificação de autores e validadores | Implementado: cada validação, aprovação, emissão, publicação e aceite registra quem fez e quando. A auditoria filtra **só validações e aprovações** |
| RF-156 | Auditoria | Implementado (tela de auditoria com autor, hora, registro e valores anteriores e novos, com filtros) |
| RF-157 | Revisão, aprovação e publicação | Implementado: a **publicação ao cliente** (ocorrência, foto, ação, laudo emitido) passa por pedido, aprovação ou recusa com motivo e retirada com motivo. Quem pede não aprova (salvo o administrador, registrado), e o banco impede alterar uma aprovação. As revisões técnicas continuam nos módulos (prioridade, diagnóstico, ação, laudo) |
| RF-158 | Multiempreendimento com isolamento | Implementado (todos os empreendimentos ou só os liberados; listagens, serviços e API filtram) |
| RF-159 | Notificações internas | Implementado: notificações na tela (tarefa, pedidos de validação, publicação) e Pendências calculadas na hora (prazos, validações, ações vencidas). **Não envia e-mail nem push** |

## Regras garantidas também no banco de dados
- Perfil e papel coerentes: o administrador tem o papel de administração, e o cliente é sempre só consulta.
- Revisor com registro profissional. Cliente nunca é revisor técnico.
- O cliente nunca recebe permissão em módulos internos, e o perfil Administrador não tem ajustes.
- Tarefa atribuída só a quem enxerga o empreendimento e não é cliente.
- Notificação só muda a leitura.
- Uma publicação pedida ou vigente por item.
- Recusa e retirada exigem motivo. A aprovação registrada não muda, e uma decisão encerrada não volta.
- Tarefas e publicações não são apagadas.

## Tabelas e API
5 tabelas novas: `project_memberships`, `profile_permissions`, `task_assignments`, `notifications` e `publications`. A tabela `users` ganhou `profile` e `all_projects`. 14 rotas novas:
- `/api/access-control/permissions`, `/api/audit-log`;
- `/api/tasks` (+ `assignable`, `:id/status`);
- `/api/notifications` (+ `read`), `/api/pending` (+ `validations`);
- `/api/publications` (+ `state`, `:id/approve`, `:id/reject`, `:id/withdraw`).

`/api/auth/me` passou a devolver o perfil, as permissões e os empreendimentos liberados.

## Testes executados
`npm test`: **274 testes passando**, dos quais 8 são do MOD-14. Eles cobrem:
- matriz padrão e efeito do "somente consulta" e da marca de profissional autorizado;
- classificação das rotas;
- os 5 perfis, inclusive a coerência perfil/papel e revisor com registro conferidos no banco;
- mudança de empreendimentos liberados registrada na auditoria;
- **isolamento**: listagem, ficha e ocorrência de outro empreendimento dão 404, e o bloqueio na API foi conferido assim:
  - inspetor registra em campo, mas não altera a análise nem vê laudos;
  - rota sem mapa de empreendimento é bloqueada;
  - cliente bloqueado nos módulos internos;
  - "consulta" sem escrita;
- ajuste da matriz e volta ao padrão; cliente nunca recebe módulo interno (serviço e banco);
- tarefas: quem pode receber, recusa no serviço e no banco, notificação, prazo vencido nas pendências, conclusão;
- publicação: pedido, recusa sem motivo, aprovação, aprovação imutável, item duplicado, retirada, quem pediu não aprova, aprovação pelo administrador;
- auditoria com autor, hora e valores, e filtro de validações.

`tsc` e `next build` passaram sem erros. As 26 migrações foram aplicadas em um banco novo, com o seed rodado duas vezes.

**Teste no navegador:**
1. Abri as telas de usuários e permissões.
2. Criei uma tarefa para o inspetor. A lista de responsáveis mostrou só o administrador e o inspetor; o revisor ficou de fora porque não tem permissão de campo.
3. Pedi a publicação da OCR-000001.
4. Entrei como inspetor:
   - viu só o ATENAS e as abas permitidas, e recebeu a notificação;
   - a API respondeu **404** para outro empreendimento, **403** para laudos, **403** para alterar a análise e **403** para a administração.
5. Como revisora, abri as pendências e aprovei a publicação.
6. Abri a auditoria com o filtro de validações.
7. Entrei como cliente: foi direto para `/portal`, e a API interna respondeu **403**.

Sem erros de página e sem rolagem horizontal a 390 px.

## Limitações do MOD-14
- Não há troca nem recuperação de senha pelo próprio usuário, nem autenticação em dois fatores.
- Notificações só aparecem na tela: não há e-mail nem push.
- A matriz é por perfil, não por usuário. O acesso por empreendimento é por usuário.
- Para quem acessa todos os empreendimentos, as rotas sem classificação seguem só as verificações de cada serviço (todas já exigem a organização).
- Os vínculos de empreendimento são removidos sem guardar uma cópia; o histórico fica na auditoria.
- Por enquanto, `/portal` é só uma página de destino para o cliente. O portal completo entra no MOD-13.

---

# MOD-12 — Painel técnico (dashboard)

Telas e o cálculo de cada indicador em [README-TELAS.md](README-TELAS.md#parte-13--painel-técnico-mod-12). **Não há migração nova**: os números são calculados na hora a partir dos registros. Para atualizar:
```bash
git pull && npm install && npx prisma generate && npm run build && npm start
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-169 | Dashboard com os 15 indicadores, filtros por empreendimento e campanha | Implementado: os 15 indicadores (KPI-001 a KPI-015) aparecem em `/painel` e em `GET /api/dashboard?projectId=&campaignId=`, calculados só sobre os empreendimentos que o usuário pode ver. Sem campanha escolhida, entra a campanha mais recente (não cancelada) de cada empreendimento |

## Testes executados
`npm test`: **277 testes passando**, dos quais 3 são do MOD-12. O cenário de teste tem 2 blocos, 2 sistemas, 4 componentes, 2 campanhas, 5 ocorrências (uma persistente), prioridades validadas, um diagnóstico em elaboração, 3 ações (uma concluída e uma atrasada) e 3 documentos. Os testes conferem:
- **cada um dos 15 indicadores** contra os números esperados na campanha 1;
- a troca para a campanha mais recente quando nenhuma é escolhida, com a comparação: 2 × 3 ocorrências, 25% × 75% inspecionados, 1 persistente, 1 nova e 2 não reencontradas;
- o isolamento: usuário limitado a outro empreendimento não vê os números, empreendimento de outra organização dá 404, campanha sem empreendimento é recusada.

`tsc` e `next build` passaram sem erros. No navegador, o painel abriu com todos os empreendimentos e depois filtrado por ATENAS e CAMP-002, sem erros de página. A 390 px não houve rolagem horizontal. Pela API, o inspetor de demonstração recebeu os números de 1 empreendimento.

Também foi corrigido o menu lateral, que ficou longo depois do MOD-14: agora ele rola, e o nome do usuário e o botão Sair ficam sempre visíveis.

## Limitações do MOD-12
- Os indicadores são números do momento: não há série histórica nem exportação (a exportação entra no MOD-15).
- A natureza da ocorrência é o **tipo de irregularidade** cadastrado. Ocorrências sem tipo aparecem como "não classificada".
- Os gráficos são barras simples em HTML (sem biblioteca de gráficos).

---

# MOD-13 — Portal do cliente

Telas em [README-TELAS.md](README-TELAS.md#parte-14--portal-do-cliente-mod-13). Há **2 migrações novas** (`20270205000000_client_portal` e `..._integrity`). Para atualizar:
```bash
git pull && npm install && npx prisma generate && npm run db:migrate && npm run build && npm start
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-137 | Cliente vê só os empreendimentos autorizados | Implementado: o portal e a API `/api/portal/*` usam o escopo do usuário (MOD-14). Empreendimento fora do escopo dá 404. As rotas internas (`/api/projects/...`) respondem 403 ao cliente |
| RF-138 | Painel com dados publicados | Implementado: aba Resumo |
| RF-139 | Ocorrência em rascunho não aparece; aparece após publicação autorizada | Implementado: só ocorrências com publicação **aprovada**. Ao retirar a publicação, ela some de novo |
| RF-140 | Prioridades e classificação | Implementado: prioridade validada, natureza, riscos e diagnóstico aprovado |
| RF-141 | Localização | Implementado: bloco, pavimento, ambiente, componente e sistema |
| RF-142 | Fotos liberadas | Implementado: a foto precisa estar publicada e a ocorrência também |
| RF-143 | Ações publicadas | Implementado: aba Plano de ação e na ocorrência |
| RF-144 | Prazos e atrasos | Implementado: prazo, dias de atraso e próximos prazos |
| RF-145 | Laudos publicados | Implementado: só revisões emitidas e publicadas; rascunho não pode ser publicado (422). Download PDF e DOCX |
| RF-146 | Histórico de inspeções anteriores | Implementado: lista de inspeções com o número de ocorrências publicadas e filtro por inspeção |
| RF-147 | Notificações ao cliente | Implementado **dentro do sistema** (aviso no portal): publicação aprovada, triagem e respostas. Não há e-mail |
| RF-148 | Solicitações para triagem, sem validação automática | Implementado: solicitação SOL-nnnnnn com foto ou PDF; triagem só pela equipe, com resposta obrigatória; o banco impede criar já triada e alterar depois da triagem |
| RF-149 | Comentários | Implementado: no empreendimento, na ocorrência e na ação publicadas e em cada solicitação. Mensagens não podem ser editadas nem apagadas |
| RF-150 | Exportação de relatório gerencial | Implementado: PDF e DOCX gerados na hora só com dados publicados |

## Regras garantidas também no banco de dados
- Solicitação nasce como "recebida" e sem ocorrência ligada; depois da triagem não muda mais e não pode ser apagada.
- "Ligada" exige ocorrência do mesmo empreendimento; qualquer decisão exige resposta e quem fez a triagem.
- Comentários são só de inclusão (não há edição nem exclusão).

## Testes executados
`npm test`: **283 testes passando**, dos quais 6 são do MOD-13. Eles conferem: escopo do cliente e 403 na API interna; ocorrência em rascunho oculta até a aprovação e oculta de novo ao retirar a publicação (com a foto); aviso ao cliente; fotos; ação atrasada; laudo em rascunho não publicável e laudo publicado em PDF; painel e histórico; relatório gerencial PDF e DOCX; solicitação, triagem (incluindo os bloqueios do banco e a ligação oculta enquanto a ocorrência não é publicada) e comentários.

`tsc` e `next build` passaram. As migrações e o seed foram aplicados num banco vazio (o seed rodou duas vezes sem duplicar). No navegador: a equipe pediu a publicação de foto, ação e laudo do ATENAS e o revisor aprovou; o cliente de demonstração entrou no portal, viu as abas, comentou na ocorrência, baixou o laudo e o relatório gerencial em PDF e enviou uma solicitação com foto; o administrador fez a triagem e respondeu; o cliente recebeu os avisos. Pela API, o cliente recebeu 403 na rota interna e 404 numa ocorrência não publicada. A 390 px não houve rolagem horizontal e não houve erros de página.

## Manutenção no portal do cliente
Sem migração nova. Aba **Manutenção** no portal e cartões no Resumo (manutenções atrasadas, realizadas e próximas manutenções).
- **O que o cliente vê:** só planos de manutenção ativos com **versão publicada** (botão "Publicar versão" no plano, MOD-09). As atividades são as da versão publicada; alterações ainda não publicadas não aparecem. Plano sem versão publicada não existe para o portal (404).
- **Na aba:** versão e data de publicação, vigência, totais (realizadas, atrasadas, pendentes em 30 dias, previstas), gráficos (situação e Gantt), próximas manutenções (atrasadas e previstas para 90 dias), calendário completo do período (recolhido, com filtro por situação) e atividades com periodicidade, responsável, procedimento, verificação e normas.
- **Execuções:** a situação de cada data vem das execuções reais registradas pela equipe (realizada em dd/mm/aaaa). Na tela não aparecem custos nem comprovações (evidências).
- **Programa de Manutenção (NBR 5674) em PDF e DOCX:** botão na aba; o documento é montado da versão publicada (rodapé "Revisão NN", sem "conteúdo atual, não publicado"). Nas seções de ações corretivas e de reincidência entram só ações e ocorrências publicadas ao cliente. O documento mantém as seções de orçamento (custos estimados) e de inventário documental do modelo. Na tela interna, a exportação continua com o conteúdo atual.
- **Rotas:** `GET /api/portal/projects/{id}/maintenance` e `GET /api/portal/maintenance-plans/{id}/export?format=pdf|docx`, com o mesmo escopo de empreendimentos do portal.
- **Teste:** 1 teste novo no MOD-13 confere plano sem versão oculto, atividade alterada depois da publicação oculta, execução real refletida, ausência de custos na tela, resumo, PDF e DOCX da versão publicada (e o interno com o conteúdo atual) e 404 para empreendimento não liberado.

## Limitações do MOD-13
- Avisos só dentro do sistema; não há envio de e-mail nem push. A publicação de uma nova versão do plano de manutenção não gera aviso ao cliente.
- O cliente só comenta em empreendimento, ocorrência, ação publicada e solicitação (não em laudos ou fotos).
- A solicitação aceita um arquivo (foto ou PDF). Ela não cria a ocorrência sozinha: a equipe registra no app de campo.
- O relatório gerencial é gerado na hora e não fica guardado (o controle de versões de relatórios entra no MOD-15).

---

# MOD-15 — Relatórios, exportação e integração

Telas em [README-TELAS.md](README-TELAS.md#parte-15--exportação-importação-versões-e-integração-mod-15). Há **2 migrações novas** (`20270210000000_exports_integration` e `..._integrity`) e **2 dependências novas** (`exceljs` e `jszip`). Para atualizar:
```bash
git pull && npm install && npx prisma generate && npm run db:migrate && npm run build && npm start
```

## Situação dos requisitos
| RF | Requisito | Situação |
|---|---|---|
| RF-160 | Exportação Excel de ocorrências, componentes e indicadores autorizados | Implementado: `GET /api/projects/{id}/exports/spreadsheet?campaignId=` com as abas Ocorrências, Ações, Componentes e Indicadores; cada aba só entra se o perfil puder consultar o módulo. No portal, a planilha tem só o que foi publicado |
| RF-161 | Relatórios técnicos e gerenciais em PDF | Implementado: relatório técnico (ocorrências com fotos e ações) e gerencial (indicadores e prazos). Os laudos do MOD-08 continuam com seu próprio PDF |
| RF-162 | Documentos editáveis em DOCX | Implementado: cada emissão gera também o DOCX do mesmo conteúdo |
| RF-163 | Fotos organizadas por ocorrência | Implementado: ZIP com uma pasta por ocorrência e `indice.csv` com o SHA-256 de cada foto |
| RF-164 | Dados estruturados autorizados | Implementado: JSON (`siigp.project-export/1`) por seção autorizada |
| RF-165 | API autenticada (evolutivo) | Implementado: chave de API (`Authorization: Bearer`). Ela só consulta, com as permissões e empreendimentos do usuário, pode vencer e pode ser revogada. O banco guarda só o hash |
| RF-166 | Backup e restauração controlada | Implementado por linha de comando: `npm run backup` e `npm run restore`, com conferência de integridade. Veja abaixo |
| RF-167 | Importação com validação e relatório de erros | Implementado para componentes e intervenções (CSV ou XLSX): conferência sem gravar; depois, só as linhas válidas são gravadas, uma a uma, pelas regras da tela |
| RF-168 | Controle de versões de documentos e relatórios | Implementado: as versões de documentos (MOD-03) e as revisões de laudos (MOD-08) continuam preservadas. Os relatórios emitidos agora são versões numeradas e imutáveis, com SHA-256 conferido no download. Há uma página com o histórico de versões |

## Cópia de segurança (RF-166)
```bash
npm run backup                                   # gera backups/siigp-AAAAMMDD-HHMMSS.zip (banco + anexos)
npm run backup -- --verify backups/arquivo.zip   # confere o arquivo sem restaurar
# Restauração: num banco VAZIO, com as mesmas migrações
DATABASE_URL=postgresql://.../banco_novo npm run db:apply
npm run restore -- --file backups/arquivo.zip --target-url postgresql://.../banco_novo --target-storage ./storage-novo --confirm
```
- **O que vai na cópia:** um instantâneo consistente de todas as tabelas, os valores das sequências, os anexos e um manifesto.
- **O que o manifesto guarda:** as migrações, o número de linhas e o SHA-256 de cada parte, e uma impressão digital do conteúdo de cada tabela calculada pelo PostgreSQL.
- **A restauração recusa** se a cópia estiver adulterada, se o banco ou a pasta de destino não estiverem vazios, ou se as migrações forem diferentes.
- **Como os dados entram:** numa única transação. Os gatilhos de regra ficam desligados só durante a carga; chaves estrangeiras, unicidades e CHECKs continuam valendo.
- **Antes de confirmar:** o número de linhas e a impressão digital de cada tabela são conferidos de novo. Se algo não bater, nada é gravado. Os anexos são conferidos pelo SHA-256 depois de gravados.
- **Requisito:** o usuário do banco de destino precisa ser dono das tabelas, ou seja, quem aplicou as migrações.

## Regras garantidas também no banco de dados
- **Relatório emitido:** o número da versão é dado pelo banco, em sequência por empreendimento e tipo. A versão não pode ser alterada nem apagada.
- **Chave de API:** guarda só o hash, não pode ser apagada, e uma chave revogada não volta a valer. Nome, dono, hash e validade não mudam.

## Testes executados
`npm test`: **292 testes passando**, dos quais 9 são do MOD-15. Eles conferem:
- **Planilha:** conteúdo das abas e indicadores; aba omitida para perfil sem acesso; 404 fora do escopo; 403 do cliente na rota interna; planilha do portal só com o publicado.
- **Fotos e dados:** ZIP de fotos com pastas, índice e bytes idênticos; JSON por seção.
- **Relatórios emitidos:** versões v1, v2 e v1 (por tipo), PDF e DOCX com o conteúdo esperado; o banco bloqueia alteração e exclusão; arquivo adulterado no armazenamento é recusado; permissões para emitir.
- **Histórico de versões.**
- **Importação:** 8 linhas, das quais 5 inválidas e 1 recusada ao gravar, com só 2 criadas; arquivo com colunas erradas não grava nada; XLSX de intervenções com componentes por código e local ambíguo.
- **Chaves de API:** hash, revogação, vencimento e travas do banco.
- **Backup:** gera a cópia do banco de teste, detecta adulteração, recusa restaurar sem migrações, restaura num banco novo com todas as tabelas conferidas, gatilhos religados e sequências corretas, e recusa restaurar num banco que já tem dados.

`tsc` e `next build` passaram. As migrações e o seed foram aplicados num banco vazio (o seed rodou duas vezes sem duplicar). O backup do banco de desenvolvimento (106 tabelas, 799 linhas, 37 anexos) foi restaurado num banco novo com tudo conferido.

No navegador:
- O administrador baixou a planilha, o ZIP de fotos e o JSON do ATENAS.
- Emitiu o relatório técnico v1 e o gerencial v1 e v2, e baixou os PDFs.
- Importou um CSV com 6 linhas: 2 criadas, 4 apontadas com o motivo.
- Criou uma chave de API, que funcionou em GET (200, inclusive a planilha), foi recusada em POST (403) e parou de valer depois de revogada (401).
- A chave do inspetor recebeu 404 em outro empreendimento e 403 nos relatórios emitidos.
- O cliente baixou a planilha do portal e recebeu 403 na exportação interna.
- A 390 px não houve rolagem horizontal e não houve erros de página.

## Limitações do MOD-15
- A importação cobre componentes e intervenções. Clientes, empreendimentos e estrutura física ainda são cadastrados pela tela.
- **Backup e restauração só pela linha de comando** (não há tela): a cópia contém o banco inteiro, de todas as organizações, por isso é tarefa do operador do servidor. No plano gratuito do branch `Render`, os anexos ficam no banco (`STORAGE_DRIVER=database`) e entram na cópia como tabela; esse branch não recebeu o MOD-15.
- O arquivo de cópia é montado em memória. Para bases muito grandes, use também o backup nativo do PostgreSQL (`pg_dump`) e o do provedor.
- As chaves de API são só de consulta. Não há limite de requisições por chave além do limite geral do servidor.
- O relatório técnico inclui até 4 fotos JPEG/PNG por ocorrência.

---

# Gráficos por módulo

Telas em [README-TELAS.md](README-TELAS.md#parte-16--gráficos-por-módulo). **Não há migração nem dependência nova**: os gráficos são SVG/HTML próprios (`src/components/charts.tsx`). Para atualizar:
```bash
git pull && npm run build && npm start
```
- **Novas rotas:** `GET /api/projects/{id}/charts?campaignId=` (estrutura, componentes, ocorrências, riscos, mapa de calor e campanhas) e `GET /api/charts` (comparação entre empreendimentos).
- **Permissões:** as duas rotas respeitam o escopo de empreendimentos e o perfil. Uma seção sem permissão (por exemplo, ocorrências para quem não consulta Análise) não é enviada.
- **Dados já carregados:** manutenção, documentos e plano de ação montam os gráficos com os dados que a página já busca.

**Testes:** `npm test` tem 293 testes passando; 1 é novo e confere as contagens, o mapa de calor, a evolução por campanha, o escopo restrito e a seção oculta sem permissão. `tsc` e `next build` passaram. No navegador, as 9 telas abriram com os gráficos, sem erros de página, e sem rolagem horizontal a 390 px.

**Gráficos dinâmicos** (em todas as telas com gráfico: Painel, Empreendimentos, Estrutura, Componentes, Ocorrências, Campanhas, Plano de ação, Manutenção e Documentos):
- **Entrada animada** quando o gráfico aparece na tela: barras crescem em sequência, a rosca se desenha, a linha se traça, os pontos e as células do mapa de calor surgem, e os números (inclusive os cartões de KPI do Painel) contam até o valor.
- **Dica ao passar o mouse** com valor e porcentagem (do total, da linha ou da rosca), destacando o item e esmaecendo os demais. No gráfico de linha, uma guia vertical mostra todas as séries naquele ponto. Pelo teclado: Tab chega às barras clicáveis e à legenda; no gráfico de linha, as setas ← → percorrem os pontos.
- **Legenda clicável** na rosca, nas barras empilhadas, no gráfico de linha e na condição por sistema (KPI-015): esconde ou mostra a categoria e recalcula o gráfico. A última categoria visível não pode ser escondida.
- **Troca suave** ao mudar filtros: barras e fatias passam do valor antigo para o novo.
- Quem ativa "reduzir movimento" no sistema e a impressão recebem o gráfico pronto, sem animação. Os PDFs e DOCX não mudam.
- Os cliques continuam como antes: nos gráficos de Empreendimentos, cada barra abre o empreendimento. Clicar num gráfico ainda não filtra a lista da tela.

**Limitações:**
- O "avanço da vistoria" usa a data do último registro de cada item, então um item editado depois aparece no dia da edição.
- O Gantt de ações mostra no máximo 40 ações, as de prazo mais próximo.

---

# Dados de exemplo (SQL)

`prisma/exemplo/dados-exemplo-siigp.sql` coloca no banco três empreendimentos completos (residencial, comercial e escola), com estrutura, 65 componentes, quatro inspeções, 18 ocorrências analisadas, prioridades, diagnósticos, planos de ação, manutenção, reforma, laudo emitido, portal do cliente e tarefas, além de cinco usuários de exemplo (senha `Siigp-Exemplo-2026`, todos `@exemplo.siigp`). Fotos e anexos não entram, porque um SQL não grava arquivos.

```bash
psql "postgresql://usuario:senha@host:porta/banco" -f prisma/exemplo/dados-exemplo-siigp.sql
# ou, sem psql instalado (usa DATABASE_URL):
npm run db:exemplo
```
- Precisa das migrações aplicadas e de um administrador ativo.
- Roda numa única transação e para sem gravar nada se os dados de exemplo já existirem.
- Catálogo técnico, manifestações e critérios que a organização já tiver são reaproveitados.

O SQL é gerado pelos próprios serviços do sistema (`scripts/exemplo/cenario.ts` + `scripts/exemplo/gerar-sql.py`), então respeita todas as regras do banco.

**Testado:** num banco vazio, num banco que já tinha o catálogo inicial e outros critérios de prioridade, e rodando duas vezes (a segunda é recusada). Depois de aplicado, as telas (painel, ocorrências, ações, laudos, reformas, portal do cliente e app de campo) abriram sem erros, e os usuários de exemplo entraram com a senha acima.

## Normas (SQL)

`prisma/exemplo/normas-siigp.sql` preenche a biblioteca de normas com 26 normas e documentos legais de inspeção, manutenção e reforma predial: NBR 16747, 5674, 14037, 16280, 17170, 13752, 15575, 6118, 9575, 13755, 9050, 5410, 5419, 5626, 8160, 10844, 15527, 12693, 13714, 17240, 10898, 16083 e 16858, além da NR-10, da NR-35 e da Lei 13.589/2018 (PMOC). Também entram as edições, com a vigente marcada (conferida em dez/2026), e as seções "Geral" e uma por parte nas normas divididas em partes. As seções são ligadas aos tipos do catálogo padrão.

```bash
psql "postgresql://usuario:senha@host:porta/banco" -f prisma/exemplo/normas-siigp.sql
```
- Pode rodar mais de uma vez; o que já existe é mantido e só o que falta é inserido.
- Quando entra uma edição vigente nova, as outras edições daquela norma deixam de ser vigentes (igual à tela).
- Os números de itens internos das normas (ex.: 5.2.1) não entram: cadastre-os pela tela a partir do seu exemplar.

