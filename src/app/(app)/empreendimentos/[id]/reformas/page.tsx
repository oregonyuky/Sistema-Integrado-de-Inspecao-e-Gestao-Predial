"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate } from "@/components/doc-ui";
import { FormModal, type FormState } from "@/components/FormModal";
import { brl } from "@/components/maintenance-ui";
import { renovationPhaseBadge, renovationPhaseLabels } from "@/lib/renovation";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, useCan, useFetch } from "@/ui/kit";

type Row = { id: string; publicCode: string; title: string; phase: keyof typeof renovationPhaseLabels; recommendations: number; progress: number; start: string | null; end: string | null; estimated: number; contracted: number };
type Src = { publicCode: string; recommendations: { id: string; publicCode: string; title: string }[] }[];

/** MOD-10: reformas do empreendimento. */
export default function RenovationsPage() {
  const { project } = useProject(); const can = useCan(); const router = useRouter();
  const { data, error, loading, reload } = useFetch<Row[]>(`/api/projects/${project.id}/renovations`);
  const src = useFetch<Src>(`/api/projects/${project.id}/action-sources`);
  const [st, setSt] = useState<FormState>(undefined);
  const recOpts = (src.data ?? []).flatMap((o) => o.recommendations.map((r) => [r.id, `${r.publicCode} ${r.title} (${o.publicCode})`] as [string, string]));
  return (
    <div className="stack">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0, maxWidth: 780 }}>
          Reformas motivadas pelas recomendações técnicas. Cada uma reúne escopo e limites, memorial, projetos, responsáveis com ART/RRT, comparação de propostas,
          cronograma, orçamento estimado e contratado, avanço físico com evidências e a entrega com aceite.
        </p>
        {can.write && project.status === "ACTIVE" && <button className="btn btn-primary" onClick={() => setSt({ values: { title: "", need: "", recommendationIds: [] } })}>Nova reforma</button>}
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma reforma">Registre uma necessidade de reforma ligada às recomendações.</Empty> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Reforma</th><th>Fase</th><th>Cronograma</th><th>Avanço físico</th><th>Orçamento</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/reformas/${r.id}`}><b className="mono">{r.publicCode}</b> <b>{r.title}</b></Link><div className="sub">{r.recommendations} recomendação(ões)</div></td>
              <td data-label="Fase"><span className={`badge ${renovationPhaseBadge[r.phase]}`}>{renovationPhaseLabels[r.phase]}</span></td>
              <td data-label="Cronograma">{r.start ? `${fdate(r.start)} a ${fdate(r.end)}` : <span className="muted">sem etapas</span>}</td>
              <td data-label="Avanço"><div className="covbar" style={{ maxWidth: 160 }}><span style={{ width: `${r.progress}%`, background: "var(--ok, #2f7d4f)" }} /></div><span className="sub">{String(r.progress).replace(".", ",")}%</span></td>
              <td data-label="Orçamento">{brl(r.estimated)} estimado<div className="sub">{brl(r.contracted)} contratado</div></td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal wide title="Nova reforma" state={st} okMsg="Reforma registrada." onClose={() => setSt(undefined)} onSaved={() => setSt(undefined)}
        fields={[
          { name: "title", label: "Reforma", required: true, maxLength: 200 },
          { name: "need", label: "Necessidade (por que reformar)", kind: "area", required: true, maxLength: 4000 },
          { name: "recommendationIds", label: "Recomendações técnicas que motivam a reforma", kind: "multi", options: recOpts },
        ]}
        submit={async (v) => { const r = await api<{ id: string }>(`/api/projects/${project.id}/renovations`, { body: v }); router.push(`/empreendimentos/${project.id}/reformas/${r.id}`); }} />
    </div>
  );
}
