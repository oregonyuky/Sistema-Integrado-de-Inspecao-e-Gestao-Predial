"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate } from "@/components/doc-ui";
import { fdt } from "@/components/field-ui";
import { MaintenanceCharts } from "@/components/project-charts";
import { FormModal, type FormState } from "@/components/FormModal";
import { activityFields, activityValues, brl, type Activity, type MaintOpts as Opts } from "@/components/maintenance-ui";
import {
  calendarStateBadge, calendarStateLabels, frequencyUnitLabels, maintenanceTypeLabels, revisionSourceLabels, type CalendarState,
} from "@/lib/maintenance";
import { api } from "@/ui/api";
import { ErrorBox, Loading, SelectField, opts, useCan, useFetch } from "@/ui/kit";

type Plan = {
  id: string; publicCode: string; title: string; description: string | null; startDate: string; endDate: string; horizonMonths: number; status: string; activities: Activity[]; unpublishedChanges: boolean;
  revisions: { id: string; version: number; source: keyof typeof revisionSourceLabels; campaign: { code: string } | null; intervention: { name: string } | null; reason: string; sha256: string; by: string | null; at: string }[];
};
type Cal = {
  summary: { from: string; to: string; total: number; PLANNED: number; PENDING: number; OVERDUE: number; DONE: number; estimatedCost: number; actualCost: number };
  items: { activityId: string; activityCode: string; title: string; maintenanceType: keyof typeof maintenanceTypeLabels; target: string; responsible: string; dueDate: string; state: CalendarState; execution: { id: string; executedOn: string; executedBy: string; evidences: number } | null }[];
};

