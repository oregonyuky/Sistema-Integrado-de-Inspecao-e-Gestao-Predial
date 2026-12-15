"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdt } from "@/components/field-ui";
import { FormModal, type FormState } from "@/components/FormModal";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, useCan, useFetch } from "@/ui/kit";

type Row = {
  id: string; publicCode: string; title: string; status: "ACTIVE" | "INACTIVE"; campaign: { id: string; code: string; title: string }; createdAt: string;
  current: { id: string; revision: number; issuedAt: string } | null; draft: { id: string; revision: number } | null; revisions: number;
};

/** MOD-08: laudos de inspeção predial do empreendimento (um por campanha, com revisões). */
export default function ReportsPage() {
  const { project } = useProject(); const can = useCan(); const router = useRouter();
  const { data, error, loading, reload } = useFetch<Row[]>(`/api/projects/${project.id}/reports`);
  const camps = useFetch<{ id: string; code: string; title: string }[]>(`/api/projects/${project.id}/campaigns`);
  const [st, setSt] = useState<FormState>(undefined);
  return (
    <div className="stack">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0, maxWidth: 780 }}>
          O laudo reúne os dados registrados no sistema: identificação, caracterização, metodologia, documentos, anamnese, escopo, ocorrências com prioridades
          validadas, recomendações e avaliações de manutenção e uso. O responsável técnico redige a conclusão e emite a revisão. A revisão emitida fica congelada e gera o PDF e o DOCX.
        </p>
        {can.write && project.status === "ACTIVE" && <button className="btn btn-primary" onClick={() => setSt({ values: { campaignId: "", title: `Laudo de inspeção predial — ${project.name}` } })}>Novo laudo</button>}
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum laudo">Crie o laudo a partir de uma campanha de inspeção.</Empty> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Laudo</th><th>Campanha</th><th>Revisão vigente</th><th>Em elaboração</th><th><span className="sr-only">Arquivos</span></th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/laudos/${r.id}`}><b className="mono">{r.publicCode}</b> <b>{r.title}</b></Link></td>
              <td data-label="Campanha">{r.campaign.code} {r.campaign.title}</td>
              <td data-label="Vigente">{r.current ? <><span className="badge badge-ok">Rev. {r.current.revision}</span> <span className="sub">emitida em {fdt(r.current.issuedAt)}</span></> : <span className="muted">Não emitido</span>}</td>
              <td data-label="Em elaboração">{r.draft ? <span className="badge badge-warn">Rev. {r.draft.revision}</span> : <span className="muted">—</span>}</td>
              <td className="rowact">{r.current && <><a className="btn btn-sm btn-quiet" href={`/api/report-revisions/${r.current.id}/export?format=pdf`}>PDF</a><a className="btn btn-sm btn-quiet" href={`/api/report-revisions/${r.current.id}/export?format=docx`}>DOCX</a></>}</td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal title="Novo laudo" state={st} okMsg="Laudo criado." onClose={() => setSt(undefined)} onSaved={() => setSt(undefined)}
        fields={[
          { name: "campaignId", label: "Campanha de inspeção", kind: "select", required: true, options: (camps.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`] as [string, string]) },
          { name: "title", label: "Título", required: true, maxLength: 300 },
        ]}
        submit={async (v) => { const r = await api<{ id: string }>(`/api/projects/${project.id}/reports`, { body: v }); router.push(`/empreendimentos/${project.id}/laudos/${r.id}`); }} />
    </div>
  );
}
