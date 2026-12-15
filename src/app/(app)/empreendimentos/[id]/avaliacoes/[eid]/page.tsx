"use client";
import Link from "next/link";
import { use, useState } from "react";
import { api } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { EvaluationModal, type Evaluation } from "@/components/EvaluationModal";
import { fdate } from "@/components/doc-ui";
import { ErrorBox, Loading, StatusBadge, useAction, useCan, useConfirm, useFetch } from "@/ui/kit";
import { anamnesisCategoryLabels, evaluationKindLabels, evaluationRatingBadge, evaluationRatingLabels, priorityLabels } from "@/lib/labels";

const prioBadge = { HIGH: "badge-bad", MEDIUM: "badge-warn", LOW: "badge-plain" } as const;

export default function EvaluationDetailPage({ params }: { params: Promise<{ eid: string }> }) {
  const { eid } = use(params); const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Evaluation>(`/api/evaluations/${eid}`);
  const [edit, setEdit] = useState(false);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const writable = can.write && project.status === "ACTIVE" && data.status === "ACTIVE";
  const draft = data.evaluationStatus === "DRAFT";
  const block = (title: string, text: string | null, empty = "Não informado") => (
    <section className="panel"><h2>{title}</h2>{text ? <p className="prewrap" style={{ margin: 0 }}>{text}</p> : <p className="muted" style={{ margin: 0 }}>{empty}</p>}</section>);
  async function finalize() {
    const r = await confirm({ title: "Finalizar a avaliação?", confirmLabel: "Finalizar", message: "Depois de finalizada, a avaliação não pode mais ser alterada. Uma correção é feita registrando uma nova avaliação." });
    if (!r.ok) return;
    await run(() => api(`/api/evaluations/${eid}/finalize`, { method: "POST" }), "Avaliação finalizada."); reload();
  }
  async function toggle() {
    await run(() => api(`/api/evaluations/${eid}/${data!.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), data!.status === "ACTIVE" ? "Avaliação desativada." : "Avaliação reativada."); reload();
  }
  return (
    <div className="stack">
      <nav className="crumbs" aria-label="Voltar"><Link href={`/empreendimentos/${project.id}/avaliacoes`}>← Avaliações</Link></nav>
      <section className="panel">
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}><h2 style={{ margin: 0 }}>{data.title}</h2>
            <div className="meta"><span className="badge badge-plain">{evaluationKindLabels[data.kind]}</span><span>{fdate(data.evaluatedOn)}</span>{data.campaignRef && <span>{data.campaignRef}</span>}
              {draft ? <span className="badge badge-warn">Rascunho</span> : <span className="badge badge-ok">Finalizada em {new Date(data.finalizedAt!).toLocaleDateString("pt-BR")}</span>}
              {data.status !== "ACTIVE" && <StatusBadge status="INACTIVE" />}</div></div>
          <div className="actions">
            {writable && draft && <><button className="btn" onClick={() => setEdit(true)}>Editar</button><button className="btn btn-primary" disabled={busy} onClick={finalize}>Finalizar</button></>}
            {can.write && project.status === "ACTIVE" && <button className="btn" disabled={busy} onClick={toggle}>{data.status === "ACTIVE" ? "Desativar" : "Reativar"}</button>}
          </div>
        </div>
        <div style={{ marginTop: 12 }}><b>Conceito: </b>{data.rating ? <span className={`badge ${evaluationRatingBadge[data.rating]}`}>{evaluationRatingLabels[data.rating]}</span> : <span className="muted">a definir</span>}</div>
        {!draft && <div className="alert alert-info" style={{ marginTop: 12 }}>Avaliação finalizada: o conteúdo não pode mais ser alterado.</div>}
      </section>
      {block("Fundamentação", data.basis)}
      {data.kind === "USE" && block("Ocupação e uso observados", data.occupation)}
      <div className="cols">{block("Informações indisponíveis", data.unavailableInfo, "Nenhuma informada")}{block("Limitações da avaliação", data.limitations, "Nenhuma informada")}</div>
      {block("Conclusão", data.conclusion)}
      <section className="panel"><h2>Recomendações ({data.recommendations.length})</h2>
        {!data.recommendations.length ? <p className="muted">Nenhuma recomendação.</p> : (
          <ol style={{ margin: 0, paddingLeft: 20 }}>{data.recommendations.map((r) => <li key={r.id} style={{ padding: "4px 0" }}><span className={`badge ${prioBadge[r.priority]}`}>{priorityLabels[r.priority]}</span> {r.text}</li>)}</ol>)}
      </section>
      <section className="panel"><h2>Fontes consideradas</h2>
        <div className="cols">
          <div><h3>Documentos ({data.documents.length})</h3>{!data.documents.length ? <p className="muted">Nenhum.</p> : <ul className="rowlist">{data.documents.map((d) => <li key={d.id}><Link href={`/empreendimentos/${project.id}/documentos/${d.id}`}>{d.title}</Link></li>)}</ul>}</div>
          <div><h3>Anamnese ({data.anamnesis.length})</h3>{!data.anamnesis.length ? <p className="muted">Nenhum.</p> : <ul className="rowlist">{data.anamnesis.map((a) => <li key={a.id}><span>{a.title} <span className="muted">· {anamnesisCategoryLabels[a.category]}</span></span></li>)}</ul>}</div>
        </div>
      </section>
      <EvaluationModal projectId={project.id} state={edit ? { kind: data.kind, edit: data } : null} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />
    </div>
  );
}
