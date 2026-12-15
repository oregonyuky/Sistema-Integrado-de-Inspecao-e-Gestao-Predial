"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useProject } from "@/components/ProjectContext";
import { fdate } from "@/components/doc-ui";
import { fdt } from "@/components/field-ui";
import { brl, type Activity } from "@/components/maintenance-ui";
import { maintenanceTypeLabels, revisionSourceLabels } from "@/lib/maintenance";
import { ErrorBox, Loading, useFetch } from "@/ui/kit";

type Rev = { id: string; version: number; source: keyof typeof revisionSourceLabels; reason: string; sha256: string; at: string; snapshot: { plan: { publicCode: string; title: string; startDate: string; horizonMonths: number }; activities: Activity[] } };

/** RF-114: versão publicada do plano (somente leitura). */
export default function PlanVersionPage() {
  const { project } = useProject(); const { pid, rvid } = useParams<{ pid: string; rvid: string }>();
  const { data: r, error } = useFetch<Rev>(`/api/maintenance-plan-revisions/${rvid}`);
  if (error) return <ErrorBox error={error} />;
  if (!r) return <Loading />;
  return (
    <div className="stack">
      <div>
        <Link href={`/empreendimentos/${project.id}/manutencao/${pid}`} className="sub">← Plano de manutenção</Link>
        <h2 style={{ margin: "4px 0" }}>{r.snapshot.plan.publicCode} {r.snapshot.plan.title} — versão {r.version}</h2>
        <div className="sub">{revisionSourceLabels[r.source]} · publicada em {fdt(r.at)} · <span className="mono">SHA-256 {r.sha256}</span></div>
        <p>{r.reason}</p>
      </div>
      <div className="tablewrap"><table className="t stack">
        <thead><tr><th>Atividade</th><th>Tipo</th><th>Alvo</th><th>Periodicidade</th><th>Procedimento / verificação</th><th>Responsável</th><th>Custo</th></tr></thead>
        <tbody>{r.snapshot.activities.map((a) => (
          <tr key={a.id}>
            <td className="first"><b className="mono">{a.publicCode}</b> {a.title}<div className="sub">desde {fdate(a.firstDueDate)}</div></td>
            <td data-label="Tipo">{maintenanceTypeLabels[a.maintenanceType]}</td>
            <td data-label="Alvo">{a.system ? a.system.name : `${a.component?.publicCode} ${a.component?.name}`}</td>
            <td data-label="Periodicidade">{a.frequency}<div className="sub">{a.periodicityBasis}</div></td>
            <td data-label="Procedimento">{a.procedure}<div className="sub">Verificação: {a.verification}</div></td>
            <td data-label="Responsável">{a.responsible.name}</td>
            <td data-label="Custo">{brl(a.estimatedCost)}</td>
          </tr>))}</tbody>
      </table></div>
    </div>
  );
}
