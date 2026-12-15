/** Rótulos em português para enums do domínio (usados na API e na interface). */

export const personTypeLabels = { INDIVIDUAL: "Pessoa física", LEGAL_ENTITY: "Pessoa jurídica" } as const;

export const recordStatusLabels = { ACTIVE: "Ativo", INACTIVE: "Inativo" } as const;

export const projectTypeLabels = {
  RESIDENTIAL_HORIZONTAL: "Condomínio residencial horizontal",
  RESIDENTIAL_VERTICAL: "Condomínio residencial vertical",
  COMMERCIAL: "Edifício comercial",
  MIXED_USE: "Uso misto",
  INDUSTRIAL: "Industrial",
  HOSPITAL: "Hospital",
  EDUCATIONAL: "Instituição de ensino",
  PUBLIC: "Edificação pública",
  STANDALONE: "Edificação isolada",
  OTHER: "Outro",
} as const;

export const useTypeLabels = {
  RESIDENTIAL: "Residencial",
  COMMERCIAL: "Comercial",
  MIXED: "Misto",
  INDUSTRIAL: "Industrial",
  INSTITUTIONAL: "Institucional",
  HEALTHCARE: "Saúde",
  EDUCATIONAL: "Educacional",
  PUBLIC: "Público",
  OTHER: "Outro",
} as const;

export const buildingTypeLabels = {
  BLOCK: "Bloco",
  TOWER: "Torre",
  STANDALONE: "Edificação isolada",
  AUXILIARY: "Edificação auxiliar (portaria, casa de gás…)",
  PARKING: "Edifício-garagem / estacionamento",
  LEISURE: "Área de lazer",
  SPECIFIC_AREA: "Local específico",
  OTHER: "Outro",
} as const;

export const locationTypeLabels = {
  FLOOR: "Pavimento",
  ROOM: "Ambiente",
  CIRCULATION: "Circulação",
  TECHNICAL_AREA: "Área técnica",
  EXTERNAL_AREA: "Área externa",
  UNIT: "Unidade privativa",
  OTHER: "Outro",
} as const;

export const floorKindLabels = {
  BASEMENT: "Subsolo",
  GROUND: "Térreo",
  MEZZANINE: "Mezanino",
  STANDARD: "Pavimento-tipo",
  PENTHOUSE: "Ático",
  ROOF: "Cobertura",
  TECHNICAL: "Pavimento técnico",
  OTHER: "Outro",
} as const;

export const areaClassLabels = { COMMON: "Área comum", PRIVATE: "Área privativa", UNDEFINED: "Não classificada" } as const;

export const unitTypeLabels = {
  RESIDENTIAL: "Residencial",
  COMMERCIAL: "Comercial",
  INDUSTRIAL: "Industrial",
  INSTITUTIONAL: "Institucional",
  OTHER: "Outro",
} as const;

export const responsibleRoleLabels = {
  SYNDIC: "Síndico",
  SUB_SYNDIC: "Subsíndico",
  ADMINISTRATOR: "Administradora",
  FACILITY_MANAGER: "Gestor predial",
  CARETAKER: "Zelador",
  MAINTENANCE_MANAGER: "Responsável pela manutenção",
  TECHNICAL_MANAGER: "Responsável técnico",
  ADMIN_CONTACT: "Contato administrativo",
  OTHER: "Outro",
} as const;

export const historyCategoryLabels = {
  CONSTRUCTION: "Construção",
  EXPANSION: "Ampliação",
  RENOVATION: "Reforma",
  USE_CHANGE: "Alteração de uso",
  RELEVANT_INTERVENTION: "Intervenção relevante",
  INCIDENT: "Incidente",
  RELEVANT_OCCURRENCE: "Ocorrência relevante",
  REGISTRY_UPDATE: "Atualização cadastral",
  OTHER: "Outros acontecimentos",
} as const;

export const roleLabels = { ADMIN: "Administrador", EDITOR: "Editor", VIEWER: "Consulta" } as const;

