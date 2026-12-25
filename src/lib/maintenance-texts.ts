/**
 * Textos fixos do Programa de Manutenção Predial exportado do plano (estrutura da ABNT NBR 5674:2024).
 * Os dados (sistemas, atividades, periodicidades, responsáveis, cronograma, custos, execuções e indicadores)
 * vêm do plano de manutenção do empreendimento.
 */

export const PROGRAM_KICKER = "GESTÃO DA MANUTENÇÃO PREDIAL";
export const PROGRAM_SUBTITLE = "PREVENTIVA • ROTINEIRA • CORRETIVA";

export const PRESENTATION = (projectName: string) => [
  `O presente Programa de Manutenção Predial estabelece diretrizes técnicas, operacionais e administrativas para a gestão da manutenção das áreas comuns e dos sistemas construtivos de ${projectName}.`,
  "A manutenção é tratada como processo contínuo de gestão, abrangendo ações preventivas, rotineiras e corretivas, com planejamento, execução, verificação, registro e avaliação dos resultados.",
];
export const GENERAL_OBJECTIVE =
  "Estabelecer um sistema organizado de planejamento, execução, controle e registro das atividades de manutenção, visando preservar as características originais da edificação e prevenir perdas de desempenho decorrentes da degradação dos sistemas, elementos e componentes.";
export const SPECIFIC_OBJECTIVES = [
  "Definir atividades essenciais, periodicidades e responsáveis pela execução.",
  "Estabelecer documentos de referência, formas de comprovação e métodos de verificação.",
  "Padronizar o registro de inspeções, solicitações, ordens de serviço e intervenções.",
  "Subsidiar o planejamento físico-financeiro anual e a previsão de contingências.",
  "Reduzir falhas recorrentes e intervenções corretivas não planejadas.",
  "Preservar as condições de segurança, habitabilidade, funcionalidade e desempenho.",
];
export const REFERENCES_INTRO =
  "A referência central deste programa é a ABNT NBR 5674:2024 — Manutenção de edificações — Requisitos para o sistema de gestão de manutenção. Também são consideradas, conforme aplicabilidade e edição vigente:";
export const DEFAULT_REFERENCES = [
  "ABNT NBR 14037 — Diretrizes para elaboração de manuais de uso, operação e manutenção das edificações.",
  "ABNT NBR 15575 — Edificações habitacionais — Desempenho, partes aplicáveis.",
  "ABNT NBR 17170 — Edificações — Garantias — Prazos recomendados e diretrizes.",
  "Projetos executivos, memoriais descritivos, especificações e manuais dos fabricantes.",
  "Legislação municipal, estadual e federal e regulamentações do Corpo de Bombeiros aplicáveis.",
  "Normas regulamentadoras de segurança do trabalho pertinentes às atividades contratadas.",
];
export const REFERENCES_NOTE =
  "As edições e versões das referências devem ser verificadas na implantação. A relação acima não substitui a identificação das referências específicas de cada sistema, indicadas nas atividades do programa.";
export const INVENTORY_NOTE =
  "Sistemas condicionais, como elevadores, gerador, gás central e pressurização de escadas, devem ser confirmados no levantamento cadastral. Sistemas inexistentes não devem permanecer como obrigações de manutenção.";

export const MODALITIES: [string, string, string][] = [
  ["Rotineira", "Fluxo constante de serviços padronizados e cíclicos.", "Limpeza de áreas comuns, grelhas e ralos; conservação de jardins; verificações visuais."],
  ["Preventiva", "Serviços programados antecipadamente para prevenir falhas e preservar o desempenho.", "Inspeção de quadros, manutenção de bombas, limpeza de reservatórios e verificação de fachadas."],
  ["Preditiva", "Acompanhamento de parâmetros e condições para antecipar a necessidade de intervenção.", "Medições, ensaios e monitoramentos periódicos de equipamentos e sistemas."],
  ["Corretiva", "Intervenção destinada a corrigir falha ou condição que comprometa uso, segurança ou desempenho.", "Correção de vazamentos, substituição de componentes danificados e recuperação de impermeabilização."],
];
export const RESPONSIBLE_NOTE =
  "A atribuição de uma atividade não autoriza a equipe local a executar serviços que exijam habilitação, qualificação, autorização ou responsabilidade técnica específica.";
