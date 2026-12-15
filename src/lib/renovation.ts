/** MOD-10 — rótulos do plano de reforma. */
export const renovationPhaseLabels = { PLANNING: "Planejamento", CONTRACTING: "Contratação", IN_PROGRESS: "Em execução", DELIVERED: "Entregue", CANCELLED: "Cancelada" } as const;
export const renovationPhaseBadge = { PLANNING: "badge-plain", CONTRACTING: "badge-info", IN_PROGRESS: "badge-warn", DELIVERED: "badge-ok", CANCELLED: "badge-off" } as const;
export const renovationRoleLabels = { DESIGNER: "Projeto", EXECUTOR: "Execução", SUPERVISOR: "Fiscalização", OTHER: "Outra" } as const;
export const renovationDocPurposeLabels = { PROJECT: "Projeto / detalhamento", DELIVERY: "Documentação de entrega", OTHER: "Outro" } as const;
