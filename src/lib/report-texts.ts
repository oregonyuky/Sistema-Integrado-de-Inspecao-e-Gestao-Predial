/**
 * Textos fixos do laudo de inspeção predial, organizados conforme o modelo de laudo adotado pela organização
 * (estrutura da ABNT NBR 16747:2020). Os textos de abertura de cada seção podem ser trocados no "Modelo de laudo";
 * as tabelas de critérios abaixo entram sempre.
 */

export const COVER_KICKER = "ENGENHARIA DIAGNÓSTICA | INSPEÇÃO PREDIAL";
export const COVER_SUBTITLE = "AVALIAÇÃO GLOBAL DAS CONDIÇÕES TÉCNICAS, DE USO, OPERAÇÃO E MANUTENÇÃO";
export const MAIN_REFERENCE_LINE = "Referência metodológica principal: ABNT NBR 16747:2020 — Inspeção predial — Diretrizes, conceitos, terminologia e procedimento.";

export const OBJECTIVE_TEXT = (projectName: string) => [
  `O presente Laudo Técnico de Inspeção Predial tem por objetivo registrar a avaliação global das condições técnicas, de uso, operação, manutenção e funcionalidade dos sistemas e subsistemas construtivos de ${projectName}, na data das vistorias.`,
  "A avaliação foi estruturada com base na metodologia da ABNT NBR 16747:2020, considerando predominantemente exames sensoriais e os requisitos dos usuários relacionados à segurança, habitabilidade e sustentabilidade. Busca-se identificar anomalias, falhas de uso, operação ou manutenção, manifestações patológicas e não conformidades documentais aparentes, recomendando ações para restaurar ou preservar o desempenho.",
];
export const PURPOSE_LIMITATION =
  "A inspeção predial possui caráter global e predominantemente sensorial. Não equivale a perícia de engenharia, auditoria integral de conformidade normativa, avaliação de desempenho nos termos da ABNT NBR 15575, inspeção especializada ou investigação de vícios ocultos. Não se destina, por si só, à apuração de responsabilidades por irregularidades construtivas.";
export const SPECIFIC_OBJECTIVES = [
  "Verificar visualmente as condições aparentes de conservação e funcionamento dos sistemas acessíveis.",
  "Identificar e registrar sinais de anomalias, falhas de manutenção, uso e operação e manifestações patológicas.",
  "Analisar a documentação disponibilizada pelo responsável legal, registrando ausências e inconsistências relevantes.",
  "Avaliar, de forma fundamentada, a manutenção e as condições de uso observadas.",
  "Classificar as irregularidades e organizar as recomendações nos patamares de prioridade 1, 2 e 3 da ABNT NBR 16747:2020.",
  "Indicar a necessidade de avaliações especializadas, ensaios ou investigações complementares quando o exame sensorial não for suficiente.",
];

export const BUILDING_NOTE =
  "A caracterização é feita a partir do cadastro do empreendimento e deve ser conferida com projetos aprovados, cadastro as built, documentação de entrega, levantamento cadastral e informações fornecidas pelo responsável legal.";

export const REFERENCES_INTRO =
  "A referência metodológica principal é a ABNT NBR 16747:2020. A seleção de referências complementares foi feita pelo profissional responsável, considerando a tipologia, idade, características construtivas, legislação aplicável e época de projeto e execução.";
/** Usadas quando a biblioteca de normas da organização ainda não tem as normas ligadas aos sistemas do empreendimento. */
export const DEFAULT_REFERENCES: [string, string][] = [
  ["ABNT NBR 16747:2020", "Diretrizes, conceitos, terminologia e procedimento da inspeção predial."],
  ["ABNT NBR 5674", "Gestão da manutenção de edificações; análise do plano e evidências de execução."],
  ["ABNT NBR 14037", "Manuais de uso, operação e manutenção das edificações."],
  ["ABNT NBR 16280", "Gestão de reformas em edificações."],
  ["ABNT NBR 15575 (partes aplicáveis)", "Referência contextual de desempenho, respeitados escopo, época e limitações da inspeção."],
];
export const APPLICATION_CRITERION =
  "A simples menção a uma norma neste laudo não significa que foi realizada auditoria integral de conformidade com todos os seus requisitos. A inspeção predial é uma avaliação global, predominantemente sensorial. Quando necessário, a verificação detalhada deve ser objeto de serviço especializado.";
