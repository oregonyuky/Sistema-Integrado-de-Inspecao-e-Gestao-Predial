/** MOD-08 — estrutura do laudo (compartilhada entre servidor e telas). */

export const REPORT_SECTIONS = [
  { key: "identificacao", title: "Identificação do solicitante e responsável legal", rf: "RF-089" },
  { key: "objetivo", title: "Objetivo e finalidade", rf: "RF-089" },
  { key: "caracterizacao", title: "Identificação e caracterização da edificação", rf: "RF-090" },
  { key: "referencias", title: "Referências técnicas e critérios de avaliação", rf: "RF-091" },
  { key: "metodologia", title: "Metodologia e procedimentos adotados", rf: "RF-091" },
  { key: "documentacao", title: "Documentação solicitada e disponibilizada", rf: "RF-092" },
  { key: "anamnese", title: "Anamnese e histórico da edificação", rf: "RF-093" },
  { key: "escopo", title: "Abrangência da vistoria — sistemas inspecionados e não inspecionados", rf: "RF-094" },
  { key: "ocorrencias", title: "Registro das constatações técnicas", rf: "RF-095" },
  { key: "classificacao", title: "Classificação das irregularidades e patamares de prioridade", rf: "RF-096" },
  { key: "avaliacoes", title: "Avaliação da manutenção e das condições de uso", rf: "RF-172" },
  { key: "recomendacoes", title: "Plano consolidado de recomendações", rf: "RF-097" },
  { key: "conclusao", title: "Conclusões e considerações finais", rf: "RF-098" },
  { key: "limitacoes", title: "Limitações e ressalvas", rf: "RF-099" },
  { key: "responsabilidade", title: "Encerramento, responsabilidade técnica e anexos", rf: "RF-100" },
] as const;
/** Títulos padrão das versões anteriores do modelo: um modelo que ainda os usa passa a mostrar os títulos atuais. */
export const LEGACY_SECTION_TITLES: Record<string, string> = {
  identificacao: "Identificação", caracterizacao: "Caracterização da edificação", metodologia: "Metodologia, datas e procedimentos",
  documentacao: "Documentação solicitada, recebida e analisada", anamnese: "Anamnese", escopo: "Sistemas inspecionados e não inspecionados",
  ocorrencias: "Irregularidades constatadas e evidências", classificacao: "Classificação e prioridades", recomendacoes: "Recomendações técnicas",
  avaliacoes: "Avaliação da manutenção e do uso", conclusao: "Conclusão", responsabilidade: "Responsabilidade técnica",
};
export type SectionKey = (typeof REPORT_SECTIONS)[number]["key"];
export type TemplateSection = { key: SectionKey; title: string; intro: string | null };

export const revisionStateLabels = { DRAFT: "Em elaboração", ISSUED: "Emitida (vigente)", SUPERSEDED: "Substituída" } as const;
export const revisionStateBadge = { DRAFT: "badge-warn", ISSUED: "badge-ok", SUPERSEDED: "badge-off" } as const;
export const responsibilityKinds = { ART: "ART (CREA)", RRT: "RRT (CAU)", TRT: "TRT (CFT)" } as const;

type KV = [string, string];
export type ReportPhoto = { id: string; caption: string | null; storageKey: string; mimeType: string; occurrenceCode: string };
export type ReportOccurrence = {
  id: string; publicCode: string; title: string; system: string | null; where: string; component: string; campaign: string;
  description: string | null; details: KV[]; cause: string | null; mechanism: string | null; risks: KV[];
  priority: { level: string; deadline: string | null; justification: string; criterion: string | null; validatedBy: string | null; immediateRisk: boolean; immediateMeasures: string | null } | null;
  diagnosis: { revision: number; outcome: string; conclusion: string | null; basis: string | null; prognosis: string | null; limitations: string | null; approvedBy: string | null; registry: string | null; approvedAt: string | null } | null;
  recommendations: { publicCode: string; kind: string; title: string; description: string; suggestedDeadline: string | null }[];
  photos: ReportPhoto[];
};

export type ReportAnnexPhoto = { code: string; title: string; where: string; takenAt: string | null; description: string; occurrence: string; storageKey: string; mimeType: string };

/**
 * Conteúdo completo do laudo: na emissão é gravado (congelado) na revisão e é a única fonte do PDF e do DOCX.
 * Os campos marcados como opcionais entraram depois; revisões emitidas antes deles continuam sendo exportadas como foram.
 */
export type ReportContent = {
  meta: { reportCode: string; title: string; revision: number; revisionReason: string | null; template: { code: string; name: string; version: number }; generatedAt: string; issuedAt: string | null; draft: boolean };
  sections: TemplateSection[];
  /** Capa e controle do documento. */
  cover?: KV[];
  control?: { rows: KV[]; history: { revision: string; date: string; description: string; responsible: string }[] };
  identification: { client: KV[]; project: KV[]; requester?: KV[] };
  objective?: { text: string | null };
  building: { description: string | null; characteristics: KV[]; buildings: string[]; systems: string[]; sectors?: [string, string][] };
  references?: { norms: [string, string][]; fromLibrary: boolean };
  methodology: { text: string | null; procedures: string | null; campaign: KV[]; team: string[]; instruments: string[]; days?: { date: string; period: string; sectors: string; weather: string }[] };
  documentation: {
    summary: KV[]; requirements: { title: string; type: string; status: string; detail: string | null }[]; analyzed: { title: string; type: string; result: string; summary: string | null }[];
    matrix?: { title: string; requested: string; provided: string; note: string }[]; analysisText?: string | null; pendingPriority?: string[];
  };
  anamnesis: { category: string; title: string; description: string; when: string | null; informant: string | null; source?: string }[];
  scope: {
    coverage: KV[]; systems: { name: string; total: number; inspected: number; notInspected: number }[]; notInspected: { item: string; where: string; reason: string }[]; partial: { item: string; where: string; detail: string }[];
    contemplated?: [string, string][]; limited?: [string, string][];
  };
  occurrences: (ReportOccurrence & { classification?: string; photoRefs?: string[] })[];
  classification: { byPriority: KV[]; withoutValidatedPriority: string[]; immediateRisks: string[]; table?: { code: string; title: string; classification: string; priority: string }[] };
  recommendations: { priority: string; occurrence: string; publicCode: string; kind: string; title: string; suggestedDeadline: string | null; responsible?: string | null; action?: { code: string; status: string; dueDate: string | null; evidences: number } | null }[];
  evaluations: { kind: string; title: string; evaluatedOn: string; rating: string; basis: string | null; occupation: string | null; unavailableInfo: string | null; limitations: string | null; conclusion: string | null; recommendations: string[]; kindCode?: string }[];
  conclusion: string | null;
  overallOpinion?: string | null;
  limitations: { text: string | null; automatic: string[] };
  responsibility: { name: string | null; registry: string | null; kind: string | null; number: string | null; email: string | null };
  closing?: { place: string; client: string };
  annexes?: {
    photos: ReportAnnexPhoto[];
    fieldSheets: { code: string; rows: KV[] }[];
    docChecklist: { title: string; received: boolean; pending: boolean; notApplicable: boolean; note: string }[];
    anamnesisForm: KV[];
    controlMatrix: { code: string; priority: string; action: string; responsible: string; dueDate: string; status: string; evidence: string }[];
  };
};
