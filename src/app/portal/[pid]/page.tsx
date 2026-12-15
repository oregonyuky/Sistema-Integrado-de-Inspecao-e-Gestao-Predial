"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { fdate } from "@/components/doc-ui";
import { fdt } from "@/components/field-ui";
import { CommentsPanel } from "@/components/CommentsPanel";
import { api, ApiError } from "@/ui/api";
import { Empty, ErrorBox, Loading, SelectField, TextArea, TextField, useFetch, useSession, useToast } from "@/ui/kit";

type Dash = {
  project: { id: string; code: string; name: string; client: string; address: string };
  occurrences: { total: number; byPriority: Record<string, number>; bySystem: Record<string, number>; immediate: { id: string; publicCode: string; title: string }[] };
  actions: { total: number; done: number; inProgress: number; overdue: number; next: { id: string; publicCode: string; title: string; dueDate: string; overdue: boolean }[] };
  reports: R[]; inspections: { id: string; code: string; title: string; date: string | null; occurrences: number }[];
};
type O = { id: string; publicCode: string; title: string; campaign: { id: string; code: string }; location: { area: string | null; floor: string | null; room: string | null; detail: string | null }; system: string | null; priority: { level: string; label: string; deadline: string | null } | null; immediateRisk: boolean; nature: string | null; photos: { id: string; url: string }[] };
type A = { id: string; publicCode: string; title: string; justification: string; responsible: string; dueDate: string; status: "PENDING" | "IN_PROGRESS" | "BLOCKED" | "DONE"; overdue: boolean; daysLate: number; priority: string | null; occurrence: { id: string; publicCode: string; title: string } | null };
type R = { id: string; code: string; title: string; revision: number; state: string; issuedAt: string | null; campaign: { code: string; title: string } | null };
type Q = { id: string; publicCode: string; title: string; description: string; locationText: string | null; status: "RECEIVED" | "ACCEPTED" | "LINKED" | "DISMISSED"; triageNote: string | null; triagedBy: string | null; triagedAt: string | null; linkedOccurrence: { id: string; publicCode: string; title: string } | null; createdBy: string | null; createdAt: string };

const actionStatus = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;
const reqStatus = { RECEIVED: "Recebida — aguardando análise", ACCEPTED: "Aceita para vistoria", LINKED: "Ligada a uma ocorrência", DISMISSED: "Encerrada" } as const;
const prioBadge = (l?: string) => (l === "P1" ? "badge-bad" : l === "P2" ? "badge-warn" : l === "P3" ? "badge-info" : "badge-plain");
const TABS = [["resumo", "Resumo"], ["ocorrencias", "Ocorrências"], ["acoes", "Plano de ação"], ["laudos", "Laudos"], ["solicitacoes", "Solicitações"], ["mensagens", "Mensagens"]] as const;

export default function PortalProjectPage() { return <Suspense fallback={<Loading />}><PortalProject /></Suspense>; }

/** MOD-13: portal de um empreendimento (só dados publicados). */
function PortalProject() {
  const { pid } = useParams<{ pid: string }>(); const sp = useSearchParams(); const router = useRouter();
  const tab = (sp.get("aba") ?? "resumo") as (typeof TABS)[number][0];
  const { data: d, error, loading, reload } = useFetch<Dash>(`/api/portal/projects/${pid}`);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !d) return <Loading />;
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>{d.project.name}</h1><p className="meta">{d.project.client} · {d.project.address}</p></div>
        <span className="actions"><a className="btn" href={`/api/portal/projects/${pid}/report?format=pdf`}>Relatório gerencial (PDF)</a><a className="btn btn-quiet" href={`/api/portal/projects/${pid}/report?format=docx`}>DOCX</a><a className="btn btn-quiet" href={`/api/portal/projects/${pid}/spreadsheet`}>Planilha (Excel)</a></span></div>
      <div className="tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => router.replace(`/portal/${pid}?aba=${k}`)}>{l}</button>)}</div>
      {tab === "resumo" && <Summary d={d} pid={pid} />}
      {tab === "ocorrencias" && <Occurrences pid={pid} inspections={d.inspections} />}
      {tab === "acoes" && <Actions pid={pid} />}
      {tab === "laudos" && <Reports pid={pid} />}
      {tab === "solicitacoes" && <Requests pid={pid} />}
      {tab === "mensagens" && <CommentsPanel type="PROJECT" id={pid} title="Mensagens com a equipe técnica" />}
    </div>
  );
}

