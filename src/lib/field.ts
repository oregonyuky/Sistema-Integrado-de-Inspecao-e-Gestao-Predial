/**
 * MOD-04 – tipos e regras compartilhados entre o servidor e o aplicativo de campo (que funciona sem conexão).
 * As mesmas funções validam o que o aparelho guarda e o que o servidor aceita.
 */

export const coverageLabels = {
  PENDING: "Pendente",
  COMPLETE: "Vistoriado",
  PARTIAL: "Parcial",
  INACCESSIBLE: "Inacessível",
  NOT_APPLICABLE: "Não aplicável",
} as const;
export type Coverage = keyof typeof coverageLabels;
export const coverageBadge: Record<Coverage, string> = {
  PENDING: "badge-plain", COMPLETE: "badge-ok", PARTIAL: "badge-warn", INACCESSIBLE: "badge-bad", NOT_APPLICABLE: "badge-info",
};

export const conditionLabels = { GOOD: "Bom", FAIR: "Regular", POOR: "Ruim", CRITICAL: "Crítico" } as const;
export type Condition = keyof typeof conditionLabels;
export const conditionBadge: Record<Condition, string> = { GOOD: "badge-ok", FAIR: "badge-info", POOR: "badge-warn", CRITICAL: "badge-bad" };

export const campaignStatusLabels = { PLANNED: "Planejada", IN_PROGRESS: "Em andamento", COMPLETED: "Concluída", CANCELLED: "Cancelada" } as const;
export type CampaignStatusT = keyof typeof campaignStatusLabels;
export const campaignStatusBadge: Record<CampaignStatusT, string> = { PLANNED: "badge-plain", IN_PROGRESS: "badge-info", COMPLETED: "badge-ok", CANCELLED: "badge-off" };
export const campaignRoleLabels = { LEAD: "Coordenador", INSPECTOR: "Inspetor", ASSISTANT: "Auxiliar" } as const;
export const weatherLabels = { CLEAR: "Céu limpo", CLOUDY: "Nublado", RAIN: "Chuva", AFTER_RAIN: "Após chuva", WINDY: "Vento forte", OTHER: "Outra" } as const;
export const transcriptLabels = { NONE: "Sem transcrição", DRAFT: "Transcrição a revisar", REVIEWED: "Transcrição revisada" } as const;
export const conflictStatusLabels = { OPEN: "Aberto", KEPT_SERVER: "Mantido o valor do servidor", APPLIED_CLIENT: "Aplicado o valor do aparelho" } as const;

export const recordFieldLabels: Record<string, string> = {
  coverage: "Cobertura", coverageJustification: "Justificativa", evaluatedParts: "Partes avaliadas", coverageLimitations: "Limitações da cobertura",
  condition: "Condição", conditionNotes: "Observações da condição", value: "Resposta", notApplicable: "Não se aplica", naJustification: "Justificativa",
  notes: "Observação", title: "Título", description: "Descrição", manifestationId: "Manifestação", locationDetail: "Local", latitude: "Latitude",
  longitude: "Longitude", gpsAccuracyM: "Precisão do GPS", status: "Situação", occurrenceId: "Ocorrência", quantity: "Grandeza", unit: "Unidade",
  method: "Método", instrumentId: "Instrumento", measuredAt: "Data e hora da medição", caption: "Legenda", transcript: "Transcrição",
  transcriptStatus: "Situação da transcrição", observedAt: "Data e hora", weather: "Tempo", temperatureC: "Temperatura", humidityPct: "Umidade relativa",
  recentRain: "Choveu recentemente", justification: "Justificativa",
};

/** Campos que o aparelho pode alterar em cada tipo de registro. */
export const ENTITY_FIELDS = {
  record: ["coverage", "coverageJustification", "evaluatedParts", "coverageLimitations", "condition", "conditionNotes"],
  answer: ["value", "notApplicable", "naJustification", "notes"],
  occurrence: ["title", "description", "manifestationId", "manifestationText", "locationDetail", "extentValue", "extentUnit", "extentDescription", "intensity", "distribution", "latitude", "longitude", "gpsAccuracyM", "status"],
  measurement: ["occurrenceId", "quantity", "value", "unit", "method", "locationDetail", "instrumentId", "measuredAt", "notes", "latitude", "longitude", "gpsAccuracyM", "status"],
  photo: ["caption", "occurrenceId", "status"],
  audio: ["transcript", "transcriptStatus", "occurrenceId", "status"],
  env: ["observedAt", "weather", "temperatureC", "humidityPct", "recentRain", "notes", "status"],
  limitation: ["justification", "status"],
} as const;
export type EntityKind = keyof typeof ENTITY_FIELDS;
export type Fields = Record<string, unknown>;

/** Igualdade de valores de campo (null, undefined e "" são equivalentes; números comparados como número). */
export function sameValue(a: unknown, b: unknown): boolean {
  const n = (v: unknown) => (v === undefined || v === "" ? null : v);
  const x = n(a), y = n(b);
  if (x === null || y === null) return x === y;
  if (typeof x === "number" || typeof y === "number") return Number(x) === Number(y);
  return JSON.stringify(x) === JSON.stringify(y);
}