export const USER_REQUIREMENTS: [string, string][] = [
  ["Segurança", "Segurança estrutural; segurança contra incêndio; segurança no uso e na operação."],
  ["Habitabilidade", "Estanqueidade; saúde, higiene e qualidade do ar; funcionalidade e acessibilidade."],
  ["Sustentabilidade", "Durabilidade e manutenibilidade."],
];
export const TERMINOLOGY: [string, string][] = [
  ["Anomalia endógena/construtiva", "Perda de desempenho relacionada às etapas de projeto e/ou execução."],
  ["Anomalia exógena", "Perda de desempenho relacionada a fatores externos à edificação, provocados por terceiros."],
  ["Anomalia funcional", "Perda de desempenho relacionada ao envelhecimento natural e consequente término da vida útil."],
  ["Falha", "Perda de desempenho decorrente de uso, operação ou manutenção inadequados."],
  ["Manifestação patológica", "Sinal ou sintoma decorrente de mecanismo de degradação que contribui para reduzir o desempenho."],
];
export const ORIGIN_NOTE =
  "Quando os elementos disponíveis não permitirem determinar com segurança a origem da irregularidade, a classificação permanece como \"origem não determinada nesta inspeção\", com recomendação de investigação complementar. Não se atribui causa construtiva ou responsabilidade sem fundamentação suficiente.";

export const METHOD_STAGES: [string, string, string][] = [
  ["1. Levantamento documental", "Solicitação de documentos administrativos, técnicos e de operação/manutenção.", "Relação de documentos solicitados e recebidos."],
  ["2. Análise documental", "Conferência de existência, validade aparente, coerência e arquivamento dos documentos entregues.", "Matriz documental e apontamento de lacunas."],
  ["3. Anamnese", "Entrevista com síndico, zelador e/ou responsável pela manutenção.", "Ficha de entrevista e histórico informado."],
  ["4. Vistoria sistêmica", "Percurso por setores e sistemas acessíveis, com observação sensorial.", "Fichas de campo, fotos, croquis e localização."],
  ["5. Classificação", "Enquadramento das irregularidades como anomalias ou falhas, quando possível.", "Registro técnico individualizado."],
  ["6. Recomendações", "Definição de medidas corretivas, preventivas ou de investigação.", "Recomendação clara e verificável."],
  ["7. Priorização", "Organização nos patamares de prioridade 1, 2 ou 3.", "Quadro de prioridades."],
  ["8. Avaliação da manutenção e uso", "Análise do plano, registros de execução, acesso e condições de uso.", "Avaliação fundamentada."],
  ["9. Laudo", "Consolidação das constatações, conclusões e anexos.", "Laudo técnico final."],
];
export const INSPECTION_CHARACTER =
  "A vistoria é predominantemente sensorial, realizada a partir de observação visual, percepção de odores e ruídos anormais, verificação funcional simples quando segura e permitida, e análise de informações disponibilizadas. Não foram realizados ensaios destrutivos, abertura de elementos, remoção de revestimentos, testes de carga, medições instrumentais especializadas ou intervenções em instalações energizadas, salvo quando indicado nas constatações.";
export const CLIMATE_NOTE =
  "As condições climáticas, acessos e restrições podem limitar a observação de infiltrações, drenagem, coberturas e outros sistemas.";

export const DOCS_INTRO =
  "A documentação foi solicitada e confrontada com o material efetivamente fornecido, conforme a orientação da ABNT NBR 16747:2020 e a relação informativa de documentos do seu Anexo A, adaptada à edificação, às instalações existentes e às exigências legais estaduais e municipais.";
export const DOCS_ABSENCE_NOTE =
  "A ausência documental não comprova, isoladamente, que o serviço ou sistema esteja irregular; contudo, reduz a rastreabilidade da gestão e impede a confirmação documental de condições específicas. Recomenda-se ao responsável legal organizar acervo técnico centralizado, com controle de revisão, validade, responsável, data de emissão e vínculo com o sistema correspondente.";