function Summary({ d, pid }: { d: Dash; pid: string }) {
  const P = [["P1", "Prioridade 1"], ["P2", "Prioridade 2"], ["P3", "Prioridade 3"]] as const;
  return (<>
    {d.occurrences.immediate.length > 0 && <div className="alert alert-bad"><b>Situações de risco imediato:</b> {d.occurrences.immediate.map((o) => <Link key={o.id} href={`/portal/${pid}/ocorrencias/${o.id}`} style={{ marginRight: 8 }}>{o.publicCode} {o.title}</Link>)}</div>}
    <dl className="stats">
      <div><dt>Ocorrências publicadas</dt><dd>{d.occurrences.total}</dd></div>
      {P.map(([k, l]) => <div key={k}><dt>{l}</dt><dd className={k === "P1" && d.occurrences.byPriority[k] ? "bad" : undefined}>{d.occurrences.byPriority[k] ?? 0}</dd></div>)}
      <div><dt>Ações concluídas</dt><dd className="ok">{d.actions.done}/{d.actions.total}</dd></div>
      <div><dt>Ações atrasadas</dt><dd className={d.actions.overdue ? "bad" : undefined}>{d.actions.overdue}</dd></div>
    </dl>
    <div className="cols">
      <section className="panel"><div className="sectionhead"><h2>Próximos prazos</h2></div>
        {!d.actions.next.length ? <p className="muted">Nenhuma ação aberta publicada.</p> : <ul className="rowlist">{d.actions.next.map((a) => <li key={a.id}><span><b className="mono">{a.publicCode}</b> {a.title}</span><span style={{ color: a.overdue ? "var(--bad)" : undefined }}>{fdate(a.dueDate)}{a.overdue && " (atrasada)"}</span></li>)}</ul>}</section>
      <section className="panel"><div className="sectionhead"><h2>Ocorrências por sistema</h2></div>
        {!Object.keys(d.occurrences.bySystem).length ? <p className="muted">—</p> : <ul className="rowlist">{Object.entries(d.occurrences.bySystem).map(([k, v]) => <li key={k}><span>{k}</span><b>{v}</b></li>)}</ul>}</section>
    </div>
    <section className="panel"><div className="sectionhead"><h2>Inspeções (histórico)</h2></div>
      {!d.inspections.length ? <p className="muted">Nenhuma inspeção com informação publicada.</p> : <ul className="rowlist">{d.inspections.map((c) => <li key={c.id}><span><b>{c.code}</b> {c.title}<div className="sub">{c.date ? fdate(c.date) : ""}</div></span><Link className="btn btn-sm" href={`/portal/${pid}?aba=ocorrencias&campanha=${c.id}`}>{c.occurrences} ocorrência(s)</Link></li>)}</ul>}</section>
  </>);
}

