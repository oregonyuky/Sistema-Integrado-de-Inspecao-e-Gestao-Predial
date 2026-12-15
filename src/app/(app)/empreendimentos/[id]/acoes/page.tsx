"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate } from "@/components/doc-ui";
import { ActionStatusBadges, TechPriority, actionStatusLabels, type ActionRow } from "@/components/action-ui";
import { ActionsGantt } from "@/components/project-charts";
import { ActionFormModal, type Source } from "@/components/ActionFormModal";
import { PriorityBadge, priorityLabels, type Prio } from "@/components/PriorityPanels";
import { api, ApiError, qs } from "@/ui/api";
import { Empty, ErrorBox, Loading, Modal, SelectField, TextArea, TextField, opts, useCan, useFetch, useToast } from "@/ui/kit";

type Plan = { id: string; publicCode: string; title: string; objective: string | null; campaign: { id: string; code: string; title: string } | null; total: number; byStatus: Record<string, number>; overdue: number };
type Opt = { id: string; name: string };
type Camp = { id: string; code: string; title: string };

/** MOD-11 — RF-125 a RF-136: planos de ação e acompanhamento das ações do empreendimento. */
export default function ActionsPage() {
  const { project } = useProject(); const can = useCan(); const router = useRouter();
  const [f, setF] = useState({ status: "OPEN", priority: "", overdue: false, planId: "", responsibleId: "" });
  const plans = useFetch<Plan[]>(`/api/projects/${project.id}/action-plans`);
  const list = useFetch<ActionRow[]>(`/api/projects/${project.id}/actions${qs({ status: f.status || undefined, priority: f.priority || undefined, overdue: f.overdue ? "1" : undefined, planId: f.planId || undefined, responsibleId: f.responsibleId || undefined })}`);
  const resps = useFetch<Opt[]>("/api/responsibles");
  const [newPlan, setNewPlan] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((o) => ({ ...o, [k]: v }));
  const totals = useMemo(() => (plans.data ?? []).reduce((t, p) => ({ total: t.total + p.total, overdue: t.overdue + p.overdue, done: t.done + (p.byStatus.DONE ?? 0) }), { total: 0, overdue: 0, done: 0 }), [plans.data]);

  return (
    <div className="stack">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0, maxWidth: 780 }}>
          Planos gerados a partir das recomendações técnicas e das ocorrências. Cada ação tem código próprio, responsável, prazo e justificativa.
          A <b>prioridade técnica</b> vem da ocorrência; a <b>situação</b> é o andamento da ação. A conclusão exige evidência e, quando pedido, aprovação de um revisor técnico.
        </p>
        {can.write && project.status === "ACTIVE" && <button className="btn btn-primary" onClick={() => setNewPlan(true)}>Novo plano de ação</button>}
      </div>

      {plans.error ? <ErrorBox error={plans.error} onRetry={plans.reload} /> : plans.loading && !plans.data ? <Loading /> : !plans.data?.length ? (
        <Empty title="Nenhum plano de ação">Crie um plano escolhendo as recomendações e ocorrências que devem ser tratadas.</Empty>
      ) : (
        <>
          <dl className="stats">
            <div><dt>Planos</dt><dd>{plans.data.length}</dd></div>
            <div><dt>Ações</dt><dd>{totals.total}</dd></div>
            <div><dt>Concluídas</dt><dd className="ok">{totals.done}</dd></div>
            <div><dt>Atrasadas</dt><dd className={totals.overdue ? "bad" : undefined}>{totals.overdue}</dd></div>
          </dl>
          <ul className="rowlist">{plans.data.map((p) => (
            <li key={p.id} style={{ display: "block" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span><b className="mono">{p.publicCode}</b> <b>{p.title}</b>{p.campaign && <span className="sub"> · {p.campaign.code}</span>}</span>
                <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {(["PENDING", "IN_PROGRESS", "BLOCKED", "DONE"] as const).map((k) => p.byStatus[k] ? <span key={k} className="badge badge-plain">{actionStatusLabels[k]}: {p.byStatus[k]}</span> : null)}
                  {p.overdue > 0 && <span className="badge badge-bad">{p.overdue} atrasada(s)</span>}
                  <button className="btn btn-sm btn-quiet" onClick={() => set("planId", f.planId === p.id ? "" : p.id)}>{f.planId === p.id ? "Ver todos" : "Filtrar"}</button>
                  {can.write && <NewActionButton planId={p.id} projectId={project.id} onSaved={(id) => router.push(`/empreendimentos/${project.id}/acoes/${id}`)} />}
                </span>
              </div>
              {p.objective && <div className="sub prewrap">{p.objective}</div>}
            </li>))}</ul>

          <div className="grid">
            <div className="c3"><SelectField label="Situação" name="status" value={f.status} onChange={(v) => set("status", v)} options={[["OPEN", "Abertas"], ...opts(actionStatusLabels), ["", "Todas"]] as [string, string][]} /></div>
            <div className="c3"><SelectField label="Prioridade técnica" name="priority" value={f.priority} onChange={(v) => set("priority", v)} placeholder="Todas" options={[...opts(priorityLabels), ["NONE", "Sem prioridade validada"]] as [string, string][]} /></div>
            <div className="c3"><SelectField label="Responsável" name="responsibleId" value={f.responsibleId} onChange={(v) => set("responsibleId", v)} placeholder="Todos" options={(resps.data ?? []).map((r) => [r.id, r.name] as [string, string])} /></div>
            <div className="c3" style={{ alignSelf: "end", paddingBottom: 10 }}><label className="checkline"><input type="checkbox" checked={f.overdue} onChange={(e) => set("overdue", e.target.checked)} /> Só atrasadas</label></div>
          </div>

          {!!list.data?.length && <ActionsGantt actions={list.data} />}
          {list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : !list.data ? <Loading /> : !list.data.length ? <Empty title="Nenhuma ação com esses filtros" /> : (
            <div className="tablewrap"><table className="t stack">
              <thead><tr><th>Ação</th><th>Ocorrência</th><th>Prioridade técnica</th><th>Responsável</th><th>Prazo</th><th>Situação</th></tr></thead>
              <tbody>{list.data.map((a) => (
                <tr key={a.id}>
                  <td className="first"><Link href={`/empreendimentos/${project.id}/acoes/${a.id}`}><b className="mono">{a.publicCode}</b> <b>{a.title}</b></Link><div className="sub">{a.plan.publicCode}{a.recommendation && ` · ${a.recommendation.publicCode}`}</div></td>
                  <td data-label="Ocorrência"><Link href={`/empreendimentos/${project.id}/ocorrencias/${a.occurrence.id}`} className="mono">{a.occurrence.publicCode}</Link> {a.occurrence.title}</td>
                  <td data-label="Prioridade técnica"><TechPriority p={a.technicalPriority} />{a.occurrence.immediateRisk && <span className="badge badge-bad" style={{ marginLeft: 4 }}>imediato</span>}</td>
                  <td data-label="Responsável">{a.responsible.name}</td>
                  <td data-label="Prazo"><span style={{ color: a.overdue ? "var(--bad)" : undefined, fontWeight: a.overdue ? 600 : undefined }}>{fdate(a.dueDate)}</span></td>
                  <td data-label="Situação"><ActionStatusBadges a={a} /></td>
                </tr>))}</tbody>
            </table></div>)}
        </>
      )}
      <NewPlanModal open={newPlan} projectId={project.id} responsibles={resps.data ?? []} onClose={() => setNewPlan(false)} onSaved={() => { setNewPlan(false); plans.reload(); list.reload(); }} />
    </div>
  );
}

