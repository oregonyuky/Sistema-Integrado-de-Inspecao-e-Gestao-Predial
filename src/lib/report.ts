/** MOD-08 — estrutura do laudo (compartilhada entre servidor e telas). */

export const REPORT_SECTIONS = [
  { key: "identificacao", title: "Identificação", rf: "RF-089" },
  { key: "caracterizacao", title: "Caracterização da edificação", rf: "RF-090" },
  { key: "metodologia", title: "Metodologia, datas e procedimentos", rf: "RF-091" },
  { key: "documentacao", title: "Documentação solicitada, recebida e analisada", rf: "RF-092" },
  { key: "anamnese", title: "Anamnese", rf: "RF-093" },
  { key: "escopo", title: "Sistemas inspecionados e não inspecionados", rf: "RF-094" },
  { key: "ocorrencias", title: "Irregularidades constatadas e evidências", rf: "RF-095" },
  { key: "classificacao", title: "Classificação e prioridades", rf: "RF-096" },
  { key: "recomendacoes", title: "Recomendações técnicas", rf: "RF-097" },
  { key: "avaliacoes", title: "Avaliação da manutenção e do uso", rf: "RF-172" },
  { key: "conclusao", title: "Conclusão", rf: "RF-098" },
  { key: "limitacoes", title: "Limitações e ressalvas", rf: "RF-099" },
  { key: "responsabilidade", title: "Responsabilidade técnica", rf: "RF-100" },
] as const;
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

/** Conteúdo completo do laudo: na emissão é gravado (congelado) na revisão e é a única fonte do PDF e do DOCX. */
export type ReportContent = {
  meta: { reportCode: string; title: string; revision: number; revisionReason: string | null; template: { code: string; name: string; version: number }; generatedAt: string; issuedAt: string | null; draft: boolean };
  sections: TemplateSection[];
  identification: { client: KV[]; project: KV[] };
  building: { description: string | null; characteristics: KV[]; buildings: string[]; systems: string[] };
  methodology: { text: string | null; procedures: string | null; campaign: KV[]; team: string[]; instruments: string[] };
  documentation: { summary: KV[]; requirements: { title: string; type: string; status: string; detail: string | null }[]; analyzed: { title: string; type: string; result: string; summary: string | null }[] };
  anamnesis: { category: string; title: string; description: string; when: string | null; informant: string | null }[];
  scope: { coverage: KV[]; systems: { name: string; total: number; inspected: number; notInspected: number }[]; notInspected: { item: string; where: string; reason: string }[]; partial: { item: string; where: string; detail: string }[] };
  occurrences: ReportOccurrence[];
  classification: { byPriority: KV[]; withoutValidatedPriority: string[]; immediateRisks: string[] };
  recommendations: { priority: string; occurrence: string; publicCode: string; kind: string; title: string; suggestedDeadline: string | null }[];
  evaluations: { kind: string; title: string; evaluatedOn: string; rating: string; basis: string | null; occupation: string | null; unavailableInfo: string | null; limitations: string | null; conclusion: string | null; recommendations: string[] }[];
  conclusion: string | null;
  limitations: { text: string | null; automatic: string[] };
  responsibility: { name: string | null; registry: string | null; kind: string | null; number: string | null; email: string | null };
};