function Occurrences({ pid, inspections }: { pid: string; inspections: Dash["inspections"] }) {
  const sp = useSearchParams();
  const [camp, setCamp] = useState(sp.get("campanha") ?? ""); const [prio, setPrio] = useState("");
  const { data, error } = useFetch<O[]>(`/api/portal/projects/${pid}/occurrences?${camp ? `campaignId=${camp}&` : ""}${prio ? `priority=${prio}` : ""}`);
  if (error) return <ErrorBox error={error} />;
  return (<>
    <div className="grid">
      <div className="c6"><SelectField label="Inspeção" name="camp" value={camp} onChange={setCamp} placeholder="Todas" options={inspections.map((c) => [c.id, `${c.code} ${c.title}`] as [string, string])} /></div>
      <div className="c6"><SelectField label="Prioridade" name="prio" value={prio} onChange={setPrio} placeholder="Todas" options={[["P1", "Prioridade 1"], ["P2", "Prioridade 2"], ["P3", "Prioridade 3"], ["NONE", "Sem prioridade"]]} /></div>
    </div>
    {!data ? <Loading /> : !data.length ? <Empty title="Nenhuma ocorrência publicada" /> : <div className="tablewrap"><table className="t stack">
      <thead><tr><th>Ocorrência</th><th>Local</th><th>Sistema</th><th>Prioridade</th><th>Fotos</th></tr></thead>
      <tbody>{data.map((o) => (
        <tr key={o.id}>
          <td className="first"><Link href={`/portal/${pid}/ocorrencias/${o.id}`}><b className="mono">{o.publicCode}</b> <b>{o.title}</b></Link>{o.immediateRisk && <span className="badge badge-bad" style={{ marginLeft: 6 }}>risco imediato</span>}<div className="sub">{o.campaign.code}{o.nature && ` · ${o.nature}`}</div></td>
          <td data-label="Local">{[o.location.area, o.location.floor, o.location.room].filter(Boolean).join(" › ") || "—"}{o.location.detail && <div className="sub">{o.location.detail}</div>}</td>
          <td data-label="Sistema">{o.system ?? "—"}</td>
          <td data-label="Prioridade">{o.priority ? <><span className={`badge ${prioBadge(o.priority.level)}`}>{o.priority.label}</span>{o.priority.deadline && <div className="sub">tratar até {fdate(o.priority.deadline)}</div>}</> : <span className="muted">—</span>}</td>
          <td data-label="Fotos">{o.photos.length}</td>
        </tr>))}</tbody></table></div>}
  </>);
}

