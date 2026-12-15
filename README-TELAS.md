# O que cada tela faz

Guia das telas do SIIGP (RF01, MOD-02 a MOD-12 e MOD-14). Todas exigem login. Perfis: **Administrador** (tudo), **Editor** (cadastra e edita; não desativa itens do catálogo) e **Leitor** (somente consulta). Itens nunca são apagados: são **desativados** e continuam consultáveis.

Menu lateral: Empreendimentos · Clientes · Catálogo técnico · Normas · Manifestações · Tipos de documento · Instrumentos · Prioridade e risco · Modelo de laudo · App de campo · Responsáveis · Usuários (só administrador).
Abas do empreendimento: Visão geral · Estrutura física · Sistemas · Componentes · Intervenções · Documentos · Anamnese · Avaliações · Campanhas · Ocorrências · Responsáveis · Histórico.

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

---

## Parte 4 — Gestão documental e levantamento de dados (MOD-03)

### Menu › Tipos de documento
![Tipos de documento](docs/screenshots/mod03-tipos-documento.png)
Lista os tipos de documento da organização, cada um com uma **classe**: projeto, manual, laudo, ART, RRT, certificado ou outro. São 15 tipos prontos, entre eles projeto arquitetônico, estrutural, elétrico, hidrossanitário e de incêndio, manual de uso, laudo de SPDA, AVCB/CLCB, habite-se e registros de manutenção. Para cada tipo dá para definir:
- se **exige vencimento**: o documento enviado precisa ter data de validade;
- se entra no **checklist padrão** (botão "Adicionar documentos padrão").

Os tipos prontos não podem ser alterados. O usuário pode criar os seus e desativá-los.

### Empreendimento › Documentos
![Documentos](docs/screenshots/mod03-documentos.png)
- **Resumo no topo**: quantos itens estão no checklist, pendentes, solicitados, recebidos e indisponíveis, e quantos documentos estão vencidos ou vencem em até 30 dias.
- **Checklist documental**: os documentos que a inspeção precisa. "Adicionar documentos padrão" inclui os tipos marcados como padrão sem duplicar os que já estão na lista, e "Novo item" acrescenta um item avulso. Cada item tem uma **situação**:
  - **Pendente**;
  - **Solicitado**, com data, a quem foi pedido e prazo. Quando o prazo passa, aparece "prazo vencido";
  - **Recebido**, com data;
  - **Indisponível**, com motivo obrigatório (ex.: "a construtora não entregou o projeto elétrico").

  Ao enviar um arquivo pelo item (botão "Enviar arquivo"), o item passa para Recebido. Uma data de situação nunca pode ser futura.
- **Documentos do empreendimento**: busca por título, número ou emissor, com filtros de classe e de validade. Mostra a validade, a versão atual (com link para baixar) e o resultado da última análise.

**Enviar documento** aceita PDF, imagens (PNG, JPG, WEBP), planilhas (XLSX, XLS, CSV), DOCX e TXT. O tipo do arquivo é conferido pelo conteúdo, não só pela extensão. O documento guarda tipo, título, número, emissor, responsável técnico, emissão, vencimento e o item do checklist que ele atende.

### Ficha do documento
![Ficha do documento](docs/screenshots/mod03-documento-detalhe.png)
- **Validade**: válido, vence em até 30 dias (mostra quantos dias faltam), vencido, vencimento não informado (quando o tipo exige) ou sem validade.
- **Versões**: "Enviar versão" acrescenta um novo arquivo com a nota "o que mudou". As versões anteriores ficam guardadas e podem ser baixadas. Uma versão nunca é alterada nem apagada, e o banco de dados impede isso.
- **Análise documental**: o resultado pode ser conforme, conforme com ressalvas (as ressalvas são obrigatórias), não conforme ou não avaliável, com data, analista, versão analisada e texto. Uma análise não se edita: para corrigir, ela é **anulada com motivo** e uma nova é registrada. A anulada continua visível.
- **Vínculos**: ligam o documento a um sistema do empreendimento ou a um componente. O documento passa a aparecer na ficha do componente (abaixo).

### Ficha do componente › Documentos
![Documentos na ficha do componente](docs/screenshots/mod03-componente-documentos.png)
Mostra os documentos vinculados ao componente e também os vinculados ao sistema dele, indicando de onde vem o vínculo e a validade.

### Empreendimento › Anamnese
![Anamnese](docs/screenshots/mod03-anamnese.png)
Registra o histórico de **uso, manutenção, reformas** e os **relatos dos responsáveis**. Cada registro tem:
- assunto, título e relato;
- data do fato ou período aproximado ("desde 2022");
- fonte da informação: entrevista, questionário, documento, vistoria ou outra;
- quem informou: um responsável cadastrado ou um nome digitado, com a função. Isso é obrigatório no assunto "Relato de responsável";
- opcionalmente, o sistema e o componente relacionados.

Os registros aparecem agrupados por assunto. O painel "Já registrado em outras abas" mostra os marcos do **Histórico** e as **Intervenções**, para não repetir informação.

### Empreendimento › Avaliações (manutenção e uso)
![Avaliação finalizada](docs/screenshots/mod03-avaliacao-final.png)
Há dois tipos: **Avaliação da manutenção** (RF-170) e **Avaliação do uso** (RF-171). Cada avaliação tem:
- conceito: adequado, parcialmente adequado, inadequado ou não avaliável;
- fundamentação;
- ocupação e uso observados (só na avaliação do uso);
- informações indisponíveis;
- limitações;
- conclusão;
- recomendações com prioridade alta, média ou baixa;
- os documentos e registros de anamnese considerados.

![Formulário da avaliação](docs/screenshots/mod03-avaliacao-modal.png)
A avaliação começa como **rascunho**, que pode ser salvo incompleto. **Finalizar** exige conceito, fundamentação e conclusão, e diz o que falta. Depois de finalizada, a avaliação fica travada no sistema e no banco de dados. O campo **"Campanha / referência da inspeção"** é texto livre, porque o cadastro de campanhas (RF-032) ainda não existe.

### No celular
![Documentos no celular](docs/screenshots/mod03-mobile-documentos.png)
Documentos, Anamnese e Avaliações foram verificadas a 390 px de largura, sem rolagem horizontal da página.

