/** MOD-05 — rótulos e regras da caracterização, diagnóstico e validação de ocorrências (servidor e telas). */
export { intensityLabels, distributionLabels } from "./field";

export const causeStatusLabels = { HYPOTHESIS: "Hipótese fundamentada", INDETERMINATE: "Causa indeterminada" } as const;
export const mechanismStatusLabels = { IDENTIFIED: "Identificado", HYPOTHESIS: "Hipótese" } as const;
export const riskLevelLabels = { NONE: "Sem impacto", LOW: "Baixo", MEDIUM: "Médio", HIGH: "Alto" } as const;
export const riskBadge: Record<keyof typeof riskLevelLabels, string> = { NONE: "badge-plain", LOW: "badge-info", MEDIUM: "badge-warn", HIGH: "badge-bad" };
export const evolutionLabels = { STABLE: "Estável", PROGRESSING: "Em evolução", RECURRING: "Recorrente", NOT_EVALUATED: "Não avaliada" } as const;
export const investigationStatusLabels = { NEEDED: "Necessária (não encaminhada)", REQUESTED: "Encaminhada", IN_PROGRESS: "Em andamento", COMPLETED: "Concluída", CANCELLED: "Cancelada" } as const;
export const investigationBadge: Record<keyof typeof investigationStatusLabels, string> = { NEEDED: "badge-warn", REQUESTED: "badge-info", IN_PROGRESS: "badge-info", COMPLETED: "badge-ok", CANCELLED: "badge-off" };
export const diagnosisOutcomeLabels = { CONCLUSIVE: "Conclusivo", INCONCLUSIVE: "Investigação inconclusiva" } as const;
export const diagnosisStatusLabels = { DRAFT: "Rascunho", IN_REVIEW: "Em validação", RETURNED: "Devolvido para ajuste", APPROVED: "Aprovado", SUPERSEDED: "Substituído" } as const;
export const diagnosisStatusBadge: Record<keyof typeof diagnosisStatusLabels, string> = { DRAFT: "badge-plain", IN_REVIEW: "badge-info", RETURNED: "badge-warn", APPROVED: "badge-ok", SUPERSEDED: "badge-off" };
export const ncStatusLabels = { OPEN: "Aberta", RESOLVED: "Resolvida" } as const;

type F = Record<string, unknown>;
const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());

/** RF-059/RF-060/RF-063: regras da análise da ocorrência. */
export function analysisProblems(f: F): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.causeStatus === "HYPOTHESIS") {
    if (blank(f.causeDescription)) p.causeDescription = "Descreva a causa provável.";
    if (blank(f.causeBasis)) p.causeBasis = "Informe a fundamentação da hipótese.";
  }
  if (f.causeStatus === "INDETERMINATE" && blank(f.causeBasis)) p.causeBasis = "Explique por que a causa não pôde ser determinada.";
  if (!blank(f.mechanismStatus) && blank(f.mechanismDescription)) p.mechanismDescription = "Descreva o mecanismo.";
  if (!blank(f.evolution) && blank(f.evolutionEvidence))
    p.evolutionEvidence = f.evolution === "NOT_EVALUATED" ? "Explique por que a evolução não foi avaliada." : "Informe as evidências temporais (fotos anteriores, relatos, medições).";
  return p;
}

/** RF-066/RF-067: o que o diagnóstico precisa para ser enviado à validação. */
export function diagnosisProblems(d: F): Record<string, string> {
  const p: Record<string, string> = {};
  if (blank(d.outcome)) p.outcome = "Indique se o diagnóstico é conclusivo ou inconclusivo.";
  if (blank(d.conclusion)) p.conclusion = d.outcome === "INCONCLUSIVE" ? "Registre o que foi possível concluir." : "Registre a conclusão técnica.";
  if (blank(d.basis)) p.basis = "Informe a fundamentação.";
  if (d.outcome === "INCONCLUSIVE" && blank(d.inconclusiveReason)) p.inconclusiveReason = "Explique por que é inconclusivo e o que falta investigar.";
  if ((!blank(d.prognosisEvolution) || !blank(d.prognosisConsequences)) && blank(d.prognosisBasis)) p.prognosisBasis = "Fundamente o prognóstico.";
  return p;
}
