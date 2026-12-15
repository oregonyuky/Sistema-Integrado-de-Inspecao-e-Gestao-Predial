"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { EvaluationModal, type Evaluation } from "@/components/EvaluationModal";
import { fdate } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, SelectField, opts, useCan, useFetch } from "@/ui/kit";
import { evaluationKindLabels, evaluationRatingBadge, evaluationRatingLabels } from "@/lib/labels";

/** RF-170/171: avaliações da manutenção existente e do uso da edificação. */
export default function EvaluationsPage() {
  const { project } = useProject(); const can = useCan(); const router = useRouter();
  const editable = can.write && project.status === "ACTIVE";
  const [kind, setKind] = useState(""); const [inactive, setInactive] = useState(false);
  const { data, error, loading, reload } = useFetch<Evaluation[]>(`/api/projects/${project.id}/evaluations${qs({ kind, status: inactive ? "ALL" : undefined })}`);
  const [modal, setModal] = useState<{ kind: Evaluation["kind"]; edit: Evaluation | null } | null>(null);
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Avaliação fundamentada da manutenção existente e do uso da edificação, com as informações indisponíveis, as limitações, a conclusão e as recomendações. Ela se apoia nos documentos analisados e na anamnese.</p>
      <div className="toolbar">
        <SelectField label="Tipo" name="kind" value={kind} onChange={setKind} options={opts(evaluationKindLabels)} placeholder="Todas" />
        <label className="checkline"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativas</label>
        {editable && <><button className="btn btn-primary" onClick={() => setModal({ kind: "MAINTENANCE", edit: null })}>Nova avaliação da manutenção</button>
          <button className="btn btn-primary" onClick={() => setModal({ kind: "USE", edit: null })}>Nova avaliação do uso</button></>}
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? (
        <Empty title="Nenhuma avaliação">{editable ? "Comece pela avaliação da manutenção ou do uso. Dá para salvar como rascunho e completar depois." : "Nada registrado."}</Empty>
      ) : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Avaliação</th><th>Conceito</th><th>Situação</th><th>Recomendações</th></tr></thead>
          <tbody>{data.map((e) => (
            <tr key={e.id} style={e.status !== "ACTIVE" ? { opacity: 0.65 } : undefined}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/avaliacoes/${e.id}`}><b>{e.title}</b></Link>
                <div className="sub">{evaluationKindLabels[e.kind]} · {fdate(e.evaluatedOn)}{e.campaignRef ? ` · ${e.campaignRef}` : ""}{e.status !== "ACTIVE" ? " · inativa" : ""}</div></td>
              <td data-label="Conceito">{e.rating ? <span className={`badge ${evaluationRatingBadge[e.rating]}`}>{evaluationRatingLabels[e.rating]}</span> : <span className="muted">A definir</span>}</td>
              <td data-label="Situação">{e.evaluationStatus === "FINAL" ? <span className="badge badge-ok">Finalizada</span> : <span className="badge badge-warn">Rascunho</span>}</td>
              <td data-label="Recomendações">{e.recommendations.length}</td>
            </tr>))}</tbody>
        </table></div>)}
      <EvaluationModal projectId={project.id} state={modal} onClose={() => setModal(null)} onSaved={(id) => { setModal(null); router.push(`/empreendimentos/${project.id}/avaliacoes/${id}`); }} />
    </div>
  );
}
