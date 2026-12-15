"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fdate } from "@/components/doc-ui";
import { CommentsPanel } from "@/components/CommentsPanel";
import { ErrorBox, Loading, useFetch } from "@/ui/kit";

type D = {
  id: string; publicCode: string; title: string; description: string | null; campaign: { code: string; title: string };
  location: { area: string | null; floor: string | null; room: string | null; detail: string | null; component: string }; system: string | null;
  priority: { level: string; label: string; deadline: string | null } | null; immediateRisk: boolean; nature: string | null; manifestation: string | null; cause: string | null;
  risks: { safety: string | null; habitability: string | null; functionality: string | null }; diagnosis: string | null;
  recommendations: { publicCode: string; kind: string; title: string; description: string; suggestedDeadline: string | null }[];
  photos: { id: string; caption: string | null; url: string }[]; actions: { id: string; publicCode: string; title: string; dueDate: string; executionStatus: string; overdue: boolean }[];
};

/** RF-139 a RF-142: ocorrência publicada (classificação, localização e fotos liberadas). */
export default function PortalOccurrence() {
  const { pid, oid } = useParams<{ pid: string; oid: string }>();
  const { data: o, error } = useFetch<D>(`/api/portal/occurrences/${oid}`);
  if (error) return <ErrorBox error={error} />;
  if (!o) return <Loading />;
  return (
    <div className="stack">
      <div><Link href={`/portal/${pid}?aba=ocorrencias`} className="sub">← Ocorrências</Link>
        <h1 style={{ margin: "4px 0" }}><span className="mono">{o.publicCode}</span> {o.title}</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{o.priority && <span className={`badge ${o.priority.level === "P1" ? "badge-bad" : o.priority.level === "P2" ? "badge-warn" : "badge-info"}`}>{o.priority.label}{o.priority.deadline && ` · tratar até ${fdate(o.priority.deadline)}`}</span>}{o.immediateRisk && <span className="badge badge-bad">Risco imediato</span>}<span className="sub">{o.campaign.code} — {o.campaign.title}</span></div></div>
      <div className="cols">
        <section className="panel"><div className="sectionhead"><h2>O que foi encontrado</h2></div>
          <dl className="kv">
            {o.description && <><dt>Descrição</dt><dd className="prewrap">{o.description}</dd></>}
            <dt>Local</dt><dd>{[o.location.area, o.location.floor, o.location.room].filter(Boolean).join(" › ") || "—"}{o.location.detail && <div className="sub">{o.location.detail}</div>}<div className="sub">{o.location.component}</div></dd>
            <dt>Sistema</dt><dd>{o.system ?? "—"}</dd>
            {o.nature && <><dt>Natureza</dt><dd>{o.nature}</dd></>}{o.manifestation && <><dt>Manifestação</dt><dd>{o.manifestation}</dd></>}
            {o.cause && <><dt>Causa provável</dt><dd>{o.cause}</dd></>}
            {(o.risks.safety || o.risks.habitability || o.risks.functionality) && <><dt>Riscos</dt><dd>{[o.risks.safety && `segurança: ${o.risks.safety}`, o.risks.habitability && `habitabilidade: ${o.risks.habitability}`, o.risks.functionality && `funcionalidade: ${o.risks.functionality}`].filter(Boolean).join(" · ")}</dd></>}
            {o.diagnosis && <><dt>Diagnóstico</dt><dd className="prewrap">{o.diagnosis}</dd></>}
          </dl></section>
        <section className="panel"><div className="sectionhead"><h2>Recomendações e ações</h2></div>
          {!o.recommendations.length ? <p className="muted">Nenhuma recomendação.</p> : <ul className="rowlist">{o.recommendations.map((r) => <li key={r.publicCode} style={{ display: "block" }}><b>{r.title}</b><div className="sub">{r.description}{r.suggestedDeadline && ` · prazo sugerido ${fdate(r.suggestedDeadline)}`}</div></li>)}</ul>}
          {o.actions.length > 0 && <ul className="rowlist" style={{ marginTop: 8 }}>{o.actions.map((a) => <li key={a.id}><span><b className="mono">{a.publicCode}</b> {a.title}</span><span style={{ color: a.overdue ? "var(--bad)" : undefined }}>{fdate(a.dueDate)}{a.overdue && " (atrasada)"}</span></li>)}</ul>}
        </section>
      </div>
      <section className="panel"><div className="sectionhead"><h2>Fotos</h2></div>
        {!o.photos.length ? <p className="muted">Nenhuma foto liberada.</p> : <div className="photogrid">{o.photos.map((f) => <a key={f.id} href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.caption ?? "Foto"} style={{ width: 220, height: 160, objectFit: "cover", borderRadius: 6 }} />{f.caption && <div className="sub">{f.caption}</div>}</a>)}</div>}
      </section>
      <CommentsPanel type="OCCURRENCE" id={o.id} title="Dúvidas e comentários" />
    </div>
  );
}