---

## Parte 5 — Aplicativo de inspeção em campo (MOD-04)

O trabalho tem duas partes:
- **No sistema (web):** criar a campanha, gerar o roteiro e acompanhar o progresso.
- **No app de campo (`/campo`):** a equipe registra a vistoria pelo celular. O app abre no navegador, funciona sem internet e envia tudo quando a conexão volta.

### Empreendimento › Campanhas › Nova campanha
![Nova campanha](docs/screenshots/mod04-campanha-nova.png)
A campanha é a ordem de inspeção. Ela tem:
- título e período previsto (início e fim);
- **escopo** (texto);
- **áreas**: o empreendimento inteiro, ou edificações e pavimentos marcados;
- **sistemas**: vêm marcados todos os sistemas selecionados na aba Sistemas;
- **equipe**: pelo menos um coordenador. Só a equipe registra dados em campo, mas o administrador pode sempre.

O código é gerado automaticamente (CAMP-001, CAMP-002…).

### Detalhe da campanha
![Campanha](docs/screenshots/mod04-campanha.png)
- **Gerar roteiro / Atualizar roteiro**: reúne os componentes ativos das áreas e sistemas do escopo, na ordem bloco › pavimento › ambiente › sistema › tipo. Se o escopo ou o cadastro mudar, um aviso mostra quantos itens entrariam e quantos sairiam. Ao atualizar, um item que já tem dados nunca é apagado: ele fica marcado como "fora do escopo".
- **Progresso**: a barra e os contadores separam vistoriados, parciais, não aplicáveis, inacessíveis e pendentes. Também mostram ocorrências, fotos, medidas, critérios não aplicáveis e a condição observada.
- **Limitações da vistoria**: locais não acessados (com a justificativa e quantos componentes foram afetados), itens com vistoria parcial (o que foi e o que não foi avaliado), itens inacessíveis e itens não aplicáveis.
- **Conflitos de sincronização**: mostra o valor do servidor e o enviado pelo aparelho, com os botões "Manter o do servidor" e "Usar o do aparelho".
- **Condições ambientais** registradas em campo, a **lista de itens do roteiro** (com filtros) e o **registro de sincronização** (cada operação recebida, com o resultado, o usuário e a hora no aparelho).
- Ações: Iniciar, Concluir, Cancelar (com motivo) e Reabrir (só o administrador). Campanha concluída ou cancelada não aceita mais dados do app.

### Registro de um componente (consulta)
![Registro](docs/screenshots/mod04-registro.png)
Mostra a cobertura e a condição, as respostas do checklist, as ocorrências, as fotos (a anotada, com link para o **original intacto**), as medidas com o instrumento e os áudios com a transcrição. Cada item mostra **quem registrou e quando**. Se o registro foi feito sem conexão e a hora do aparelho difere da hora de chegada ao servidor, aparecem as duas. Na web essa tela é só de consulta: os dados são lançados no app de campo, que também funciona no computador.

### Menu › Instrumentos
Cadastro dos instrumentos de medição: código, nome, fabricante, modelo, número de série, calibração e validade da calibração. Calibração vencida aparece em vermelho aqui e como alerta no app ao escolher o instrumento.

### App de campo › roteiro e navegação
![Roteiro no celular](docs/screenshots/mod04-campo-roteiro.png)
- O topo mostra o progresso e a situação do envio: "Tudo enviado", "N a enviar", "Sem conexão · N no aparelho" ou "não aceito(s)".
- A navegação segue **bloco › pavimento › ambiente › sistema › componente**. Os níveis que não existem são pulados. Cada nível mostra quantos itens estão pendentes.
- **Buscar** localiza um componente pelo nome, pelo ID ou pela plaqueta.
- **Local não acessado…** aparece em um bloco, pavimento ou ambiente. A justificativa é obrigatória. Os componentes pendentes daquele local passam a "inacessível", e o local entra no resumo de limitações. "Acesso liberado" desfaz a marcação.

### App de campo › componente
![Componente registrado sem conexão](docs/screenshots/mod04-campo-componente-offline.png)
- **Cobertura da vistoria**: pendente, vistoriado, parcial, inacessível ou não aplicável. Parcial exige as partes avaliadas e o que não foi avaliado. Inacessível e não aplicável exigem justificativa.
- **Condição observada**: bom, regular, ruim ou crítico, com observações. Fica separada da cobertura.
- **Checklist**: os critérios do tipo do componente, sem os dispensados, mais os critérios próprios do componente. Cada critério pode ser marcado como **não se aplica**, com justificativa obrigatória.
- **Ocorrências**: várias por componente. Cada uma tem título, manifestação do catálogo, onde fica no componente, descrição e localização GPS opcional.
- **Fotos**: abrem a câmera do celular e podem ser ligadas a uma ocorrência. Há uma opção para registrar o GPS, que o navegador pede para autorizar.
- **Medidas**: o que foi medido, valor, unidade, método, onde foi medido, instrumento, ocorrência e data e hora.
- **Áudio**: grava a observação. A transcrição é **digitada** pelo usuário e depois marcada como revisada. Se o texto mudar depois de revisado, volta a ser rascunho.
- **Próximo pendente do roteiro** leva ao próximo item ainda não vistoriado.
- **Tudo é salvo sozinho**, sem botão de salvar. O texto é gravado no aparelho logo depois que a pessoa para de digitar, e o rodapé mostra "Salvo no aparelho às hh:mm". Um registro incompleto (por exemplo, parcial sem a limitação) fica como **rascunho** no aparelho e só é enviado quando estiver completo.

### App de campo › anotação de foto
![Anotação](docs/screenshots/mod04-campo-anotacao.png)
As marcações disponíveis são seta, círculo, retângulo, traço livre e texto, em três cores, com a opção de desfazer. Ao salvar, o app gera **outra imagem** e guarda também o desenho. A foto original não é alterada, e a tela da foto alterna entre "Anotada" e "Original".

