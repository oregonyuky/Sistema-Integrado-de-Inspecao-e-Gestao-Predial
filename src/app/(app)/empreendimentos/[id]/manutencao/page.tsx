"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate } from "@/components/doc-ui";
import { FormModal, type FormState } from "@/components/FormModal";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, StatusBadge, useCan, useFetch } from "@/ui/kit";

type Row = { id: string; publicCode: string; title: string; startDate: string; horizonMonths: number; status: "ACTIVE" | "INACTIVE"; activities: number; version: number | null; publishedAt: string | null; summary: { PLANNED: number; PENDING: number; OVERDUE: number; DONE: number } };

/** MOD-09: planos de manutenção do empreendimento. */
export default function MaintenancePlansPage() {
  const { project } = useProject(); const can = useCan(); const router = useRouter();
  const { data, error, loading, reload } = useFetch<Row[]>(`/api/projects/${project.id}/maintenance-plans`);
  const [st, setSt] = useState<FormState>(undefined);
  return (
    <div className="stack">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0, maxWidth: 780 }}>
          Atividades de manutenção por sistema ou componente, com tipo, periodicidade fundamentada, procedimento, forma de verificação, responsável, referências, recursos e custo.
          O calendário é gerado pela periodicidade. Cada execução é registrada com comprovação, e as revisões do plano ficam preservadas em versões.
        </p>
        {can.write && project.status === "ACTIVE" && <button className="btn btn-primary" onClick={() => setSt({ values: { title: "Plano de manutenção", description: "", startDate: new Date().toISOString().slice(0, 10), horizonMonths: "12" } })}>Novo plano</button>}
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum plano de manutenção">Crie o plano e cadastre as atividades.</Empty> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Plano</th><th>Período</th><th>Atividades</th><th>Versão</th><th>Controle</th></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.id}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/manutencao/${p.id}`}><b className="mono">{p.publicCode}</b> <b>{p.title}</b></Link>{p.status !== "ACTIVE" && <> <StatusBadge status={p.status} /></>}</td>
              <td data-label="Período">desde {fdate(p.startDate)} · {p.horizonMonths} meses</td>
              <td data-label="Atividades">{p.activities}</td>
              <td data-label="Versão">{p.version ? `v${p.version}` : <span className="muted">não publicada</span>}</td>
              <td data-label="Controle"><span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
                {p.summary.OVERDUE > 0 && <span className="badge badge-bad">{p.summary.OVERDUE} atrasada(s)</span>}
                {p.summary.PENDING > 0 && <span className="badge badge-warn">{p.summary.PENDING} pendente(s)</span>}
                <span className="badge badge-ok">{p.summary.DONE} realizada(s)</span><span className="badge badge-plain">{p.summary.PLANNED} prevista(s)</span></span></td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal title="Novo plano de manutenção" state={st} okMsg="Plano criado." onClose={() => setSt(undefined)} onSaved={() => setSt(undefined)}
        fields={[
          { name: "title", label: "Título", required: true, maxLength: 200 },
          { name: "startDate", label: "Início do calendário", kind: "date", required: true, span: 6 },
          { name: "horizonMonths", label: "Horizonte (meses)", required: true, span: 6, hint: "Período mostrado no calendário (1 a 120 meses)." },
          { name: "description", label: "Descrição", kind: "area", maxLength: 4000 },
        ]}
        submit={async (v) => { const r = await api<{ id: string }>(`/api/projects/${project.id}/maintenance-plans`, { body: v }); router.push(`/empreendimentos/${project.id}/manutencao/${r.id}`); }} />
    </div>
  );
}