function Actions({ pid }: { pid: string }) {
  const { data, error } = useFetch<A[]>(`/api/portal/projects/${pid}/actions`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="Nenhuma ação publicada" />;
  return <div className="tablewrap"><table className="t stack">
    <thead><tr><th>Ação</th><th>Responsável</th><th>Prazo</th><th>Situação</th></tr></thead>
    <tbody>{data.map((a) => (
      <tr key={a.id}>
        <td className="first"><b className="mono">{a.publicCode}</b> <b>{a.title}</b><div className="sub">{a.justification}</div>{a.occurrence && <div className="sub"><Link href={`/portal/${pid}/ocorrencias/${a.occurrence.id}`}>{a.occurrence.publicCode}</Link>{a.priority && ` · ${a.priority}`}</div>}</td>
        <td data-label="Responsável">{a.responsible}</td>
        <td data-label="Prazo"><span style={{ color: a.overdue ? "var(--bad)" : undefined, fontWeight: a.overdue ? 600 : undefined }}>{fdate(a.dueDate)}</span>{a.overdue && <div><span className="badge badge-bad">atrasada {a.daysLate} dia(s)</span></div>}</td>
        <td data-label="Situação"><span className={`badge ${a.status === "DONE" ? "badge-ok" : a.status === "BLOCKED" ? "badge-bad" : a.status === "IN_PROGRESS" ? "badge-info" : "badge-plain"}`}>{actionStatus[a.status]}</span></td>
      </tr>))}</tbody></table></div>;
}

function Reports({ pid }: { pid: string }) {
  const { data, error } = useFetch<R[]>(`/api/portal/projects/${pid}/reports`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="Nenhum laudo publicado" />;
  return <ul className="rowlist">{data.map((r) => (
    <li key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
      <span><b className="mono">{r.code}</b> {r.title} — revisão {r.revision}{r.state === "SUPERSEDED" && <span className="badge badge-off" style={{ marginLeft: 6 }}>substituída</span>}<div className="sub">{r.campaign && `${r.campaign.code} · `}emitido em {fdt(r.issuedAt)}</div></span>
      <span className="actions"><a className="btn btn-sm" href={`/api/portal/report-revisions/${r.id}/export?format=pdf`}>PDF</a><a className="btn btn-sm btn-quiet" href={`/api/portal/report-revisions/${r.id}/export?format=docx`}>DOCX</a></span>
    </li>))}</ul>;
}

function Requests({ pid }: { pid: string }) {
  const me = useSession(); const toast = useToast();
  const { data, error, reload } = useFetch<Q[]>(`/api/portal/projects/${pid}/requests`);
  const [v, setV] = useState({ title: "", description: "", locationText: "" }); const [errs, setErrs] = useState<Record<string, string>>({}); const fileRef = useRef<HTMLInputElement>(null);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData(); fd.set("title", v.title); fd.set("description", v.description); fd.set("locationText", v.locationText);
    const f = fileRef.current?.files?.[0]; if (f) fd.set("file", f);
    try { const r = await api<{ publicCode: string }>(`/api/portal/projects/${pid}/requests`, { form: fd }); toast.ok(`Solicitação ${r.publicCode} enviada para análise.`); setV({ title: "", description: "", locationText: "" }); if (fileRef.current) fileRef.current.value = ""; reload(); }
    catch (x) { if (x instanceof ApiError) setErrs({ ...x.fields, _: x.message }); }
  }
  return (<>
    {me.profile === "CLIENT" && <section className="panel"><div className="sectionhead"><h2>Nova solicitação</h2></div>
      <p className="sub">Descreva o problema. A equipe técnica analisa cada solicitação; ela não vira automaticamente uma ocorrência do laudo.</p>
      {errs._ && <div className="alert alert-bad">{errs._}</div>}
      <form onSubmit={send} className="grid">
        <div className="c6"><TextField label="Assunto" name="title" required value={v.title} onChange={(x) => setV({ ...v, title: x })} error={errs.title} maxLength={200} /></div>
        <div className="c6"><TextField label="Onde" name="locationText" value={v.locationText} onChange={(x) => setV({ ...v, locationText: x })} maxLength={500} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Descrição" name="description" required value={v.description} onChange={(x) => setV({ ...v, description: x })} error={errs.description} maxLength={4000} /></div>
        <div className="c8 field"><label htmlFor="req-file" className="lbl">Foto ou arquivo (opcional)</label><input id="req-file" ref={fileRef} type="file" className="input" /></div>
        <div className="c4" style={{ alignSelf: "end" }}><button className="btn btn-primary">Enviar solicitação</button></div>
      </form></section>}
    {error ? <ErrorBox error={error} /> : !data ? <Loading /> : !data.length ? <Empty title="Nenhuma solicitação" /> : <ul className="rowlist">{data.map((q) => (
      <li key={q.id} style={{ display: "block" }}>
        <b className="mono">{q.publicCode}</b> <b>{q.title}</b> <span className={`badge ${q.status === "RECEIVED" ? "badge-warn" : q.status === "DISMISSED" ? "badge-off" : "badge-ok"}`}>{reqStatus[q.status]}</span>
        <div className="prewrap">{q.description}</div>{q.locationText && <div className="sub">Local: {q.locationText}</div>}
        {q.triageNote && <div className="sub"><b>Resposta da equipe ({q.triagedBy}, {fdt(q.triagedAt)}):</b> {q.triageNote}{q.linkedOccurrence && <> — <Link href={`/portal/${pid}/ocorrencias/${q.linkedOccurrence.id}`}>{q.linkedOccurrence.publicCode}</Link></>}</div>}
        <div className="who">por {q.createdBy} em {fdt(q.createdAt)}</div>
      </li>))}</ul>}
  </>);
}