### App de campo › sem internet e sincronização
![Sincronização](docs/screenshots/mod04-campo-sincronizacao.png)
1. Na primeira vez, abra a campanha **conectado**. O app baixa a campanha e guarda as telas no aparelho. A tela de sincronização passa a mostrar "Pronto para abrir sem internet".
2. Sem internet, tudo continua funcionando: navegação, checklist, ocorrências, medidas, fotos, anotações, áudio, condições ambientais e locais não acessados. Os dados continuam no aparelho mesmo depois de fechar o navegador ou reiniciar o celular.
3. Quando a conexão volta, o app envia sozinho. O envio também acontece a cada minuto e pelo botão "Sincronizar agora". O envio segue a ordem dos registros e um arquivo por vez. Se cair no meio, recomeça de onde parou. Reenviar nunca duplica.
4. **Conflito**: se outra pessoa mudou o mesmo campo desde a última cópia, o valor do servidor é mantido e o conflito aparece no app e na web para decisão. Os campos sem conflito são aplicados normalmente.
5. **Não aceitos**: uma alteração recusada pelo servidor (por exemplo, campanha já concluída) fica listada com o motivo e pode ser descartada.

![Reaberto sem conexão](docs/screenshots/mod04-campo-reaberto-offline.png)

---

## Parte 6 — Caracterização e classificação de ocorrências (MOD-05)

As ocorrências nascem no app de campo (MOD-04). Na web elas são analisadas: classificadas, caracterizadas, ligadas às evidências, investigadas e, por fim, diagnosticadas. O diagnóstico só vale depois de aprovado por um revisor técnico.

### Empreendimento › Ocorrências
![Ocorrências](docs/screenshots/mod05-ocorrencias.png)
A tela lista todas as ocorrências do empreendimento, de todas as campanhas, cada uma com o seu código **OCR-000001**. Esse código é único, gerado automaticamente e não muda nunca, mesmo se o título ou o componente forem editados.
- Filtros: campanha, situação do diagnóstico, risco (alto, ou médio e alto) e investigação pendente.
- Colunas: componente, manifestação e tipo de irregularidade, maior risco, situação da causa, diagnóstico e quantidade de evidências.
- **Não conformidades documentais** (por exemplo, projeto ausente ou ART faltando) ficam **em outra lista**, com código próprio **NCD-000001**. Cada uma tem título, descrição, documento ou item do checklist (um dos dois é obrigatório), campanha, seção normativa e referência em texto. Pode ser resolvida (a resolução é obrigatória) e reaberta. Elas nunca se misturam com as ocorrências de campo.

### Ficha da ocorrência
![Ficha da ocorrência](docs/screenshots/mod05-ficha.png)
Cada bloco tem o seu botão **Editar**:
- **Identificação e localização:**
  - título;
  - manifestação escolhida no catálogo **ou descrita** em texto quando não existe no catálogo;
  - descrição;
  - local do ponto (um local cadastrado do mesmo empreendimento);
  - ponto específico em texto (ex.: "face leste, a 1,80 m do piso").

  Mostra também o componente, a campanha, o caminho bloco › pavimento › ambiente › sistema e o GPS registrado em campo.
- **Classificação:**
  - tipo de irregularidade;
  - classificações técnicas do catálogo (no máximo uma de cada tipo: gravidade, origem, risco, urgência);
  - seções da biblioteca de normas e uma referência normativa em texto.

  Os tipos de irregularidade já vêm cadastrados: anomalia endógena, exógena, natural e funcional, e falha de uso, operação ou manutenção. O botão **"+ Novo tipo"** acrescenta outros.
- **Caracterização:** extensão (valor e unidade, ou descrição), intensidade e distribuição. As duas últimas aceitam "não se aplica".
- **Causa provável e mecanismo:**
  - a causa pode ser **hipótese fundamentada**, que exige a descrição e a fundamentação, ou **causa indeterminada**, que exige a justificativa;
  - o mecanismo pode ser identificado ou hipótese, sempre com a descrição.

  **Registrar a causa não cria diagnóstico.**
- **Consequências e riscos:** efeitos observados e potenciais. Impacto em segurança, habitabilidade e funcionalidade (sem impacto, baixo, médio ou alto), com a descrição.
- **Evolução:** estável, em evolução, recorrente ou não avaliada. Sempre exige as evidências temporais ou o motivo de não ter sido avaliada. É possível ligar a ocorrência à **mesma ocorrência numa campanha anterior** (mesmo componente), e as duas fichas mostram o vínculo.
- **Evidências:** fotos, medidas e áudios do mesmo componente na mesma campanha, com o botão **"Usar como evidência"** (a foto vinculada fica com borda verde). Também é possível vincular **documentos** do empreendimento, com uma nota.
- **Investigação complementar:** a necessidade de avaliação especializada (por exemplo, sondagem ou ensaio de isolamento), com a justificativa. A situação vai de necessária a encaminhada, em andamento e concluída (ou cancelada):
  - encaminhar exige para quem e a data;
  - concluir exige a data e o resultado;
  - um documento com o laudo pode ser ligado.

### Diagnóstico, prognóstico e validação técnica
![Diagnóstico aprovado](docs/screenshots/mod05-diagnostico-aprovado.png)
1. **Elaborar diagnóstico** cria um rascunho com: resultado (**conclusivo** ou **investigação inconclusiva**), conclusão, fundamentação, motivo da inconclusão e prognóstico (evolução provável e consequências, com fundamentação).
2. **Enviar para validação** confere três coisas:
   - se o diagnóstico está completo;
   - se a **causa provável** já foi registrada;
   - se, no caso de diagnóstico conclusivo, existe **ao menos uma evidência** ligada à ocorrência.

   Depois de enviado, o diagnóstico não pode mais ser editado.
3. Um **revisor técnico** (usuário marcado como tal, com registro CREA/CAU) **aprova** ou **devolve**. Devolver exige o comentário do que ajustar. **Quem enviou não pode aprovar.** A aprovação grava o nome e o registro do revisor.
4. O diagnóstico aprovado não muda mais. **Nova revisão** cria um rascunho a partir do aprovado. O aprovado anterior continua valendo até a nova revisão ser aprovada, e então passa a "substituído". Todas as revisões e pareceres ficam no histórico.

### Menu › Usuários (só administrador)
![Usuários](docs/screenshots/mod05-usuarios.png)
Tela mínima: criar usuário (nome, e-mail, perfil, senha inicial), editar o perfil e **marcar como revisor técnico** (registro profissional obrigatório), e desativar. Ainda não há troca de senha pela tela.

