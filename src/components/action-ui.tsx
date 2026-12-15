"use client";
import Link from "next/link";
import { PriorityBadge, type Prio } from "./PriorityPanels";
import { fdate } from "./doc-ui";
import { useFetch } from "@/ui/kit";

export const actionStatusLabels = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;
export const actionStatusBadge = { PENDING: "badge-plain", IN_PROGRESS: "badge-info", BLOCKED: "badge-bad", DONE: "badge-ok" } as const;
export const validationLabels = { NOT_REQUESTED: "Validação não pedida", REQUESTED: "Aguardando validação", APPROVED: "Execução aprovada", REJECTED: "Devolvida pelo revisor" } as const;
export const validationBadge = { NOT_REQUESTED: "badge-off", REQUESTED: "badge-warn", APPROVED: "badge-ok", REJECTED: "badge-bad" } as const;
export const reinspectionLabels = { RESOLVED: "Resolvido", PARTIAL: "Resolvido em parte", NOT_RESOLVED: "Não resolvido" } as const;
export const reinspectionBadge = { RESOLVED: "badge-ok", PARTIAL: "badge-warn", NOT_RESOLVED: "badge-bad" } as const;

export type ActionStatusT = keyof typeof actionStatusLabels;
export type ValidationT = keyof typeof validationLabels;

export type ActionRow = {
  id: string; publicCode: string; title: string; description: string | null; justification: string; acceptanceCriteria: string | null;
  plan: { id: string; publicCode: string; title: string };
  occurrence: { id: string; publicCode: string; title: string; currentPriority: Prio | null; priorityDeadline: string | null; immediateRisk: boolean };
  technicalPriority: Prio | null; recommendation: { id: string; publicCode: string; title: string } | null;
  responsible: { id: string; name: string; companyName: string | null }; dueDate: string; overdue: boolean;
  executionStatus: ActionStatusT; blockedReason: string | null; startedAt: string | null; completedAt: string | null; completionNote: string | null;
  requiresValidation: boolean; validationStatus: ValidationT; validationRequestedAt: string | null; validationRequestedBy: string | null;
  validatedBy: string | null; validatedAt: string | null; validationNote: string | null; evidenceCount: number; reinspectionCount: number;
  status: "ACTIVE" | "INACTIVE"; createdBy: string | null; createdAt: string; updatedAt: string;
};

/** Situação gerencial (da ação) e prioridade técnica (da ocorrência), sempre em lugares separados (RF-129). */
export function ActionStatusBadges({ a }: { a: Pick<ActionRow, "executionStatus" | "overdue" | "requiresValidation" | "validationStatus"> }) {
  return (
    <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      <span className={`badge ${actionStatusBadge[a.executionStatus]}`}>{actionStatusLabels[a.executionStatus]}</span>
      {a.overdue && <span className="badge badge-bad">Atrasada</span>}
      {a.requiresValidation && a.executionStatus !== "DONE" && a.validationStatus !== "NOT_REQUESTED" && <span className={`badge ${validationBadge[a.validationStatus]}`}>{validationLabels[a.validationStatus]}</span>}
    </span>
  );
}

export function TechPriority({ p }: { p: Prio | null }) {
  return p ? <PriorityBadge p={p} /> : <span className="muted">Sem prioridade validada</span>;
}

/** Ações do plano ligadas a uma ocorrência (na ficha da ocorrência). */
export function OccurrenceActions({ projectId, occurrenceId }: { projectId: string; occurrenceId: string }) {
  const { data } = useFetch<ActionRow[]>(`/api/occurrences/${occurrenceId}/actions`);
  return (
    <section className="panel">
      <div className="sectionhead"><h2>Ações do plano (MOD-11)</h2><Link className="btn btn-sm btn-quiet" href={`/empreendimentos/${projectId}/acoes`}>Plano de ação</Link></div>
      {!data ? <p className="muted">Carregando…</p> : !data.length ? <p className="muted">Nenhuma ação criada para esta ocorrência.</p> : <ul className="rowlist">{data.map((a) => (
        <li key={a.id}><span><Link href={`/empreendimentos/${projectId}/acoes/${a.id}`}><b className="mono">{a.publicCode}</b> {a.title}</Link><span className="sub"> · {a.responsible.name} · prazo {fdate(a.dueDate)}</span></span><ActionStatusBadges a={a} /></li>))}</ul>}
    </section>
  );
}