const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());
const tooLong = (v: unknown, max: number) => typeof v === "string" && v.length > max;

export type Problems = Record<string, string>;

/** RF-036/RF-045/RF-046: regras do registro de inspeção. */
export function recordProblems(f: Fields): Problems {
  const p: Problems = {};
  if (!(String(f.coverage) in coverageLabels)) p.coverage = "Selecione a cobertura.";
  if (f.condition !== null && f.condition !== undefined && f.condition !== "" && !(String(f.condition) in conditionLabels)) p.condition = "Condição inválida.";
  if (f.coverage === "PARTIAL") {
    if (blank(f.evaluatedParts)) p.evaluatedParts = "Informe as partes avaliadas.";
    if (blank(f.coverageLimitations)) p.coverageLimitations = "Informe o que não foi avaliado e por quê.";
  }
  if ((f.coverage === "INACCESSIBLE" || f.coverage === "NOT_APPLICABLE") && blank(f.coverageJustification)) p.coverageJustification = "Informe a justificativa.";
  for (const k of ["coverageJustification", "evaluatedParts", "coverageLimitations", "conditionNotes"]) if (tooLong(f[k], 4000)) p[k] = "Máximo de 4000 caracteres.";
  return p;
}

export type CriterionDef = {
  key: string; kind: "TYPE" | "OWN"; id: string; code: string; label: string; description: string | null;
  responseType: "PASS_FAIL" | "YES_NO" | "NUMBER" | "TEXT" | "SINGLE_CHOICE"; required: boolean; unit: string | null;
  minValue: number | null; maxValue: number | null; options: string[];
};

/** RF-035/RF-047: resposta conforme o tipo do critério; "não se aplica" exige justificativa e dispensa a resposta. */
export function answerProblems(c: Pick<CriterionDef, "responseType" | "minValue" | "maxValue" | "options">, f: Fields): Problems {
  const p: Problems = {};
  if (f.notApplicable) {
    if (blank(f.naJustification)) p.naJustification = "Justifique por que o critério não se aplica.";
    if (!blank(f.value)) p.value = "Critério não aplicável não leva resposta.";
  } else if (!blank(f.value)) {
    const v = f.value;
    switch (c.responseType) {
      case "PASS_FAIL": if (v !== "PASS" && v !== "FAIL") p.value = "Resposta inválida."; break;
      case "YES_NO": if (typeof v !== "boolean") p.value = "Responda sim ou não."; break;
      case "NUMBER": {
        const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
        if (!Number.isFinite(n)) p.value = "Informe um número.";
        else if (c.minValue !== null && n < c.minValue) p.value = `Mínimo: ${c.minValue}.`;
        else if (c.maxValue !== null && n > c.maxValue) p.value = `Máximo: ${c.maxValue}.`;
        break;
      }
      case "TEXT": if (typeof v !== "string" || v.length > 4000) p.value = "Texto inválido (máximo 4000 caracteres)."; break;
      case "SINGLE_CHOICE": if (!c.options.includes(String(v))) p.value = "Escolha uma das opções."; break;
    }
  }
  if (tooLong(f.naJustification, 2000)) p.naJustification = "Máximo de 2000 caracteres.";
  if (tooLong(f.notes, 2000)) p.notes = "Máximo de 2000 caracteres.";
  return p;
}

/** Uma resposta conta como respondida quando tem valor ou foi marcada como não aplicável. */
export const isAnswered = (f: Fields | undefined) => !!f && (f.notApplicable === true || !blank(f.value));

function geoProblems(f: Fields, p: Problems) {
  const lat = f.latitude, lng = f.longitude;
  if (blank(lat) !== blank(lng)) p.latitude = "Informe latitude e longitude juntas.";
  else if (!blank(lat) && (Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180 || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)))) p.latitude = "Coordenadas inválidas.";
}

export const intensityLabels = { LOW: "Baixa", MODERATE: "Moderada", HIGH: "Alta", NOT_APPLICABLE: "Não se aplica" } as const;
export const distributionLabels = { LOCALIZED: "Localizada", SCATTERED: "Dispersa (em vários pontos)", GENERALIZED: "Generalizada", NOT_APPLICABLE: "Não se aplica" } as const;