### No app de campo
![Ocorrência no app](docs/screenshots/mod05-campo-ocorrencia.png)
A ocorrência mostra o código OCR depois de sincronizada. Dá para **descrever a manifestação** quando ela não está no catálogo, e o bloco **Caracterização** registra extensão, intensidade e distribuição já em campo, inclusive sem internet. O resto da análise é feito na web.

---

## Parte 7 — Prioridades e risco (MOD-06) e central de análise técnica (MOD-07)

### Prioridade da ocorrência (na ficha)
![Prioridade](docs/screenshots/mod06-prioridade.png)
- **Atribuir prioridade:** o profissional escolhe **P1, P2 ou P3** e o critério normativo aplicado. O botão **"Ver critérios"** mostra o texto de cada um. O sistema **nunca deduz** a prioridade a partir da manifestação, e o critério precisa ser do mesmo nível da prioridade escolhida.
- **A avaliação começa como proposta.** Só um **revisor técnico** valida, e a validação fica **bloqueada** enquanto faltar a justificativa técnica ou o prazo de tratamento:

  ![Validação bloqueada](docs/screenshots/mod06-validacao-bloqueada.png)
- **Matriz auxiliar** (probabilidade × consequência): é opcional e aparece separada da prioridade. Ela mostra o resultado e a faixa (ex.: "Risco alto"), mas não muda o P1, P2 ou P3.
- **Risco imediato à segurança:** exige a descrição das medidas imediatas. A ocorrência aparece **em destaque (faixa vermelha)** no topo do empreendimento e da central, só para quem tem perfil de edição. O botão **"Registrar comunicação"** guarda para quem, quando, por qual meio, o que foi dito e as medidas tomadas.
- **Reclassificar** cria uma nova avaliação, que exige o motivo. A anterior fica **substituída**, e todas continuam visíveis com autor, justificativa e datas. Uma avaliação validada não muda, nem no banco de dados.

### Recomendações técnicas, cenários e histórico (na ficha)
- **Recomendações técnicas** (código **REC-000001**): ação corretiva, preventiva ou investigativa, com descrição e prazo sugerido.
- **Diagnóstico** ganhou o campo **limitações** e os **cenários de evolução**: título, premissa, evolução esperada, consequências, horizonte e fundamentação. No envio para validação, o sistema grava **a causa, o mecanismo e as evidências** considerados. Se a análise mudar depois, o diagnóstico continua mostrando o que foi usado.
- **Histórico de alterações:** tudo o que mudou na ocorrência, em campo e no escritório, com autor, hora e o valor anterior e o novo:

  ![Histórico](docs/screenshots/mod06-historico.png)

### Empreendimento › Ocorrências (central de análise)
![Central](docs/screenshots/mod06-central.png)
- Filtros de **campanha, sistema, localização** (bloco, pavimento ou área, incluindo o que está abaixo) e **prioridade**, além dos filtros anteriores. A tabela mostra a prioridade vigente, o prazo e a marca de risco imediato.
- A aba **Pendências técnicas** lista as ocorrências com análise incompleta e mostra **o que falta** em cada uma: causa, prioridade validada, diagnóstico aprovado ou recomendação. Também lista as **investigações pendentes**, com as atrasadas em destaque:

  ![Pendências](docs/screenshots/mod06-pendencias.png)
- A aba **Comparar campanhas** escolhe duas campanhas e mostra, por componente, as ocorrências **persistentes** (ligadas como "mesma ocorrência em campanha anterior"), **novas** e **não reencontradas**, com a mudança de prioridade:

  ![Comparação](docs/screenshots/mod06-comparacao.png)

### Menu › Prioridade e risco
![Configuração](docs/screenshots/mod06-config.png)
O administrador edita os **critérios de P1, P2 e P3**, que podem ser ligados a uma seção da biblioteca de normas, e as **metodologias auxiliares**:
- nome dos eixos;
- níveis de cada eixo (de 2 a 10);
- faixas do resultado.

A matriz é mostrada como tabela. Mudar uma metodologia não altera as avaliações já feitas.

---

## Parte 8 — Plano de ação (MOD-11)

Fica na aba **Empreendimento › Plano de ação**.

### Criar um plano a partir das recomendações e ocorrências
![Novo plano](docs/screenshots/mod11-novo-plano.png)
- **Novo plano de ação** lista as ocorrências do empreendimento, que podem ser filtradas por campanha. Cada uma mostra a prioridade técnica e as **recomendações (REC-…)**. Marque o que deve virar ação: cada recomendação marcada vira uma ação, e "Tratar a ocorrência" cria uma ação para a ocorrência sem recomendação.
  - O que já tem ação aberta aparece marcado como **"já em ACT-…"**.
- **Prazo:** cada ação usa o prazo sugerido da recomendação. Se ele não existir, usa o prazo da prioridade da ocorrência e, por último, o **prazo padrão**.
- **Responsável:** todas as ações recebem o responsável escolhido no plano, que pode ser trocado depois em cada ação.
- Se faltar algo, **nenhuma ação é criada** e a mensagem diz qual item está sem prazo.
- O plano recebe o código **PLA-000001** e cada ação recebe o código **ACT-000001**.

### Acompanhamento
![Lista de ações](docs/screenshots/mod11-lista-final.png)
- Números do empreendimento: planos, ações, concluídas e atrasadas. Cada plano mostra quantas ações há em cada situação.
- Filtros por **situação** (abertas, pendente, em andamento, bloqueada, concluída), **prioridade técnica**, **responsável** e **só atrasadas**. "Filtrar" no plano mostra só as ações dele.
- A coluna **Prioridade técnica** vem da ocorrência, validada no MOD-06, e a coluna **Situação** mostra o andamento da ação. São informações separadas: concluir uma ação não muda a prioridade, e reclassificar a ocorrência não muda a situação.
- **Nova ação** no plano cria uma ação avulsa com estes dados:
  - ocorrência e, se houver, recomendação, que precisa ser dessa ocorrência;
  - justificativa, responsável e prazo, todos obrigatórios;
  - critério de aceitação.

