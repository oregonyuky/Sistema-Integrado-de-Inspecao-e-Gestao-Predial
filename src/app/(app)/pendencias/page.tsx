"use client";
import Link from "next/link";
import { fdate } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, useFetch } from "@/ui/kit";

type Item = { kind: string; title: string; detail: string; due: string | null; late: boolean; soon: boolean; link: string };
type Val = { occurrences: { id: string; publicCode: string; title: string; projectId: string; what: string }[] };

/** MOD-14 — RF-159: pendências e prazos do usuário. */
export default function PendingPage() {
  const { data, error, loading, reload } = useFetch<{ count: number; items: Item[] }>("/api/pending");
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Pendências</h1><p className="meta">O que espera por você: tarefas atribuídas (atrasadas ou vencendo em 7 dias), validações aguardando um profissional autorizado, publicações aguardando aprovação e ações do plano com prazo vencido.</p></div></div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.items.length ? <Empty title="Nenhuma pendência">Tudo em dia.</Empty> : (
        <ul className="rowlist">{data.items.map((i, n) => (
          <li key={n} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span><b>{i.title}</b>{i.late && <span className="badge badge-bad" style={{ marginLeft: 6 }}>atrasada</span>}{i.soon && <span className="badge badge-warn" style={{ marginLeft: 6 }}>vence em breve</span>}<div className="sub">{i.detail}{i.due && ` · ${fdate(i.due)}`}</div></span>
            {i.link !== "/pendencias" && <Link className="btn btn-sm" href={i.link}>Abrir</Link>}
          </li>))}</ul>)}
      <ValidationQueue />
    </div>
  );
}

/** Fila de validações para o revisor (prioridades e diagnósticos). */
function ValidationQueue() {
  const { data } = useFetch<Val>("/api/pending/validations");
  if (!data?.occurrences.length) return null;
  return (
    <section className="panel"><div className="sectionhead"><h2>Fila de validação técnica</h2></div>
      <ul className="rowlist">{data.occurrences.map((o) => (
        <li key={o.id + o.what}><span><Link href={`/empreendimentos/${o.projectId}/ocorrencias/${o.id}`} className="mono">{o.publicCode}</Link> {o.title} <span className="sub">· {o.what}</span></span></li>))}</ul>
    </section>
  );
}