export const PERIODICITY_CRITERIA = [
  "As frequências do programa são referências iniciais e devem ser confrontadas com projetos, memoriais, manuais de uso, operação e manutenção, instruções dos fabricantes, legislação aplicável, histórico de falhas e condições constatadas em inspeção.",
  "Quando houver divergência, deve ser realizada análise técnica e registrada a frequência adotada e sua justificativa (coluna \"Base da periodicidade\"). As frequências podem ser intensificadas em ambientes agressivos, uso intenso, exposição climática elevada ou ocorrência de falhas recorrentes.",
];
export const PREVENTIVE_INTRO =
  "As tabelas a seguir constituem a matriz operacional do programa, por sistema. A comprovação ocorre por checklist, relatório, ordem de serviço, registro fotográfico, certificado ou outro documento pertinente, conforme a verificação indicada em cada atividade.";

export const ANNUAL_GUIDELINES = [
  "Consolidar atividades preventivas, rotineiras e corretivas previstas.",
  "Considerar disponibilidade de recursos humanos, financeiros e materiais.",
  "Definir sequência racional, duração, acessos e interferências com o uso normal.",
  "Prever sinalização, proteção dos usuários e manutenção dos sistemas de segurança.",
  "Estabelecer cronograma físico-financeiro e reserva para demandas corretivas.",
];
export const SCHEDULE_NOTE =
  "As atividades diárias e semanais ocorrem continuamente, ainda que estejam marcadas apenas como presentes no mês. O cronograma deve ser ajustado à sazonalidade, ao uso e às condições observadas.";
export const BUDGET_NOTE =
  "A previsão orçamentária deve incluir reserva para serviços corretivos, margem para incertezas de quantitativos e custos e análise de custo-benefício. As deliberações relevantes devem ser formalizadas em ata.";

export const PRIORITIES: [string, string, string][] = [
  ["P1 — Crítica", "Risco iminente à segurança, integridade física ou possibilidade de dano grave.", "Ação imediata, isolamento da área e avaliação técnica."],
  ["P2 — Alta", "Falha relevante, com risco de agravamento ou comprometimento significativo do sistema.", "Programação prioritária e intervenção em curto prazo."],
  ["P3 — Média", "Degradação que pode evoluir e comprometer o desempenho, sem risco imediato identificado.", "Programar no ciclo de manutenção."],
  ["P4 — Baixa", "Ocorrência predominantemente conservativa ou estética, sem comprometimento funcional relevante identificado.", "Programar conforme disponibilidade operacional."],
];
export const PRIORITIES_NOTE =
  "Esta classificação é gerencial e não substitui as prioridades de anomalias do laudo de inspeção predial (NBR 16747). Quando houver laudo, suas recomendações e classificações técnicas são preservadas no plano de ação.";

export const CORRECTIVE_FLOW = [
  "Receber e registrar a solicitação ou ocorrência.",
  "Identificar sistema, componente e localização.",
  "Realizar avaliação preliminar da gravidade e urgência.",
  "Classificar prioridade e adotar medidas emergenciais, quando necessárias.",
  "Definir responsável e necessidade de avaliação técnica.",
  "Solicitar e avaliar orçamento, quando aplicável.",
  "Obter aprovação conforme alçadas do condomínio.",
  "Executar o serviço com controles de segurança e qualidade.",
  "Verificar o resultado e registrar evidências.",
  "Encerrar a ordem de serviço e atualizar o histórico.",
];
export const CORRECTIVE_RECORD = [
  "Número e data da ocorrência; solicitante; local e sistema afetado.",
  "Descrição da anomalia e registro fotográfico.",
  "Prioridade, medidas emergenciais e responsável pelo atendimento.",
  "Empresa contratada, escopo executado, datas e custos.",
  "Documentos técnicos, certificados, garantias e ART/RRT, quando aplicáveis.",
  "Validação do serviço e data da próxima verificação, se necessária.",
];