### Ficha da ação
![Ação](docs/screenshots/mod11-acao.png)
- **Iniciar → Pedir validação técnica → (revisor) Validar execução → Concluir.**
- **Bloquear** exige o motivo, que aparece em destaque. **Retomar** volta a ação para em andamento.
- **Evidências:** cada uma tem descrição e, opcionalmente, um arquivo (foto, PDF, planilha…). Imagens aparecem em miniatura. Uma evidência não é apagada: só pode ser ocultada, e não pode ser ocultada enquanto a validação estiver pendente.
- **Validação técnica:** só um **revisor técnico** aprova a execução ou a devolve com motivo. Uma execução devolvida volta para correção, e depois a validação pode ser pedida de novo.
- **Concluir** fica **bloqueado** sem evidência e, quando a ação exige validação, sem a aprovação. Por padrão toda ação exige validação, e só o administrador pode retirar essa exigência antes do pedido.

  ![Conclusão bloqueada](docs/screenshots/mod11-conclusao-bloqueada.png)
- **Registrar reinspeção:** data, resultado (resolvido, resolvido em parte ou não resolvido), o que foi verificado e a campanha, se houver. Fica disponível depois que a validação é pedida ou a ação é concluída.
- **Editar:** se a mudança for no **prazo ou no responsável**, a tela pede o motivo.
- **Histórico da ação:** tudo o que mudou, com o autor, a hora e o valor anterior e o novo:

  ![Histórico](docs/screenshots/mod11-historico.png)

Na ficha da **ocorrência**, o quadro **"Ações do plano"** mostra as ações ligadas a ela e a situação de cada uma. A tela funciona no celular:

![Celular](docs/screenshots/mod11-mobile.png)

---

## Parte 9 — Laudo de inspeção predial (MOD-08)

### Empreendimento › Laudos
![Lista](docs/screenshots/mod08-lista.png)
**Novo laudo** cria um laudo a partir de uma campanha. O laudo recebe o código **LAU-000001** e começa na **revisão 0, em elaboração**. Na lista aparecem a revisão vigente, com os botões PDF e DOCX, e a revisão em elaboração.

### Elaborar a revisão
![Editor](docs/screenshots/mod08-editor.png)
- O laudo segue o modelo escolhido e é **montado a partir dos dados do sistema**:
  - contratante e empreendimento;
  - áreas, idade, tipologia, blocos e sistemas;
  - datas, equipe, escopo e instrumentos da campanha;
  - checklist de documentos e análises;
  - itens inspecionados e não inspecionados, com o motivo;
  - ocorrências com causa, riscos, prioridade **validada** e diagnóstico **aprovado**;
  - recomendações e avaliações de manutenção e uso.
- **O profissional escreve:**
  - a caracterização técnica;
  - a metodologia (já vem com um texto padrão, que pode ser editado);
  - os procedimentos;
  - a **conclusão**;
  - as **limitações**.
- **Seleção:** a revisão já começa com todas as ocorrências da campanha (com as fotos ligadas a elas), toda a anamnese e as avaliações finalizadas. Basta desmarcar o que não deve entrar e escolher as fotos uma a uma.
- **Ressalvas automáticas:** o sistema acrescenta ao laudo, sozinho:
  - itens sem acesso, parciais ou não vistoriados;
  - documentos indisponíveis ou não recebidos;
  - ocorrências sem prioridade validada ou sem diagnóstico aprovado;
  - as limitações dos diagnósticos e das avaliações.

  O quadro **Conferência da minuta** mostra o que vai entrar.
- **Responsável técnico:** só aparecem usuários com registro profissional. Também é preciso informar o tipo de documento (**ART, RRT ou TRT**) e o número.
- **PDF (minuta)** e **DOCX (minuta)** baixam a revisão em elaboração. A minuta sai marcada com "MINUTA" e sem validade técnica.

### Emitir
![Emitido](docs/screenshots/mod08-emitido.png)
- Só o **responsável técnico indicado** emite, com o próprio login. Para os outros usuários o botão fica desabilitado.
- A emissão fica bloqueada se faltar a conclusão, a metodologia, o responsável ou a ART/RRT, ou se houver avaliação em rascunho na seleção.
- Na emissão, o conteúdo completo é **congelado** na revisão e recebe um resumo SHA-256. Daí em diante, o PDF e o DOCX daquela revisão saem sempre desse conteúdo, mesmo que os registros mudem depois.

Páginas do PDF e do DOCX gerados. O DOCX aparece aqui aberto no LibreOffice, e há exemplos em [docs/exemplos](docs/exemplos):

![PDF](docs/screenshots/mod08-pdf-paginas.png)
![DOCX](docs/screenshots/mod08-docx-paginas.png)

### Revisões
![Revisões](docs/screenshots/mod08-revisoes.png)
**Nova revisão** pede o motivo e abre a revisão seguinte, já preenchida com os textos da revisão vigente. A revisão emitida continua valendo até a nova ser emitida, e então passa a **substituída**. Revisões emitidas ou substituídas não mudam, e o PDF e o DOCX delas continuam disponíveis.

### Menu › Modelo de laudo
![Modelo](docs/screenshots/mod08-modelo.png)
O modelo tem **13 seções fixas**, de Identificação a Responsabilidade técnica. O administrador muda o título e o texto de abertura de cada seção em **Criar nova versão**, que também pede o motivo da mudança. As versões anteriores não mudam, e cada revisão do laudo guarda a versão do modelo que usou.

---

## Parte 10 — Plano de manutenção (MOD-09)

Fica na aba **Empreendimento › Manutenção**. **Novo plano** pede o título, o início do calendário e o horizonte em meses, e o plano recebe o código **PMP-000001**.

### Atividades
![Atividades](docs/screenshots/mod09-atividades.png)
**Nova atividade** (código **MNT-000001**) tem estes campos:
- **sistema ou componente**: o sistema precisa estar selecionado no empreendimento;
- **tipo**: preventiva, corretiva, rotineira ou preditiva;
- **periodicidade**: a cada N dias, semanas, meses ou anos, ou uma vez só, com a **referência que a justifica** (obrigatória);
- primeira data;
- **procedimento** e **forma de verificação**;
- **equipe ou empresa responsável**, do cadastro de Responsáveis;
- **manuais e projetos** do empreendimento, **seções de normas** da biblioteca e outras referências;
- **materiais, equipamentos e mão de obra**;
- **custo estimado por execução**.