/** RF-125: escolha das recomendações e ocorrências que viram ações; prazo e responsável padrão completam o que faltar. */
function NewPlanModal({ open, projectId, responsibles, onClose, onSaved }: { open: boolean; projectId: string; responsibles: Opt[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const src = useFetch<Source[]>(open ? `/api/projects/${projectId}/action-sources` : null);
  const camps = useFetch<Camp[]>(open ? `/api/projects/${projectId}/campaigns` : null);
  const [v, setV] = useState({ title: "", objective: "", campaignId: "", defaultResponsibleId: "", defaultDueDate: "" });
  const [recs, setRecs] = useState<string[]>([]); const [occs, setOccs] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setV({ title: "", objective: "", campaignId: "", defaultResponsibleId: "", defaultDueDate: "" }); setRecs([]); setOccs([]); setErrs({}); setTop(""); setBusy(false); } }, [open]);
  const toggle = (arr: string[], set: (x: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const sources = (src.data ?? []).filter((o) => !v.campaignId || camps.data?.find((c) => c.id === v.campaignId)?.code === o.campaign);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!v.title.trim()) { setErrs({ title: "Campo obrigatório." }); return setTop("Revise os campos destacados."); }
    if (!recs.length && !occs.length) return setTop("Escolha ao menos uma recomendação ou ocorrência.");
    setBusy(true); setTop("");
    try {
      const r = await api<{ publicCode: string; actions: string[] }>(`/api/projects/${projectId}/action-plans`, { body: { ...v, recommendationIds: recs, occurrenceIds: occs } });
      toast.ok(`Plano ${r.publicCode} criado com ${r.actions.length} ação(ões).`); onSaved();
    } catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Novo plano de ação" onSubmit={submit} wide
      footer={<><span className="sub" style={{ marginRight: "auto" }}>{recs.length + occs.length} ação(ões) serão criadas</span><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Criando…" : "Criar plano"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        <div className="c8"><TextField label="Título do plano" name="title" required value={v.title} onChange={(x) => setV({ ...v, title: x })} error={errs.title} maxLength={200} /></div>
        <div className="c4"><SelectField label="Campanha de origem" name="campaignId" value={v.campaignId} onChange={(x) => setV({ ...v, campaignId: x })} placeholder="Todas" options={(camps.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`] as [string, string])} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Objetivo" name="objective" value={v.objective} onChange={(x) => setV({ ...v, objective: x })} maxLength={4000} /></div>
        <div className="c6"><SelectField label="Responsável pela execução" name="defaultResponsibleId" required value={v.defaultResponsibleId} onChange={(x) => setV({ ...v, defaultResponsibleId: x })} error={errs.defaultResponsibleId} placeholder="Selecione" options={responsibles.map((r) => [r.id, r.name] as [string, string])} hint="Pode ser trocado depois em cada ação." /></div>
        <div className="c6"><TextField label="Prazo padrão" name="defaultDueDate" type="date" value={v.defaultDueDate} onChange={(x) => setV({ ...v, defaultDueDate: x })} error={errs.defaultDueDate} hint="Usado quando a recomendação não tem prazo sugerido e a ocorrência não tem prazo de prioridade." /></div>
      </div>
      <h3 style={{ margin: "16px 0 4px" }}>O que entra no plano</h3>
      {src.error ? <ErrorBox error={src.error} /> : !src.data ? <Loading /> : !sources.length ? <p className="muted">Nenhuma ocorrência ativa.</p> : (
        <ul className="rowlist" style={{ maxHeight: 340, overflow: "auto" }}>{sources.map((o) => (
          <li key={o.id} style={{ display: "block" }}>
            <div><b className="mono">{o.publicCode}</b> {o.title} <span className="sub">· {o.campaign}</span> <PriorityBadge p={o.currentPriority} />{o.priorityDeadline && <span className="sub"> até {fdate(o.priorityDeadline)}</span>}</div>
            {o.recommendations.map((r) => (
              <label key={r.id} className="checkline" style={{ marginLeft: 12 }}>
                <input type="checkbox" checked={recs.includes(r.id)} onChange={() => toggle(recs, setRecs, r.id)} />
                <span><span className="mono">{r.publicCode}</span> {r.title}{r.suggestedDeadline && <span className="sub"> · prazo {fdate(r.suggestedDeadline)}</span>}{r.openAction && <span className="badge badge-warn" style={{ marginLeft: 4 }}>já em {r.openAction}</span>}</span>
              </label>))}
            <label className="checkline" style={{ marginLeft: 12 }}>
              <input type="checkbox" checked={occs.includes(o.id)} onChange={() => toggle(occs, setOccs, o.id)} />
              <span>Tratar a ocorrência (sem recomendação){o.openActions.length > 0 && <span className="badge badge-warn" style={{ marginLeft: 4 }}>ações abertas: {o.openActions.join(", ")}</span>}</span>
            </label>
          </li>))}</ul>)}
    </Modal>
  );
}

/** Ação avulsa dentro de um plano. */
function NewActionButton({ planId, projectId, onSaved }: { planId: string; projectId: string; onSaved: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="btn btn-sm" onClick={() => setOpen(true)}>Nova ação</button>
    {open && <ActionFormModal projectId={projectId} planId={planId} onClose={() => setOpen(false)} onSaved={(id) => { setOpen(false); onSaved(id); }} />}
  </>;
}