export const INSPECTIONS_INTRO =
  "As inspeções seguem roteiros organizados por sistema, subsistema, elemento, equipamento e componente, considerando manifestações esperadas de degradação, riscos à saúde e segurança, solicitações dos usuários e histórico de manutenção.";
export const INSPECTION_REPORT = [
  "Identificação do empreendimento, data e responsável.",
  "Sistema, subsistema, elemento e localização inspecionados.",
  "Método de verificação e limitações de acesso ou avaliação.",
  "Condição encontrada, anomalias e registro fotográfico.",
  "Estimativa de perda de desempenho, quando tecnicamente possível.",
  "Recomendações, prioridade, prazo e prognóstico de evolução.",
  "Responsável pelo encaminhamento e comprovação do tratamento.",
];
export const PROOF = [
  "Checklists preenchidos e identificados.",
  "Relatórios de manutenção e inspeção.",
  "Fotografias antes, durante e depois, quando pertinentes.",
  "Ordens de serviço, notas fiscais e contratos.",
  "Laudos, ensaios, certificados e garantias.",
  "ART/RRT ou documento de responsabilidade técnica, quando aplicável.",
];

export const HIRING = [
  "Capacidade técnica, experiência e qualificação da equipe.",
  "Disponibilidade de equipamentos e recursos adequados.",
  "Escopo, prazo, critérios de aceitação e condições comerciais definidos.",
  "Atendimento às normas técnicas, legislação e segurança do trabalho.",
  "Indicação do responsável técnico quando aplicável.",
  "Garantias, exclusões e seguros, quando pertinentes.",
];
export const EXECUTION_CONTROLS = [
  "Planejar isolamento, sinalização e proteção de usuários e bens.",
  "Preservar saídas de emergência e sistemas de segurança; prever alternativas quando necessário.",
  "Controlar qualidade, custo, prazo e conformidade contratual.",
  "Registrar alterações nas características técnicas e atualizar projetos/manuais, quando aplicável.",
  "Realizar verificação de conclusão e formalizar aceite.",
];

export const DOC_STRUCTURE: [string, string, string][] = [
  ["DOC-001", "Manual de Uso, Operação e Manutenção", "Orientação técnica do empreendimento"],
  ["DOC-002", "Programa de Manutenção", "Planejamento das atividades"],
  ["DOC-003", "Cronograma anual", "Controle de datas previstas e realizadas"],
  ["DOC-004", "Previsão orçamentária", "Controle financeiro"],
  ["DOC-005", "Projetos executivos", "Referência para intervenções"],
  ["DOC-006", "Memoriais e especificações", "Características e requisitos dos sistemas"],
  ["DOC-007", "Manuais dos fabricantes", "Orientações de operação e manutenção"],
  ["DOC-008", "Relatórios de inspeção", "Condições dos sistemas"],
  ["DOC-009", "Checklists", "Comprovação das verificações"],
  ["DOC-010", "Ordens de serviço", "Solicitações e execuções"],
  ["DOC-011", "Contratos", "Controle de contratações"],
  ["DOC-012", "Notas fiscais e comprovantes", "Evidência financeira"],
  ["DOC-013", "ART/RRT", "Responsabilidade técnica, quando aplicável"],
  ["DOC-014", "Laudos e ensaios", "Evidências técnicas"],
  ["DOC-015", "Certificados e garantias", "Controle de validade e conformidade"],
  ["DOC-016", "Atas de assembleia", "Deliberações"],
  ["DOC-017", "Livro de manutenção", "Histórico consolidado"],
];
export const ARCHIVE_NOTE =
  "Os registros devem ser legíveis, íntegros, recuperáveis e mantidos sob guarda do responsável legal. Na troca de síndico ou responsável legal, a documentação deve ser formalmente transferida ao sucessor. No sistema, as evidências ficam ligadas a cada execução, atividade e documento do empreendimento.";

export const INDICATORS_NOTE =
  "Os indicadores devem ser consolidados mensalmente, interpretados considerando o porte do empreendimento e apresentados ao responsável legal em rotina de acompanhamento.";