### Calendário e controle
![Calendário](docs/screenshots/mod09-calendario.png)
- O calendário é **gerado pela periodicidade** dentro do período do plano. Se a primeira data for dia 31, nos meses mais curtos a atividade cai no último dia do mês.
- Cada data aparece com uma destas situações:
  - **Atrasada**: venceu e não foi feita;
  - **Pendente**: vence nos próximos 30 dias;
  - **Prevista**;
  - **Realizada**.
- No topo ficam as contagens e o custo estimado e realizado do período. O filtro **Situação** mostra só uma das situações.
- **Registrar execução** vale para a data prevista escolhida. Os campos são a data da execução (não pode ser futura), quem executou, o custo realizado e observações. Datas que não fazem parte da periodicidade são recusadas.

### Ficha da atividade
![Atividade](docs/screenshots/mod09-atividade.png)
- Mostra procedimento, verificação, referências, recursos e custo.
- **Execuções:** cada uma pode receber **comprovações**, com descrição e arquivo (foto, PDF…). Uma execução pode ser **anulada** com motivo, e continua registrada.
- **Histórico:** cada alteração aparece com o valor anterior e o novo, por exemplo a mudança de "MONTHS" para "WEEKS".

### Versões do plano
![Versões](docs/screenshots/mod09-versoes.png)
- Quando as atividades mudam, aparece o aviso **"alterações não publicadas"**. **Publicar versão** congela a lista de atividades (com resumo SHA-256) e registra:
  - a **origem**: versão inicial, após inspeção (com a campanha), após intervenção (com a intervenção), revisão periódica ou outro motivo;
  - o motivo.
- **Ver atividades desta versão** mostra o plano exatamente como foi publicado:

![Versão 1](docs/screenshots/mod09-versao1.png)

---

## Parte 11 — Plano de reforma (MOD-10)

Fica na aba **Empreendimento › Reformas**.

![Lista](docs/screenshots/mod10-lista.png)
**Nova reforma** pede a necessidade, ou seja, por que reformar, e as **recomendações técnicas (REC-…)** que a motivam. A reforma recebe o código **REF-000001**. A lista mostra a fase, o período do cronograma, o avanço físico e o orçamento estimado e contratado.

### Planejamento e contratação
![Planejamento](docs/screenshots/mod10-planejamento.png)
- **Editar:**
  - **escopo**: os serviços necessários;
  - **limites** da intervenção;
  - **memorial descritivo**;
  - recomendações ligadas.
- **Projetos e documentos:** liga projetos, detalhamentos e a documentação de entrega que já estão na aba **Documentos** do empreendimento.
- **Responsáveis técnicos:** profissional ou empresa, função (projeto, execução, fiscalização), **ART, RRT ou TRT com número** e o arquivo da ART.
- **Propostas:** para cada proponente, proposta técnica, nota (0 a 10), preço, prazo, garantia, validade e arquivo. A tabela **compara** as propostas e marca o **menor preço**, o **menor prazo** e a **maior nota**, além das propostas vencidas. **Escolher** exige justificativa, e só uma proposta fica escolhida:

  ![Propostas](docs/screenshots/mod10-propostas.png)
- **Cronograma:** etapas com início e término previstos e um **peso**. Etapa com prazo vencido e sem 100% aparece como atrasada.
- **Orçamento:** itens com **custo estimado e contratado**, a diferença entre eles e os totais.

### Execução
![Execução](docs/screenshots/mod10-execucao.png)
- **Iniciar execução** exige escopo, pelo menos uma etapa e um responsável com ART/RRT.
- **Apontar avanço** registra a data, o percentual da etapa e o que foi executado. Cada apontamento fica guardado e pode receber **evidências** (fotos e documentos). O **avanço físico** da reforma é a média das etapas ponderada pelo peso.

### Entrega
![Entregue](docs/screenshots/mod10-entregue.png)
- **Registrar entrega** pede a data, quem aceitou, a função e as observações.
- O aceite fica **bloqueado** enquanto houver etapa abaixo de 100% ou não houver documento de entrega ligado (as built, garantias, manuais, termos).
- Depois do aceite, a reforma fica **entregue** e não muda mais. **Cancelar** exige motivo.

---

## Parte 12 — Usuários, perfis, permissões e governança (MOD-14)

Usuários de demonstração (mesma senha do administrador). Os dois últimos só acessam o ATENAS:

| E-mail | Perfil |
|---|---|
| `revisor.demo@example.com` | Revisor |
| `inspetor.demo@example.com` | Inspetor |
| `cliente.demo@example.com` | Cliente |

### Menu › Usuários
![Usuários](docs/screenshots/mod14-usuarios.png)

| Perfil | O que faz |
|---|---|
| **Administrador** | Tudo |
| **Engenheiro** | Elabora, edita e emite laudos |
| **Inspetor** | Campo; consulta o resto |
| **Revisor** | Valida e publica; exige registro CREA/CAU |
| **Cliente** | Só o portal |

Outras opções do cadastro:
- **Somente consulta** deixa o usuário só com leitura.
- **Profissional autorizado** libera a validação técnica: prioridades, diagnósticos, execução de ações e emissão do laudo.
- **Acessa todos os empreendimentos** ou só os **liberados**. Inspetor e cliente começam sem nenhum liberado. A troca dos empreendimentos liberados fica na auditoria.

### Menu › Permissões
![Permissões](docs/screenshots/mod14-permissoes.png)
- A matriz cruza **perfil × módulo** (12 módulos) **× operação** (consultar, incluir e alterar, validar e aprovar, publicar).
- Cada célula pode ser ligada ou desligada. As que diferem do padrão ficam marcadas com \*, e voltar ao padrão apaga o ajuste.
- O **bloqueio vale na API**: uma operação proibida responde 403. Um empreendimento não liberado responde 404, como se não existisse.

**Exemplo: o que o inspetor demo enxerga.**
- No menu, só os módulos que o perfil permite.
- Só o ATENAS na lista de empreendimentos.
- No ATENAS, as abas sem Laudos e Reformas:

![Inspetor](docs/screenshots/mod14-inspetor-empreendimentos.png)

### Menu › Tarefas
![Tarefas](docs/screenshots/mod14-tarefas.png)
**Nova tarefa** tem estes campos:
- empreendimento;
- tipo: inspeção em campo, análise técnica, revisão ou outra;
- campanha;
- responsável;
- prazo e descrição.