/** RF-056/RF-058: caracterização feita em campo (também validada no servidor). */
export function occurrenceProblems(f: Fields): Problems {
  const p: Problems = {};
  if (!blank(f.intensity) && !(String(f.intensity) in intensityLabels)) p.intensity = "Intensidade inválida.";
  if (!blank(f.distribution) && !(String(f.distribution) in distributionLabels)) p.distribution = "Distribuição inválida.";
  if (!blank(f.extentValue)) {
    const n = Number(String(f.extentValue).replace(",", "."));
    if (!Number.isFinite(n) || n < 0) p.extentValue = "Extensão deve ser um número maior ou igual a zero.";
    else if (blank(f.extentUnit)) p.extentUnit = "Informe a unidade da extensão.";
  }
  if (tooLong(f.manifestationText, 300)) p.manifestationText = "Máximo de 300 caracteres.";
  if (tooLong(f.extentDescription, 500)) p.extentDescription = "Máximo de 500 caracteres.";
  if (tooLong(f.extentUnit, 20)) p.extentUnit = "Máximo de 20 caracteres.";
  if (blank(f.title)) p.title = "Descreva a ocorrência em poucas palavras.";
  if (tooLong(f.title, 200)) p.title = "Máximo de 200 caracteres.";
  if (tooLong(f.description, 4000)) p.description = "Máximo de 4000 caracteres.";
  if (tooLong(f.locationDetail, 300)) p.locationDetail = "Máximo de 300 caracteres.";
  geoProblems(f, p);
  return p;
}

/** RF-042: valor, unidade, método e localização da medição são obrigatórios. */
export function measurementProblems(f: Fields): Problems {
  const p: Problems = {};
  if (blank(f.quantity)) p.quantity = "Informe o que foi medido.";
  const n = typeof f.value === "number" ? f.value : Number(String(f.value ?? "").replace(",", "."));
  if (blank(f.value) || !Number.isFinite(n)) p.value = "Informe o valor medido.";
  if (blank(f.unit)) p.unit = "Informe a unidade.";
  if (blank(f.method)) p.method = "Informe o método.";
  if (blank(f.locationDetail)) p.locationDetail = "Informe onde a medição foi feita.";
  if (blank(f.measuredAt) || Number.isNaN(Date.parse(String(f.measuredAt)))) p.measuredAt = "Informe a data e hora.";
  for (const [k, m] of [["quantity", 200], ["unit", 40], ["method", 500], ["locationDetail", 300], ["notes", 2000]] as const) if (tooLong(f[k], m)) p[k] = `Máximo de ${m} caracteres.`;
  geoProblems(f, p);
  return p;
}

export function envProblems(f: Fields): Problems {
  const p: Problems = {};
  if (blank(f.observedAt) || Number.isNaN(Date.parse(String(f.observedAt)))) p.observedAt = "Informe a data e hora.";
  if (!(String(f.weather) in weatherLabels)) p.weather = "Selecione o tempo.";
  if (!blank(f.temperatureC) && (Number(f.temperatureC) < -50 || Number(f.temperatureC) > 70 || !Number.isFinite(Number(f.temperatureC)))) p.temperatureC = "Temperatura entre -50 e 70 °C.";
  if (!blank(f.humidityPct) && (Number(f.humidityPct) < 0 || Number(f.humidityPct) > 100 || !Number.isFinite(Number(f.humidityPct)))) p.humidityPct = "Umidade entre 0 e 100%.";
  if (tooLong(f.notes, 2000)) p.notes = "Máximo de 2000 caracteres.";
  return p;
}

export function limitationProblems(f: Fields): Problems {
  const p: Problems = {};
  if (blank(f.justification)) p.justification = "Informe por que o local não foi acessado.";
  if (tooLong(f.justification, 2000)) p.justification = "Máximo de 2000 caracteres.";
  return p;
}

export function audioProblems(f: Fields): Problems {
  const p: Problems = {};
  if (tooLong(f.transcript, 20000)) p.transcript = "Máximo de 20000 caracteres.";
  if (f.transcriptStatus === "REVIEWED" && blank(f.transcript)) p.transcript = "Digite a transcrição antes de marcá-la como revisada.";
  if (!["NONE", "DRAFT", "REVIEWED"].includes(String(f.transcriptStatus))) p.transcriptStatus = "Situação inválida.";
  return p;
}

// ───────────── Operações enviadas pelo aparelho (RF-049/RF-050) ─────────────

export type SetOp = {
  opId: string; kind: `${EntityKind}.set`; at: string;
  id: string; // id do registro (para "answer", a chave recordId:critério)
  recordId?: string; criterionId?: string | null; ownCriterionId?: string | null; // answer / filhos do registro
  target?: { buildingId?: string | null; locationId?: string | null; label?: string }; // limitation (criação); label só para exibição no aparelho
  base: Fields | null; // valores do servidor quando a edição começou (null = registro novo)
  changes: Fields;
};
export type FileOp = {
  opId: string; kind: "photo.add" | "annotation.add" | "audio.add"; at: string;
  id: string; recordId?: string; photoId?: string; occurrenceId?: string | null; fileName: string; mimeType: string;
  caption?: string | null; latitude?: number | null; longitude?: number | null; gpsAccuracyM?: number | null; durationSec?: number | null; shapes?: unknown;
};
export type FieldOp = SetOp | FileOp;
export const isFileOp = (op: FieldOp): op is FileOp => op.kind.endsWith(".add");

export type OpResult = { opId: string; result: "APPLIED" | "CONFLICT" | "REJECTED" | "DUPLICATE"; message?: string; conflictFields?: string[] };
