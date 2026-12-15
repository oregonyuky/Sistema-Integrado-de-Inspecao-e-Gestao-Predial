"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { CampaignModal } from "@/components/CampaignModal";
import { CampaignCharts } from "@/components/project-charts";
import { fdate } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, useCan, useFetch } from "@/ui/kit";
import { campaignRoleLabels, campaignStatusBadge, campaignStatusLabels, type CampaignStatusT } from "@/lib/field";

type Row = { id: string; code: string; title: string; plannedStart: string; plannedEnd: string; campaignStatus: CampaignStatusT; total: number; done: number; isMember: boolean; routeGeneratedAt: string | null; members: { userId: string; name: string; role: keyof typeof campaignRoleLabels }[] };

/** RF-032: campanhas de inspeção do empreendimento. */
export default function CampaignsPage() {
  const { project } = useProject(); const can = useCan(); const router = useRouter();
  const { data, error, loading, reload } = useFetch<Row[]>(`/api/projects/${project.id}/campaigns`);
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0, maxWidth: 760 }}>Cada campanha é uma ordem de inspeção: escopo, datas e equipe. O roteiro é gerado a partir das áreas e sistemas escolhidos, e a equipe registra tudo no app de campo, inclusive sem internet.</p>
        {can.write && project.status === "ACTIVE" && <button className="btn btn-primary" onClick={() => setOpen(true)}>Nova campanha</button>}
      </div>
      {!!data?.length && <CampaignCharts projectId={project.id} />}
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? (
        <Empty title="Nenhuma campanha">Crie uma campanha para gerar o roteiro de vistoria.</Empty>
      ) : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Campanha</th><th>Período previsto</th><th>Equipe</th><th>Situação</th><th>Cobertura</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{data.map((c) => (
            <tr key={c.id}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/campanhas/${c.id}`}><b>{c.title}</b></Link><div className="sub mono">{c.code}</div></td>
              <td data-label="Período">{fdate(c.plannedStart)} a {fdate(c.plannedEnd)}</td>
              <td data-label="Equipe">{c.members.map((m) => m.name + (m.role === "LEAD" ? " (coord.)" : "")).join(", ")}</td>
              <td data-label="Situação"><span className={`badge ${campaignStatusBadge[c.campaignStatus]}`}>{campaignStatusLabels[c.campaignStatus]}</span></td>
              <td data-label="Cobertura">{c.routeGeneratedAt ? <span>{c.done} de {c.total} itens</span> : <span className="muted">Roteiro não gerado</span>}</td>
              <td className="rowact">{(c.campaignStatus === "PLANNED" || c.campaignStatus === "IN_PROGRESS") && c.routeGeneratedAt && <a className="btn btn-quiet btn-sm" href={`/campo/${c.id}`}>Abrir no app de campo</a>}</td>
            </tr>))}</tbody>
        </table></div>)}
      <CampaignModal projectId={project.id} open={open} edit={null} onClose={() => setOpen(false)} onSaved={(id) => { setOpen(false); router.push(`/empreendimentos/${project.id}/campanhas/${id}`); }} />
    </div>
  );
}
