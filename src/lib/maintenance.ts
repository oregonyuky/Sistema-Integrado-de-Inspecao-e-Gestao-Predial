/** MOD-09 — rótulos e cálculo do calendário (usado no servidor e nas telas). */

export const maintenanceTypeLabels = { PREVENTIVE: "Preventiva", CORRECTIVE: "Corretiva", ROUTINE: "Rotineira", PREDICTIVE: "Preditiva" } as const;
export const frequencyUnitLabels = { DAYS: "dia(s)", WEEKS: "semana(s)", MONTHS: "mês(es)", YEARS: "ano(s)", ONCE: "Uma vez" } as const;
export const calendarStateLabels = { PLANNED: "Prevista", PENDING: "Pendente (próximos 30 dias)", OVERDUE: "Atrasada", DONE: "Realizada" } as const;
export const calendarStateBadge = { PLANNED: "badge-plain", PENDING: "badge-warn", OVERDUE: "badge-bad", DONE: "badge-ok" } as const;
export const revisionSourceLabels = { INITIAL: "Versão inicial", INSPECTION: "Após inspeção", INTERVENTION: "Após intervenção", PERIODIC_REVIEW: "Revisão periódica", OTHER: "Outro motivo" } as const;
export type FrequencyUnit = keyof typeof frequencyUnitLabels;
export type CalendarState = keyof typeof calendarStateLabels;

export const PENDING_WINDOW_DAYS = 30;

export function frequencyText(unit: FrequencyUnit, value: number | null) {
  if (unit === "ONCE") return "Uma vez";
  const one = { DAYS: "dia", WEEKS: "semana", MONTHS: "mês", YEARS: "ano" }[unit];
  const many = { DAYS: "dias", WEEKS: "semanas", MONTHS: "meses", YEARS: "anos" }[unit];
  return value === 1 ? `A cada ${one}` : `A cada ${value} ${many}`;
}

const parse = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return { y, m, d }; };
const fmt = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function addDays(iso: string, n: number) { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
/** Soma meses mantendo o dia de referência (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(iso: string, n: number) {
  const { y, m, d } = parse(iso); const total = y * 12 + (m - 1) + n; const ny = Math.floor(total / 12); const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(d, daysIn(ny, nm)));
}

/** k-ésima data da série (k = 0 é a primeira). */
export function nthDue(first: string, unit: FrequencyUnit, value: number | null, k: number) {
  if (unit === "ONCE") return k === 0 ? first : null;
  const v = value ?? 1;
  if (unit === "DAYS") return addDays(first, k * v);
  if (unit === "WEEKS") return addDays(first, k * v * 7);
  if (unit === "MONTHS") return addMonths(first, k * v);
  return addMonths(first, k * v * 12);
}

/** RF-111: datas previstas da atividade entre from e to (inclusive). */
export function dueDates(first: string, unit: FrequencyUnit, value: number | null, from: string, to: string, max = 1000): string[] {
  const out: string[] = [];
  for (let k = 0; k < 100000 && out.length < max; k++) {
    const d = nthDue(first, unit, value, k);
    if (!d || d > to) break;
    if (d >= from) out.push(d);
  }
  return out;
}

export function isDueDate(first: string, unit: FrequencyUnit, value: number | null, date: string) {
  return dueDates(first, unit, value, date, date, 1).length === 1;
}

/** RF-113: situação de uma ocorrência do calendário. */
export function stateOf(due: string, done: boolean, today: string): CalendarState {
  if (done) return "DONE";
  if (due < today) return "OVERDUE";
  if (due <= addDays(today, PENDING_WINDOW_DAYS)) return "PENDING";
  return "PLANNED";
}
