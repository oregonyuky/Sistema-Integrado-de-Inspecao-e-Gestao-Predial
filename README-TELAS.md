# O que cada tela faz

Guia das telas do SIIGP (RF01 e MOD-02). Todas exigem login. Perfis: **Administrador** (tudo), **Editor** (cadastra e edita; não desativa itens do catálogo) e **Leitor** (somente consulta). Itens nunca são apagados: são **desativados** e continuam consultáveis.

Menu lateral: Empreendimentos · Clientes · Catálogo técnico · Normas · Manifestações · Responsáveis.
Abas do empreendimento: Visão geral · Estrutura física · Sistemas · Componentes · Intervenções · Responsáveis · Histórico.

---

## Parte 1 — Empreendimentos (RF01)

| Tela | Para que serve | Imagem |
|---|---|---|
| **Login** | Entrada com e-mail e senha; bloqueia tentativas repetidas. | ![](docs/screenshots/01-login.png) |
| **Empreendimentos (lista)** | Busca, filtra e abre empreendimentos; cria novo. | ![](docs/screenshots/02-empreendimentos.png) |
| **Clientes** | Cadastro de clientes (PF/PJ) com validação de campos. | ![](docs/screenshots/03-clientes.png) |
| **Formulário de empreendimento** | Cria/edita dados cadastrais, endereço e anexos. | ![](docs/screenshots/06-empreendimento-formulario.png) |
| **Visão geral** | Resumo do empreendimento e contagens. | ![](docs/screenshots/05-visao-geral.png) |
| **Estrutura física** | Árvore edifício → pavimento → ambiente; cria, edita, move e desativa locais. | ![](docs/screenshots/07-estrutura-fisica.png) |
| **Responsáveis** | Vincula responsáveis com período de vigência. | ![](docs/screenshots/09-responsaveis.png) |
| **Histórico** | Linha do tempo de alterações do empreendimento. | ![](docs/screenshots/10-historico.png) |

---

## Parte 2 — Catálogo técnico e sistemas prediais (MOD-02)

### Catálogo técnico (`/catalogo`) — RF-011, 013, 015, 016, 017, 019, 020
![Catálogo](docs/screenshots/mod02-catalogo.png)
Biblioteca mestre da organização, em árvore **Sistema → Subsistema → Tipo de componente** (o tipo pode ficar direto sob o sistema).
- **Buscar** por nome/código; **Expandir tudo / Recolher**; **Mostrar inativos**.
- **Novo sistema / subsistema / tipo**, **Editar / mover** (as referências existentes são preservadas).
- **Desativar / Reativar** (só Administrador): o item e o que está abaixo dele somem dos novos cadastros, mas componentes, critérios e vínculos já existentes continuam consultáveis.
- Aba **Critérios de inspeção** (só em tipos): perguntas que formam o formulário de inspeção do tipo — respostas Conforme/Não conforme, Sim/Não, Número (unidade, mín., máx.), Texto ou Escolha única; reordenar (↑ ↓), editar, desativar.
  ![Novo critério](docs/screenshots/mod02-criterio-modal.png)
- Aba **Normas aplicáveis**: normas/seções vinculadas ao item; as vinculadas ao sistema ou subsistema acima aparecem como "herdadas".
  ![Normas do item](docs/screenshots/mod02-catalogo-normas.png)

### Normas (`/normas`) — RF-019
![Normas](docs/screenshots/mod02-normas.png)
Biblioteca normativa: **Norma → Edições (uma "Vigente") → Seções**. Cria, edita, desativa/reativa cada nível; mostra quantos itens do catálogo usam cada seção. O resumo da seção é texto próprio do usuário.