A lista de responsáveis mostra **só quem tem acesso ao empreendimento e permissão para aquele tipo de tarefa**, e o banco impede atribuir a quem não tem acesso. O responsável recebe uma **notificação**, conclui a tarefa com uma observação, e quem criou é avisado.

### Notificações e Pendências
![Notificações](docs/screenshots/mod14-inspetor-notificacoes.png)
- **Notificações** (o número aparece no menu) avisam sobre:
  - tarefas atribuídas ou concluídas;
  - prioridade proposta, diagnóstico enviado ou execução de ação aguardando validação (para os profissionais autorizados);
  - pedidos e decisões de publicação.
- **Pendências** junta o que espera por você:
  - tarefas atrasadas ou vencendo em 7 dias;
  - validações aguardando;
  - publicações para aprovar;
  - ações do plano com prazo vencido.

  Para o revisor, inclui a fila de validação técnica:

  ![Pendências](docs/screenshots/mod14-pendencias.png)

### Publicações ao cliente (revisão e aprovação)
![Publicações](docs/screenshots/mod14-publicacoes.png)
- Nas fichas da **ocorrência**, da **ação** e da **revisão emitida do laudo**, o quadro "Portal do cliente" tem o botão **Solicitar publicação**.
- Quem tem permissão de publicar **aprova** ou **recusa**, e a recusa exige motivo. Quem pediu não aprova o próprio pedido, a não ser o administrador, e isso fica registrado.
- Uma publicação pode ser **retirada** com motivo.
- Nada chega ao portal do cliente sem aprovação.

### Menu › Auditoria
![Auditoria](docs/screenshots/mod14-auditoria.png)
- Mostra quem fez, quando, em qual registro, a operação e os **valores anteriores e novos**.
- Filtros: usuário, tipo de registro, período e **só validações e aprovações** (validou, aprovou, devolveu, emitiu, publicou, aceitou).

---

## Parte 13 — Painel técnico (MOD-12)

Fica no **Menu › Painel**, o primeiro item do menu.

![Painel](docs/screenshots/mod12-painel.png)

- **Filtros:** empreendimento (ou todos) e campanha. A campanha aparece depois que o empreendimento é escolhido. Os números mudam ao trocar o filtro.
- **Sem campanha escolhida**, cada empreendimento entra com a **campanha mais recente não cancelada**. A linha abaixo dos filtros mostra qual inspeção foi considerada.
- **Ações e documentos** são sempre do empreendimento inteiro. Quando há campanha escolhida, as ações contam só as das ocorrências daquela campanha.
- Os números vêm só dos empreendimentos que o usuário pode ver. O inspetor de demonstração vê só o ATENAS.

| Indicador | Como é calculado |
|---|---|
| KPI-001 Componentes cadastrados | Componentes ativos dos empreendimentos filtrados |
| KPI-002 Componentes inspecionados | Itens do escopo da inspeção com cobertura completa ou parcial, e o percentual sobre o escopo |
| KPI-003 Itens não vistoriados | Pendentes + sem acesso (os "não se aplica" aparecem à parte) |
| KPI-004 Ocorrências | Ocorrências ativas da inspeção considerada |
| KPI-005 Por sistema | Sistema do componente da ocorrência |
| KPI-006 Por bloco | Edificação (ou área externa) onde fica o componente |
| KPI-007 Por prioridade | Prioridade **validada** (P1, P2, P3 ou sem prioridade validada) |
| KPI-008 Por natureza | Tipo de irregularidade da ocorrência (ou "não classificada") |
| KPI-009 Diagnósticos pendentes | Ocorrências sem diagnóstico aprovado, separadas em: sem diagnóstico, em elaboração e em validação |
| KPI-010 Ações pendentes | Ações não concluídas (com o número de bloqueadas) |
| KPI-011 Ações atrasadas | Ações não concluídas com prazo vencido |
| KPI-012 Ações concluídas | Concluídas e o percentual sobre o total |
| KPI-013 Documentos | Checklist de documentos por situação, mais os obrigatórios que faltam |
| KPI-014 Comparação entre inspeções | Inspeção considerada × anterior do mesmo empreendimento: ocorrências, % inspecionado, persistentes, novas e não reencontradas |
| KPI-015 Condição por sistema | Condição observada (bom, regular, ruim, crítico) dos componentes inspecionados, por sistema |

Filtrado por empreendimento e campanha:

![Painel por campanha](docs/screenshots/mod12-painel-campanha.png)

## Parte 14 — Portal do cliente (MOD-13)

O usuário com perfil **Cliente** entra direto em `/portal`. Se ele tem acesso a um só empreendimento, o portal abre nele; se tem mais, aparece a lista. O cliente vê **somente o que a equipe publicou** (aprovação em **Publicações**, MOD-14): ocorrências, fotos, ações e laudos em rascunho ou sem publicação não aparecem, nem pela API.

![Resumo do portal](docs/screenshots/mod13-resumo.png)

Abas do empreendimento:
- **Resumo:** situações de risco imediato, totais por prioridade, ações concluídas e atrasadas, próximos prazos, ocorrências por sistema e histórico das inspeções.
- **Ocorrências:** lista filtrável por inspeção e prioridade. Cada ocorrência mostra local, sistema, natureza, causa provável, riscos, diagnóstico aprovado, recomendações, ações publicadas e as **fotos liberadas** (a foto precisa estar publicada e a ocorrência também).
- **Plano de ação:** ações publicadas com prazo, situação e dias de atraso.
- **Laudos:** revisões emitidas e publicadas, com download em PDF ou DOCX.
- **Solicitações:** o cliente registra um problema novo (título, descrição, local e uma foto ou PDF) e acompanha a resposta da triagem.
- **Mensagens:** conversa geral com a equipe técnica.
- **Relatório gerencial (PDF ou DOCX)** e **Planilha (Excel):** gerados na hora, só com dados publicados.

![Ocorrência no portal](docs/screenshots/mod13-ocorrencia.png)

![Plano de ação no portal](docs/screenshots/mod13-acoes.png)

![Laudos no portal](docs/screenshots/mod13-laudos.png)