export const ANAMNESIS_INTRO =
  "A anamnese foi realizada por entrevista com os responsáveis pelo uso e pela manutenção, visando obter informações sobre idade, histórico de manutenção, intervenções, reformas, ocorrências e alterações de uso.";
export const ANAMNESIS_NOTE =
  "As informações fornecidas por representantes da edificação constituem dados de histórico e não substituem evidências técnicas. Quando não corroboradas por documentos, são identificadas como relatos. Divergências entre relato, documentação e constatação de campo são registradas.";

export const ACCESS_RESTRICTION =
  "Todo sistema ou trecho não acessado está identificado neste laudo. A ausência de registro de anomalia em área não vistoriada não pode ser interpretada como evidência de conformidade ou bom estado.";
export const INSTRUMENTS_NOTE =
  "Instrumentos registrados nas medições da vistoria, com identificação e validade de calibração quando aplicável.";

export const FINDINGS_INTRO =
  "Cada ocorrência está individualizada, localizada, fotografada e acompanhada de recomendação compatível com a evidência observada. As fotografias estão no Anexo A.";

export const CLASSIFICATION_INTRO =
  "A classificação das irregularidades considera os conceitos da ABNT NBR 16747:2020. As anomalias podem ser endógenas/construtivas, exógenas ou funcionais. As falhas decorrem de uso, operação ou manutenção. A origem não é presumida quando os elementos disponíveis forem insuficientes.";
export const PRIORITY_LEVELS: [string, string, string][] = [
  ["Prioridade 1", "Perda de desempenho que compromete saúde e/ou segurança dos usuários, funcionalidade dos sistemas, pode gerar paralisações, comprometer durabilidade ou gerar aumento expressivo de custos, ou risco ao meio ambiente.", "Ação imediata ou em caráter de urgência, com medidas de isolamento, restrição de uso e contratação especializada quando aplicável."],
  ["Prioridade 2", "Perda parcial de desempenho com impacto na funcionalidade da edificação, sem prejuízo à operação direta de sistemas e sem comprometer a saúde e segurança dos usuários.", "Programar correção em prazo definido pelo responsável, considerando criticidade, evolução e dependências técnicas."],
  ["Prioridade 3", "Perda de desempenho com pequenos prejuízos estéticos ou ações programáveis, sem impacto relevante na funcionalidade e sem comprometimento da saúde e segurança.", "Planejar e executar em rotina de conservação e manutenção."],
];
export const PRIORITY_IMPORTANT =
  "A prioridade não é uma pontuação matemática. Decorre da avaliação técnica da perda de desempenho real ou potencial e de seus efeitos sobre os usuários, a funcionalidade, a durabilidade e o meio ambiente.";
export const P1_GUIDELINES = [
  "Adotar medidas preventivas imediatas para impedir exposição de usuários quando houver risco identificado, como isolamento, sinalização e restrição de acesso.",
  "Não executar reparos improvisados em sistemas estruturais, elétricos, de incêndio, reservação ou equipamentos sem diagnóstico e profissional competente.",
  "Registrar a medida provisória adotada, responsável, data, evidência e condição para liberação do local.",
  "Solicitar avaliação especializada quando a natureza ou extensão do problema não puder ser definida por exame sensorial.",
];

export const MAINTENANCE_EVAL_INTRO =
  "A avaliação considera a coerência do plano de manutenção com as recomendações de projeto, manuais de fabricantes e características de uso e exposição; a efetiva execução das atividades; a existência de evidências; as condições de acesso e segurança; e a adequação das periodicidades. A ABNT NBR 16747:2020 remete à ABNT NBR 5674 para a avaliação da manutenção.";
export const EVALUATION_RESSALVA =
  "A avaliação não equivale a certificação de conformidade integral da edificação. A condição de cada sistema deve ser interpretada dentro dos limites de acesso, documentação, método e data da vistoria.";

export const RECOMMENDATIONS_INTRO =
  "O quadro a seguir consolida as providências recomendadas. Os prazos são sugestões gerenciais definidas pelo profissional responsável, considerando risco, evolução, legislação, necessidade de projeto e condições operacionais; não são prazos normativos universais.";