### Manifestações (`/manifestacoes`) — RF-021
![Manifestações](docs/screenshots/mod02-manifestacoes.png)
Duas abas separadas: **Manifestações** (o que se observa: fissura, corrosão, infiltração…, com causas típicas) e **Classificações técnicas** (como se qualifica: gravidade, origem, risco, urgência). Uma manifestação pode ter várias classificações.
- A tabela de manifestações tem **uma coluna por dimensão**: Gravidade, Origem e Urgência sempre, e Risco e Outra só quando estão em uso. Quando falta classificação, a célula mostra "—".
- Gravidade, risco e urgência mostram o **nível de 1 a 4** com o nome, a cor e uma barra de 4 traços. A cor nunca aparece sozinha, sempre acompanha o texto.
- **Clique no nome** para editar. O botão **Desativar/Reativar** fica dentro da janela de edição.
- No celular, cada manifestação vira um cartão.

![Classificações](docs/screenshots/mod02-classificacoes.png)
Na aba Classificações técnicas, cada classificação tem dimensão, nome e, para gravidade, risco e urgência, um **Nível (1 a 4)**, que define a barra e a cor na tabela.

### Empreendimento › Sistemas — RF-018
![Sistemas](docs/screenshots/mod02-sistemas.png)
Seleciona, entre os sistemas do catálogo, os que existem naquele empreendimento. Mostra quantos componentes ativos cada um tem. Remover a seleção é bloqueado enquanto houver componentes ativos do sistema.

### Empreendimento › Componentes — RF-012, 014, 015, 016, 017
![Componentes](docs/screenshots/mod02-componentes.png)
Lista com busca (nome, plaqueta, ID, nº de série) e filtros por sistema, tipo e situação. **Novo componente**:
![Novo componente](docs/screenshots/mod02-componente-modal.png)
- O **tipo** só oferece tipos ativos de sistemas selecionados no empreendimento e **não muda depois**.
- O **local** vem da estrutura física do mesmo empreendimento.
- Cada componente recebe um **ID único e imutável** (`CMP-000001`, gerado pelo banco).

### Detalhe do componente — RF-016, 020, 019, 022 (parcial)
![Detalhe](docs/screenshots/mod02-componente-detalhe.png)
Dados do componente, local completo, **formulário de inspeção do tipo** (prévia), **normas aplicáveis** (inclui herdadas) e **histórico** de alterações de cadastro. ⚠️ Inspeções e ocorrências ainda não existem no sistema, então o histórico (RF-022) mostra só o cadastro e a tela avisa isso.

### No celular
![Catálogo no celular](docs/screenshots/mod02-mobile-catalogo.png)
As telas se adaptam a 390 px de largura (sem rolagem horizontal da página, verificado).


---

## Parte 3 — Melhorias (dez/2026): tipos de área, intervenções e hierarquia NH01–NH05

Regra geral: onde há lista de opções (tipos de área, categorias de área, tipos de intervenção), o sistema já vem com os itens prontos e o usuário pode acrescentar os seus pela opção **"+ Novo…"** no próprio seletor. Os itens prontos não podem ser alterados nem desativados, e nada do que já está cadastrado muda. Os itens novos valem para a organização inteira e aparecem também nos próximos empreendimentos.

### Estrutura física › Nova área sem edificação: "+ Novo tipo"
![Novo tipo de área](docs/screenshots/melhoria-1-novo-tipo-area.png)
O campo **Tipo** mostra os tipos padrão e os tipos criados pela organização. Ao escolher **+ Novo tipo…**, abre um campo para digitar o nome. O tipo é salvo e já fica selecionado. Os tipos personalizados valem só para áreas sem edificação (primeiro nível do empreendimento).

### Estrutura física: árvore NH01 › NH02 › NH03 › NH04 › NH05
![Árvore NH](docs/screenshots/melhoria-3-sistema-integrado.png)
A árvore junta a estrutura física e a técnica, com a etiqueta do nível em cada item:

| Nível | O que é | Exemplo |
|---|---|---|
| NH01 | Bloco ou local (edificação, área de lazer, estacionamento, área sem edificação) | Bloco 01 |
| NH02 | Pavimento | Térreo |
| NH03 | Sistema cadastrado **naquele pavimento** | Sistema estrutural |
| NH04 | Tipo de componente | Pilares |
| NH05 | Componente individual | Pilar 01 |

- No detalhe de um pavimento, **Adicionar sistema (NH03)** escolhe um sistema do catálogo. O sistema também passa a constar como selecionado na aba Sistemas.
- No detalhe de um sistema: **Novo componente** (o componente fica naquele pavimento e sistema), **Remover do local** (bloqueado enquanto houver componentes ativos) e **Vincular a um sistema integrado**.
- **Sistema integrado** liga o mesmo sistema de pavimentos diferentes (ex.: hidráulico do Térreo e do 1º pavimento = "Hidráulico Bloco 01"). Cada pavimento mantém os próprios componentes. O detalhe mostra "Continua em: …".

![Novo componente no sistema](docs/screenshots/melhoria-3-novo-componente.png)

### Empreendimento › Sistemas: sistemas integrados
![Sistemas integrados](docs/screenshots/melhoria-3-sistemas-integrados.png)
Lista os sistemas integrados com os pavimentos que cada um reúne. Permite criar, renomear e desativar. Desativar mantém os vínculos para o histórico.

### Catálogo técnico › tipo › "Campos técnicos"
![Campos técnicos](docs/screenshots/melhoria-3-campos-tecnicos.png)
Define a **parametrização do componente** por tipo, por exemplo: pilar → seção, dimensões e fck; bomba → potência e vazão; tubulação → material, diâmetro e aplicação. Cada campo pode ser texto, número (com unidade), data, sim/não ou lista de opções, e pode ser obrigatório. O código e o tipo de dado não mudam depois de criados. Desativar um campo mantém os valores já preenchidos.

### Ficha do componente
![Ficha do componente](docs/screenshots/melhoria-3-ficha-componente.png)
- **Parametrização do componente**: preenche os campos técnicos do tipo, com validação e aviso de campos obrigatórios pendentes.
- **Parametrização da inspeção**: mostra os critérios **herdados do tipo**. Cada critério herdado pode ser **dispensado** para este componente, com motivo, e voltar a ser exigido depois. Também é possível criar **critérios só deste componente**.
- **Fotos de identificação**: envia PNG, JPG ou WEBP com legenda. **Remover** só oculta a foto: o arquivo e o registro ficam guardados. O registro fotográfico **da inspeção** fica para o módulo de inspeções.
- **Intervenções** em que o componente aparece, normas aplicáveis e histórico (inclui parametrização, critérios e fotos).

### Empreendimento › Intervenções
![Intervenções](docs/screenshots/melhoria-2-intervencoes.png)
Registra as atividades do condomínio. Os tipos prontos são **Manutenção, Reforma, Demolição e Ampliação** (obra nova que aumenta a área coberta), e o usuário pode acrescentar outros.

![Nova intervenção](docs/screenshots/melhoria-2-nova-intervencao.png)
Cada intervenção (ex.: "Ampliação 1") tem:
- situação (planejada, em andamento, concluída, cancelada) e datas;
- local principal (opcional);
- **áreas por categoria**: área coberta, área descoberta e subsolo vêm prontas, e o usuário pode criar outras com "+ Nova categoria". A tela mostra o total em m²;
- **componentes** (itens da parametrização) em que a intervenção é feita, por exemplo a reforma da Bomba 01.

Uma reforma na mesma área ou no mesmo componente é registrada como outra intervenção. Desativar não apaga nada.
O campo de texto "Ampliações" do formulário do empreendimento foi mantido para não perder o que já estava escrito, com um aviso indicando a aba Intervenções.

### No celular
![Ficha no celular](docs/screenshots/melhoria-mobile-ficha.png)
Estrutura, Sistemas, Intervenções e a ficha do componente foram verificadas a 390 px de largura, sem rolagem horizontal da página.
