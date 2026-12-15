"use client";
import Link from "next/link";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdt } from "@/components/field-ui";
import { CommentsPanel } from "@/components/CommentsPanel";
import { FormModal, type FormState } from "@/components/FormModal";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, useCan, useFetch } from "@/ui/kit";

type Q = { id: string; publicCode: string; title: string; description: string; locationText: string | null; hasFile: boolean; fileName: string | null; status: "RECEIVED" | "ACCEPTED" | "LINKED" | "DISMISSED"; triageNote: string | null; triagedBy: string | null; triagedAt: string | null; linkedOccurrence: { id: string; publicCode: string; title: string } | null; createdBy: string | null; createdAt: string };
const reqStatus = { RECEIVED: "Aguardando triagem", ACCEPTED: "Aceita para vistoria", LINKED: "Ligada a ocorrência", DISMISSED: "Encerrada" } as const;

/** MOD-13 — RF-148/149: triagem técnica das solicitações do cliente e mensagens do portal. */
export default function RequestsTriagePage() {
  const { project } = useProject(); const can = useCan();
  const { data, error, loading, reload } = useFetch<Q[]>(`/api/portal/projects/${project.id}/requests`);
  const occs = useFetch<{ id: string; publicCode: string; title: string }[]>(`/api/projects/${project.id}/occurrences`);
  const [st, setSt] = useState<FormState>(undefined); const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="stack">
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0, maxWidth: 760 }}>Solicitações enviadas pelo cliente no portal. Cada uma passa por triagem técnica: aceitar para vistoria, ligar a uma ocorrência já registrada ou encerrar, sempre com resposta ao cliente. Nenhuma vira ocorrência validada sozinha.</p>
        <Link className="btn" href={`/portal/${project.id}`}>Ver o portal como o cliente</Link>
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma solicitação do cliente" /> : (
        <ul className="rowlist">{data.map((q) => (
          <li key={q.id} style={{ display: "block" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span><b className="mono">{q.publicCode}</b> <b>{q.title}</b> <span className={`badge ${q.status === "RECEIVED" ? "badge-warn" : q.status === "DISMISSED" ? "badge-off" : "badge-ok"}`}>{reqStatus[q.status]}</span></span>
              <span className="actions">{can.write && q.status === "RECEIVED" && <button className="btn btn-sm btn-primary" onClick={() => setSt({ id: q.id, values: { decision: "ACCEPTED", note: "", occurrenceId: "" } })}>Fazer triagem</button>}
                <button className="btn btn-sm btn-quiet" onClick={() => setOpen(open === q.id ? null : q.id)}>{open === q.id ? "Fechar conversa" : "Conversa"}</button></span>
            </div>
            <div className="prewrap">{q.description}</div>
            {q.locationText && <div className="sub">Local informado: {q.locationText}</div>}
            {q.hasFile && <div className="sub">📎 <a href={`/api/portal/requests/${q.id}/file`}>{q.fileName}</a></div>}
            {q.triageNote && <div className="sub"><b>Triagem ({q.triagedBy}, {fdt(q.triagedAt)}):</b> {q.triageNote}{q.linkedOccurrence && <> — <Link href={`/empreendimentos/${project.id}/ocorrencias/${q.linkedOccurrence.id}`}>{q.linkedOccurrence.publicCode} {q.linkedOccurrence.title}</Link></>}</div>}
            <div className="who">por {q.createdBy} em {fdt(q.createdAt)}</div>
            {open === q.id && <div style={{ marginTop: 8 }}><CommentsPanel type="REQUEST" id={q.id} title="Conversa sobre a solicitação" canPost={can.write} /></div>}
          </li>))}</ul>)}
      <CommentsPanel type="PROJECT" id={project.id} title="Mensagens gerais do portal" canPost={can.write} />
      <FormModal title="Triagem da solicitação" state={st} okMsg="Triagem registrada e cliente avisado." onClose={() => setSt(undefined)} onSaved={() => { setSt(undefined); reload(); }}
        fields={[
          { name: "decision", label: "Decisão", kind: "select", required: true, options: [["ACCEPTED", "Aceitar para vistoria"], ["LINKED", "Ligar a uma ocorrência existente"], ["DISMISSED", "Encerrar (não procede ou fora do escopo)"]] },
          { name: "occurrenceId", label: "Ocorrência (quando ligar)", kind: "select", options: (occs.data ?? []).map((o) => [o.id, `${o.publicCode} ${o.title}`]) },
          { name: "note", label: "Resposta ao cliente", kind: "area", required: true, maxLength: 2000 },
        ]}
        submit={(v, id) => api(`/api/portal/requests/${id}/triage`, { body: v })} />
    </div>
  );
}
