"use client";
import Link from "next/link";
import { useState } from "react";
import { fdt } from "@/components/field-ui";
import { PublicationControl, publicationStateBadge, publicationStateLabels } from "@/components/PublicationControl";
import { Empty, ErrorBox, Loading, SelectField, opts, useFetch } from "@/ui/kit";

const entityLabels = { OCCURRENCE: "Ocorrência", PHOTO: "Foto", ACTION: "Ação do plano", REPORT_REVISION: "Laudo emitido" } as const;
type P = { id: string; entityType: keyof typeof entityLabels; entityId: string; state: keyof typeof publicationStateLabels; project: string; label: string; link: string | null; requestNote: string | null; requestedBy: string | null; requestedAt: string; decidedBy: string | null; decidedAt: string | null; decisionNote: string | null; withdrawReason: string | null };

/** MOD-14 — RF-157: fila de aprovação e histórico das publicações ao cliente. */
export default function PublicationsPage() {
  const [state, setState] = useState("REQUESTED");
  const { data, error, loading, reload } = useFetch<P[]>(`/api/publications?state=${state}`);
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Publicações ao cliente</h1><p className="meta">Nada chega ao portal do cliente sem aprovação. Quem pediu a publicação não pode aprová-la; o administrador pode, e isso fica registrado. A retirada exige motivo.</p></div></div>
      <div className="grid"><div className="c4"><SelectField label="Situação" name="state" value={state} onChange={setState} options={[...opts(publicationStateLabels), ["ANY", "Todas"]] as [string, string][]} /></div></div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nada nesta situação" /> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Item</th><th>Empreendimento</th><th>Pedido</th><th>Decisão</th><th>Situação</th></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.id}>
              <td className="first"><span className="badge badge-plain">{entityLabels[p.entityType]}</span> {p.link ? <Link href={p.link}>{p.label}</Link> : p.label}</td>
              <td data-label="Empreendimento">{p.project}</td>
              <td data-label="Pedido">{p.requestedBy}<div className="sub">{fdt(p.requestedAt)}</div>{p.requestNote && <div className="sub">{p.requestNote}</div>}</td>
              <td data-label="Decisão">{p.decidedBy ? <>{p.decidedBy}<div className="sub">{fdt(p.decidedAt)}</div>{(p.decisionNote || p.withdrawReason) && <div className="sub">{p.decisionNote ?? p.withdrawReason}</div>}</> : "—"}</td>
              <td data-label="Situação">{p.state === "REQUESTED" || p.state === "PUBLISHED" ? <PublicationControl type={p.entityType} id={p.entityId} compact /> : <span className={`badge ${publicationStateBadge[p.state]}`}>{publicationStateLabels[p.state]}</span>}</td>
            </tr>))}</tbody>
        </table></div>)}
    </div>
  );
}