export const MANAGEMENT_GUIDELINES = [
  "Transformar cada recomendação em ordem de serviço ou ação rastreável, com responsável, prazo, custo estimado e evidência de conclusão.",
  "Antes de contratar reparos, exigir diagnóstico e especificação técnica quando houver incerteza sobre causa, extensão ou solução.",
  "Após a execução, solicitar relatório, notas, certificados, registros fotográficos e atualização do cadastro técnico.",
  "Reavaliar ocorrências que apresentem evolução, recorrência ou mudança de condição; a prioridade pode ser revista mediante nova evidência.",
  "Manter histórico por bloco, setor, sistema e componente, evitando registros genéricos como \"manutenção realizada\".",
];
export const CLOSURE_MODEL: [string, string][] = [
  ["Código da ocorrência", "[Código]"],
  ["Serviço executado", "[Descrição objetiva do serviço]"],
  ["Empresa / responsável", "[Nome, CNPJ e responsável técnico, quando aplicável]"],
  ["Data de execução", "[dd/mm/aaaa]"],
  ["Documento comprobatório", "[OS, relatório, nota, ART/RRT, certificado, ensaio etc.]"],
  ["Evidência fotográfica", "[Antes / durante / depois]"],
  ["Verificação pós-serviço", "[Resultado e eventual necessidade de monitoramento]"],
  ["Status", "[Aberta / em execução / concluída / monitoramento]"],
];

export const OVERALL_OPINION_NOTE =
  "Esta expressão é uma síntese gerencial do responsável técnico e não é uma classificação padronizada de condição global prevista pela ABNT NBR 16747:2020.";
export const STANDARD_LIMITATIONS = [
  "As conclusões se referem exclusivamente à data e às condições da vistoria; não devem ser extrapoladas para períodos posteriores.",
  "A inspeção é predominantemente sensorial e não identifica necessariamente vícios ocultos, falhas internas ou condições que dependam de ensaios específicos.",
  "Os sistemas e locais não acessados não foram avaliados e não podem ser considerados conformes por ausência de apontamento.",
  "A inspeção não substitui as atividades de manutenção periódica nem inspeções especializadas previstas para sistemas específicos.",
  "A classificação de origem e prioridade depende de evidências técnicas e pode ser revista após investigação complementar.",
];

export const CLOSING_TEXT = (clientName: string) =>
  `Este Laudo foi desenvolvido por solicitação de ${clientName} e contempla o parecer técnico do(s) subscritor(es), elaborado com base nos critérios da ABNT NBR 16747.`;
export const VALIDITY_ALERT =
  "A assinatura, identificação profissional e ART/RRT devem corresponder ao profissional efetivamente responsável e habilitado, com atribuições compatíveis.";
export const ANNEX_LIST: [string, string][] = [
  ["Anexo A", "Registro fotográfico numerado, com data, local e legenda técnica."],
  ["Anexo B", "Fichas de vistoria das ocorrências, por bloco, sistema e setor."],
  ["Anexo C", "Relação de documentos solicitados, recebidos, pendentes e não aplicáveis."],
  ["Anexo D", "Ficha de anamnese, com identificação dos participantes."],
  ["Anexo E", "Matriz de controle das recomendações (plano de ação)."],
];

/** Anexo D — temas da ficha de anamnese. */
export const ANAMNESIS_THEMES = [
  "Ano de construção e início de ocupação",
  "Histórico de reformas e intervenções",
  "Ocorrências recorrentes",
  "Histórico de manutenção",
  "Alterações de uso",
  "Acidentes ou incidentes",
  "Reclamações dos usuários",
  "Restrições de acesso",
] as const;

export const MAIN_REFERENCE =
  "ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. ABNT NBR 16747:2020 — Inspeção predial — Diretrizes, conceitos, terminologia e procedimento. Rio de Janeiro: ABNT, 2020.";
export const MAIN_REFERENCE_NOTE =
  "Para a execução do serviço, o profissional deve consultar a edição oficial vigente e verificar eventuais atualizações, emendas, legislação estadual e municipal, além das normas específicas dos sistemas existentes.";