**Avisos:** o cliente recebe aviso quando algo é publicado, quando a solicitação é analisada e quando a equipe responde uma mensagem. O número de avisos não lidos aparece no topo.

![Avisos do cliente](docs/screenshots/mod13-avisos.png)

### Para a equipe

No empreendimento, a aba **Portal do cliente** (`/empreendimentos/[id]/solicitacoes`) lista as solicitações. Na **triagem**, a equipe escolhe uma decisão e escreve a resposta, que é obrigatória:
- **Aceita para vistoria:** o problema será verificado em campo.
- **Ligada a uma ocorrência:** já existe uma ocorrência registrada; o cliente só vê essa ligação quando a ocorrência estiver publicada.
- **Encerrada:** não procede ou já foi resolvida.

Nenhuma solicitação vira ocorrência validada sozinha. Uma solicitação já triada não muda mais. A página também tem a conversa de cada solicitação, as mensagens gerais e o botão **Ver o portal como o cliente**. Na página da ocorrência há o painel **Comentários do portal do cliente** e o controle de publicação de cada foto.

![Triagem](docs/screenshots/mod13-triagem.png)

Celular (390 px):

<img src="docs/screenshots/mod13-mobile.png" width="300" alt="Portal no celular">

## Parte 15 — Exportação, importação, versões e integração (MOD-15)

No empreendimento, a aba **Exportar e importar** (`/empreendimentos/[id]/exportacoes`) reúne tudo. Cada arquivo traz **só o que o perfil do usuário pode consultar** naquele empreendimento.

![Exportar e importar](docs/screenshots/mod15-exportacoes.png)

**Exportar dados** (filtro opcional por campanha):
- **Planilha (Excel):** abas Sobre, Ocorrências, Ações, Componentes e Indicadores (os 15 do painel). Cada aba só entra se o perfil puder consultar o módulo.
- **Fotos por ocorrência (ZIP):** uma pasta por ocorrência (`OCR-000001 - Título/01 - legenda.jpg`) e um `indice.csv` com o SHA-256 de cada foto.
- **Dados estruturados (JSON):** estrutura física, componentes, campanhas, ocorrências, ações, documentos e laudos, com identificadores e códigos.

### Relatórios emitidos (PDF e Word)

- **Técnico:** ocorrências com local, natureza, causa, riscos, prioridade, diagnóstico, recomendações, ações e até 4 fotos cada, mais o plano de ação.
- **Gerencial:** indicadores, ocorrências por sistema, comparação com a inspeção anterior, ações atrasadas e próximos prazos.
- Cada emissão gera **PDF e DOCX do mesmo conteúdo** como uma **versão numerada e preservada** (v1, v2…), com motivo opcional e SHA-256.
- Versões emitidas não podem ser alteradas nem apagadas. No download, o hash é conferido.

![Relatórios emitidos](docs/screenshots/mod15-relatorios.png)

### Importar planilha

- Pode-se importar **componentes** (cadastro) ou **intervenções** (histórico), em CSV (`;` ou `,`) ou XLSX. Há modelos para baixar.
- **Conferir:** aponta, linha a linha, erros de coluna, formato e referência, sem gravar nada. Exemplos: tipo inexistente, local inexistente ou repetido entre blocos (use `B01/T`), data inválida, plaqueta repetida.
- **Importar:** grava só as linhas válidas, uma a uma, com as mesmas regras da tela. Uma linha recusada ao gravar não deixa nada gravado.

![Conferência](docs/screenshots/mod15-importacao-conferencia.png)

![Resultado da importação](docs/screenshots/mod15-importacao-resultado.png)

### Histórico de versões

Na mesma página: todas as versões de cada documento (arquivo, data, autor, motivo e SHA-256) e as revisões de cada laudo, com download.

### Integração (API)

**Menu › Integração (API).** Cada usuário cria chaves para outros sistemas.
- A chave age como o usuário: mesmos empreendimentos e módulos.
- Ela **só consulta** (GET); inclusões e alterações recebem 403.
- A chave aparece uma vez só, pode ter validade e pode ser revogada.
- A página mostra exemplos de uso.

![Integração](docs/screenshots/mod15-integracao.png)

Celular (390 px):

<img src="docs/screenshots/mod15-mobile.png" width="300" alt="Relatórios emitidos no celular">

## Parte 16 — Gráficos por módulo

Cada tela tem um bloco **▾ Gráficos** no topo, que pode ser recolhido. O sistema lembra a escolha neste navegador. Os gráficos usam só os dados que o usuário pode ver: empreendimentos liberados e módulos do perfil.

| Tela | Gráficos |
|---|---|
| Painel | Indicadores e roscas: ocorrências por prioridade, situação das ações, cobertura da inspeção |
| Empreendimentos | Barras horizontais: ocorrências (inspeção mais recente), ações atrasadas e componentes por empreendimento. Só aparece com mais de um empreendimento |
| Estrutura física | Árvore (já existente) e barras de componentes por bloco e pavimento |
| Componentes | Barras por sistema e por idade de instalação |
| Ocorrências | Rosca por prioridade, barras empilhadas sistema × prioridade, avaliação de risco (barras empilhadas por dimensão) e **diagnóstico predial** (mapa de calor sistema × bloco/área), com escolha da inspeção |
| Campanhas | Linhas: ocorrências, persistentes e prioridade 1 por inspeção; avanço da vistoria da campanha mais recente |
| Plano de manutenção | Rosca da situação no período e Gantt do calendário (um ponto por data prevista, na cor da situação) |
| Documentos | Roscas do checklist por situação e da validade dos documentos |
| Plano de ação | Gantt das ações (do registro ou início até o prazo ou a conclusão), seguindo os filtros da lista |

![Painel](docs/screenshots/graficos-painel.png)

![Ocorrências](docs/screenshots/graficos-ocorrencias.png)

![Campanhas](docs/screenshots/graficos-campanhas.png)

![Plano de manutenção](docs/screenshots/graficos-manutencao.png)

![Plano de ação](docs/screenshots/graficos-acoes.png)

![Documentos](docs/screenshots/graficos-documentos.png)

![Empreendimentos](docs/screenshots/graficos-empreendimentos.png)

<img src="docs/screenshots/graficos-mobile.png" width="300" alt="Gráficos no celular">

