# Sistema Integrado de Inspecao e Gestao-Predial

O objetivo futuro da plataforma é permitir que engenheiros realizem inspeções prediais, registrem ocorrências, caracterizem manifestações patológicas, realizem diagnósticos, elaborem laudos técnicos, planos de manutenção, planos de reforma e disponibilizem dashboards gerenciais aos clientes.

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

> 📖 Guia completo de todas as telas (RF01, MOD-02, melhorias, MOD-03 e MOD-04): **[README-TELAS.md](README-TELAS.md)**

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
- Não existe tela de cadastro de usuários (não faz parte do que foi pedido até agora). A equipe é escolhida entre os usuários que já existem, e hoje o seed cria só o administrador.
- Na web, os registros de campo são só para consulta. A edição é feita no app de campo, que também funciona no computador.
- Uma nova anotação substitui a anterior na exibição. A anterior fica guardada no banco.
- O vínculo "campanha" das avaliações do MOD-03 (RF-170/171) **continua em texto livre**: ainda não foi ligado às campanhas criadas aqui.