export type Labels = Record<string, string>;

// ── MOD-02 – Catálogo técnico ──
export const catalogKindLabels = { SYSTEM: "Sistema", SUBSYSTEM: "Subsistema", TYPE: "Tipo de componente" } as const;
export const criterionResponseLabels = {
  PASS_FAIL: "Conforme / Não conforme",
  YES_NO: "Sim / Não",
  NUMBER: "Valor numérico",
  TEXT: "Texto livre",
  SINGLE_CHOICE: "Escolha única",
} as const;
export const classificationKindLabels = { SEVERITY: "Gravidade", ORIGIN: "Origem", RISK: "Risco", URGENCY: "Urgência", OTHER: "Outra" } as const;

export const fieldKindLabels = { TEXT: "Texto", NUMBER: "Número", DATE: "Data", BOOLEAN: "Sim / Não", SELECT: "Lista de opções" } as const;
export const interventionProgressLabels = { PLANNED: "Planejada", IN_PROGRESS: "Em andamento", DONE: "Concluída", CANCELLED: "Cancelada" } as const;
export const nhLabels = { NH01: "Bloco ou local", NH02: "Pavimento", NH03: "Sistema", NH04: "Tipo de componente", NH05: "Componente" } as const;

// MOD-03
export const documentCategoryLabels = { PROJECT: "Projeto", MANUAL: "Manual", REPORT: "Laudo", ART: "ART", RRT: "RRT", CERTIFICATE: "Certificado", OTHER: "Outro" } as const;
export const requestStatusLabels = { PENDING: "Pendente", REQUESTED: "Solicitado", RECEIVED: "Recebido", UNAVAILABLE: "Indisponível" } as const;
export const requestStatusBadge = { PENDING: "badge-warn", REQUESTED: "badge-info", RECEIVED: "badge-ok", UNAVAILABLE: "badge-off" } as const;
export const validityLabels = { VALID: "Válido", EXPIRING: "A vencer", EXPIRED: "Vencido", MISSING: "Validade não informada", NONE: "Sem validade" } as const;
export const validityBadge = { VALID: "badge-ok", EXPIRING: "badge-warn", EXPIRED: "badge-bad", MISSING: "badge-warn", NONE: "badge-plain" } as const;
export const analysisResultLabels = { CONFORMING: "Conforme", CONFORMING_WITH_RESERVATIONS: "Conforme com ressalvas", NON_CONFORMING: "Não conforme", NOT_EVALUABLE: "Não avaliável" } as const;
export const analysisResultBadge = { CONFORMING: "badge-ok", CONFORMING_WITH_RESERVATIONS: "badge-warn", NON_CONFORMING: "badge-bad", NOT_EVALUABLE: "badge-off" } as const;
export const anamnesisCategoryLabels = { USE: "Uso", MAINTENANCE: "Manutenção", RENOVATION: "Reforma", RESPONSIBLE_ACCOUNT: "Relato de responsável", OTHER: "Outro" } as const;
export const anamnesisSourceLabels = { INTERVIEW: "Entrevista", QUESTIONNAIRE: "Questionário", DOCUMENT: "Documento", SITE_VISIT: "Vistoria", OTHER: "Outra" } as const;
export const evaluationKindLabels = { MAINTENANCE: "Avaliação da manutenção", USE: "Avaliação do uso" } as const;
export const evaluationRatingLabels = { ADEQUATE: "Adequado", PARTIALLY_ADEQUATE: "Parcialmente adequado", INADEQUATE: "Inadequado", NOT_EVALUABLE: "Não avaliável" } as const;
export const evaluationRatingBadge = { ADEQUATE: "badge-ok", PARTIALLY_ADEQUATE: "badge-warn", INADEQUATE: "badge-bad", NOT_EVALUABLE: "badge-off" } as const;
export const priorityLabels = { HIGH: "Alta", MEDIUM: "Média", LOW: "Baixa" } as const;