export const ROLES: [string, string][] = [
  ["Síndico", "Promover a implantação; prover recursos; aprovar contratações conforme sua competência; acompanhar resultados; assegurar guarda e transferência documental."],
  ["Administradora, quando contratada", "Apoiar controles administrativos, contratos, vencimentos, registros, orçamento e formalização de deliberações."],
  ["Gestor da manutenção / responsável técnico", "Assessorar decisões; manter documentos; planejar atividades; coordenar verificações; analisar ocorrências; acompanhar serviços; controlar indicadores."],
  ["Equipe de manutenção local", "Executar atividades compatíveis com sua capacitação; realizar verificações rotineiras; comunicar anomalias; preencher registros; apoiar contratadas."],
  ["Empresas contratadas", "Executar o escopo; disponibilizar profissionais qualificados; cumprir requisitos técnicos e de segurança; entregar registros, certificados e garantias."],
];

export const REVIEW_TRIGGERS = [
  "Alterações nos sistemas, equipamentos ou regime de utilização.",
  "Resultados de inspeções, laudos e histórico de falhas.",
  "Recomendações de fabricantes e alterações normativas ou legais.",
  "Intervenções de recuperação, modernização ou substituição.",
  "Resultados dos indicadores e desempenho físico-financeiro.",
  "Necessidade de ajustar periodicidades, recursos e responsabilidades.",
];
export const REVIEW_NOTE = "Toda revisão indica número, data, descrição da alteração e responsável (ver Histórico de revisões).";

export const FINAL_PROVISIONS = [
  "Este Programa constitui instrumento de organização e controle da gestão predial. Sua efetividade depende da execução das atividades, do registro das evidências, da disponibilidade de recursos e do acompanhamento técnico das condições dos sistemas.",
  "A ausência de registros de manutenção não deve ser interpretada como evidência de que os sistemas se encontram em condições adequadas. As atividades devem respeitar os limites de competência dos profissionais, os requisitos legais e as especificações técnicas aplicáveis.",
];

export const CHECKLIST_ITEMS = [
  "Condições gerais de conservação", "Integridade física do componente", "Ausência de vazamentos", "Ausência de corrosão aparente", "Condições de fixação e estabilidade",
  "Funcionamento operacional", "Limpeza e conservação", "Identificação e sinalização", "Condições de segurança", "Documentação e registros atualizados",
];
export const WORK_ORDER_FIELDS = [
  "Número da OS / Data de abertura", "Solicitante / contato", "Localização / sistema / equipamento", "Descrição da solicitação", "Prioridade (P1 / P2 / P3 / P4)",
  "Empresa / responsável técnico", "Prazo previsto / custo estimado", "Descrição do serviço executado", "Data de início / conclusão", "Custo efetivo / materiais utilizados",
  "Registro fotográfico / documento associado", "Garantia / data de próxima verificação",
];
export const TRACEABILITY: [string, string][] = [
  ["Inspeções periódicas", "Relatório, checklist e fotos"],
  ["Manutenção preventiva", "OS, checklist, relatório e nota fiscal, quando aplicável"],
  ["Manutenção corretiva", "Solicitação, OS, evidências e validação"],
  ["Serviço especializado", "Proposta, contrato, relatório, certificado e ART/RRT, quando aplicável"],
  ["Reservatórios", "Registro de limpeza, certificado e laudo de água, quando aplicável"],
  ["Piscina", "Planilha de parâmetros, limpeza e manutenção de equipamentos"],
  ["Segurança contra incêndio", "Certificados, inspeções, registros e documentos aplicáveis"],
  ["Alteração de sistema", "Projeto atualizado, memorial, manual e responsabilidade técnica, quando aplicável"],
];
export const STRUCTURE_REFERENCE =
  "Documento estruturado tomando como referência a ABNT NBR 5674:2024: organização da manutenção, conteúdo do programa, planejamento anual, contratação e controle, documentação, registros, arquivo, indicadores e incumbências. A norma deve ser consultada em sua versão oficial para aplicação técnica.";