/** MOD-09: atividades, calendário, controle de execução e versões do plano. */
export default function MaintenancePlanPage() {
  const { project } = useProject(); const { pid } = useParams<{ pid: string }>(); const can = useCan();
  const { data: p, error, loading, reload } = useFetch<Plan>(`/api/maintenance-plans/${pid}`);
  const [tab, setTab] = useState<"atividades" | "calendario" | "versoes">("calendario");
  const [stateF, setStateF] = useState("");
  const cal = useFetch<Cal>(`/api/maintenance-plans/${pid}/calendar${stateF ? `?state=${stateF}` : ""}`);
  const calAll = useFetch<Cal>(`/api/maintenance-plans/${pid}/calendar`);
  const o = useFetch<Opts>(`/api/maintenance-plans/${pid}/options`);
  const resps = useFetch<{ id: string; name: string }[]>("/api/responsibles");
  const [act, setAct] = useState<FormState>(undefined);
  const [exec, setExec] = useState<FormState>(undefined);
  const [pub, setPub] = useState<FormState>(undefined);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !p) return <Loading />;
  if (!p) return null;
  const w = can.write && p.status === "ACTIVE";
  const base = `/empreendimentos/${project.id}/manutencao/${pid}`;
  const refresh = () => { reload(); cal.reload(); };
  const s = cal.data?.summary;
  return (
    <div className="stack">
      <div>
        <Link href={`/empreendimentos/${project.id}/manutencao`} className="sub">← Planos de manutenção</Link>
        <h2 style={{ margin: "4px 0" }}><span className="mono">{p.publicCode}</span> {p.title}</h2>
        <div className="sub">Calendário de {fdate(p.startDate)} a {fdate(p.endDate)} · {p.revisions[0] ? `versão publicada v${p.revisions[0].version} (${fdt(p.revisions[0].at)}) — é a que o cliente vê no portal` : "nenhuma versão publicada — o cliente só vê o plano no portal depois da primeira versão publicada"}</div>
        <div className="actions" style={{ marginTop: 8 }} aria-label="Exportar o programa de manutenção">
          <span className="sub">Programa de Manutenção Predial (NBR 5674):</span>
          <a className="btn btn-sm" href={`/api/maintenance-plans/${p.id}/export?format=pdf`}>PDF</a>
          <a className="btn btn-sm" href={`/api/maintenance-plans/${p.id}/export?format=docx`}>DOCX</a>
        </div>
      </div>
      {p.unpublishedChanges && <div className="alert alert-warn" style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span>Há alterações nas atividades que ainda não foram publicadas como versão do plano.</span>
        {w && <button className="btn btn-sm btn-primary" onClick={() => setPub({ values: { source: p.revisions.length ? "" : "INITIAL", campaignId: "", interventionId: "", reason: "" } })}>Publicar versão {(p.revisions[0]?.version ?? 0) + 1}</button>}</div>}
      {s && <dl className="stats">
        <div><dt>Atrasadas</dt><dd className={s.OVERDUE ? "bad" : undefined}>{s.OVERDUE}</dd></div>
        <div><dt>Pendentes (30 dias)</dt><dd className={s.PENDING ? "warn" : undefined}>{s.PENDING}</dd></div>
        <div><dt>Realizadas</dt><dd className="ok">{s.DONE}</dd></div>
        <div><dt>Previstas</dt><dd>{s.PLANNED}</dd></div>
        <div><dt>Custo estimado no período</dt><dd style={{ fontSize: 18 }}>{brl(s.estimatedCost)}</dd></div>
        <div><dt>Custo realizado</dt><dd style={{ fontSize: 18 }}>{brl(s.actualCost)}</dd></div>
      </dl>}
      <div className="tabs" role="tablist">
        {([["calendario", "Calendário e controle"], ["atividades", `Atividades (${p.activities.filter((a) => a.status === "ACTIVE").length})`], ["versoes", `Versões (${p.revisions.length})`]] as const).map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === "calendario" && <>
        {calAll.data && <MaintenanceCharts summary={calAll.data.summary} items={calAll.data.items} />}
        <div className="grid"><div className="c4"><SelectField label="Situação" name="state" value={stateF} onChange={setStateF} placeholder="Todas" options={opts(calendarStateLabels)} /></div></div>
        {!cal.data ? <Loading /> : !cal.data.items.length ? <p className="muted">Nada no calendário com esse filtro.</p> : (
          <div className="tablewrap"><table className="t stack">
            <thead><tr><th>Data prevista</th><th>Atividade</th><th>Sistema / componente</th><th>Responsável</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{cal.data.items.map((i) => (
              <tr key={i.activityId + i.dueDate}>
                <td className="first"><b>{fdate(i.dueDate)}</b></td>
                <td data-label="Atividade"><Link href={`${base}/atividades/${i.activityId}`}><span className="mono">{i.activityCode}</span> {i.title}</Link><div className="sub">{maintenanceTypeLabels[i.maintenanceType]}</div></td>
                <td data-label="Alvo">{i.target}</td>
                <td data-label="Responsável">{i.responsible}</td>
                <td data-label="Situação"><span className={`badge ${calendarStateBadge[i.state]}`}>{calendarStateLabels[i.state]}</span>{i.execution && <div className="sub">em {fdate(i.execution.executedOn)} · {i.execution.evidences} comprovação(ões)</div>}</td>
                <td className="rowact">{w && !i.execution && i.state !== "PLANNED" && <button className="btn btn-sm" onClick={() => setExec({ id: i.activityId, values: { dueDate: i.dueDate, executedOn: new Date().toISOString().slice(0, 10), executedBy: i.responsible, notes: "", actualCost: "" } })}>Registrar execução</button>}</td>
              </tr>))}</tbody>
          </table></div>)}
      </>}

      {tab === "atividades" && <>
        {w && <div className="toolbar"><button className="btn btn-primary" onClick={() => setAct({ values: activityValues() })}>Nova atividade</button></div>}
        {!p.activities.length ? <p className="muted">Nenhuma atividade cadastrada.</p> : (
          <div className="tablewrap"><table className="t stack">
            <thead><tr><th>Atividade</th><th>Tipo</th><th>Alvo</th><th>Periodicidade</th><th>Responsável</th><th>Custo</th></tr></thead>
            <tbody>{p.activities.map((a) => (
              <tr key={a.id} style={{ opacity: a.status === "ACTIVE" ? 1 : 0.55 }}>
                <td className="first"><Link href={`${base}/atividades/${a.id}`}><b className="mono">{a.publicCode}</b> <b>{a.title}</b></Link>{a.status !== "ACTIVE" && <span className="badge badge-off" style={{ marginLeft: 6 }}>desativada</span>}</td>
                <td data-label="Tipo">{maintenanceTypeLabels[a.maintenanceType]}</td>
                <td data-label="Alvo">{a.system ? `Sistema: ${a.system.name}` : `${a.component!.publicCode} ${a.component!.name}`}</td>
                <td data-label="Periodicidade">{a.frequency}<div className="sub">{a.periodicityBasis}</div></td>
                <td data-label="Responsável">{a.responsible.name}</td>
                <td data-label="Custo">{brl(a.estimatedCost)}</td>
              </tr>))}</tbody>
          </table></div>)}
      </>}

      {tab === "versoes" && (!p.revisions.length ? <p className="muted">Nenhuma versão publicada.</p> : <ul className="rowlist">{p.revisions.map((r) => (
        <li key={r.id} style={{ display: "block" }}>
          <b>v{r.version}</b> <span className="badge badge-plain">{revisionSourceLabels[r.source]}</span>{r.campaign && <span className="sub"> · campanha {r.campaign.code}</span>}{r.intervention && <span className="sub"> · intervenção {r.intervention.name}</span>}
          <div>{r.reason}</div><div className="who">por {r.by} em {fdt(r.at)} · <span className="mono">SHA-256 {r.sha256.slice(0, 12)}…</span> · <Link href={`${base}/versoes/${r.id}`}>ver atividades desta versão</Link></div>
        </li>))}</ul>)}

      <FormModal wide title={act?.id ? "Editar atividade" : "Nova atividade de manutenção"} state={act} okMsg="Atividade salva." fields={activityFields(o.data, resps.data ?? [])}
        onClose={() => setAct(undefined)} onSaved={() => { setAct(undefined); refresh(); }}
        submit={(v, id) => (id ? api(`/api/maintenance-activities/${id}`, { method: "PUT", body: v }) : api(`/api/maintenance-plans/${pid}/activities`, { body: v }))} />
      <FormModal title="Registrar execução" state={exec} okMsg="Execução registrada." onClose={() => setExec(undefined)} onSaved={() => { setExec(undefined); refresh(); }}
        fields={[
          { name: "dueDate", label: "Data prevista", kind: "date", required: true, span: 6 }, { name: "executedOn", label: "Executada em", kind: "date", required: true, span: 6 },
          { name: "executedBy", label: "Executada por", required: true, maxLength: 200, span: 8 }, { name: "actualCost", label: "Custo realizado (R$)", span: 4 },
          { name: "notes", label: "Observações", kind: "area", maxLength: 4000, hint: "Depois de registrar, anexe a comprovação na página da atividade." },
        ]}
        submit={(v, id) => api(`/api/maintenance-activities/${id}/executions`, { body: v })} />
      <FormModal title="Publicar versão do plano" state={pub} okMsg="Versão publicada." onClose={() => setPub(undefined)} onSaved={() => { setPub(undefined); refresh(); }}
        fields={[
          { name: "source", label: "Origem da revisão", kind: "select", required: true, options: opts(revisionSourceLabels) },
          { name: "campaignId", label: "Campanha de inspeção (se após inspeção)", kind: "select", options: (o.data?.campaigns ?? []).map((c) => [c.id, `${c.code} ${c.title}`]), span: 6 },
          { name: "interventionId", label: "Intervenção (se após intervenção)", kind: "select", options: (o.data?.interventions ?? []).map((i) => [i.id, i.name]), span: 6 },
          { name: "reason", label: "O que mudou e por quê", kind: "area", required: true, maxLength: 2000 },
        ]}
        submit={(v) => api(`/api/maintenance-plans/${pid}/revisions`, { body: v })} />
    </div>
  );
}
