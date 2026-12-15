"use client";
import Link from "next/link";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { FormModal, type FormState } from "@/components/FormModal";
import { fdt } from "@/components/field-ui";
import { Empty, ErrorBox, Loading, SelectField, TextField, useAction, useCan, useConfirm, useDebounced, useFetch } from "@/ui/kit";
import { causeStatusLabels, diagnosisOutcomeLabels, diagnosisStatusBadge, diagnosisStatusLabels, ncStatusLabels, riskBadge, riskLevelLabels } from "@/lib/occurrence";

type Row = {
  id: string; publicCode: string; title: string; status: string; campaign: { id: string; code: string; title: string }; component: { id: string; publicCode: string; name: string };
  manifestation: string | null; irregularityType: string | null; classifications: { id: string; name: string; kind: string; level: number | null }[];
  maxRisk: keyof typeof riskLevelLabels | null; causeStatus: keyof typeof causeStatusLabels | null;
  diagnosis: { status: keyof typeof diagnosisStatusLabels; outcome: keyof typeof diagnosisOutcomeLabels | null; pendingRevision: boolean } | null;
  openInvestigations: number; evidence: { photos: number; measurements: number; documents: number };
};
type Nc = {
  id: string; publicCode: string; title: string; description: string; normReference: string | null; ncStatus: keyof typeof ncStatusLabels; resolution: string | null; status: "ACTIVE" | "INACTIVE";
  document: { id: string; title: string } | null; requirement: { id: string; title: string } | null; campaign: { id: string; code: string } | null; normSection: { id: string; label: string } | null;
  documentId: string | null; requirementId: string | null; campaignId: string | null; normSectionId: string | null; createdBy: string | null; createdAt: string;
};
type Norm = { code: string; editions: { edition: string; sections: { id: string; ref: string; title: string }[] }[] };
const s = (x: string | null) => x ?? "";

/** MOD-05: ocorrências de campo do empreendimento (caracterização e diagnóstico) e, separadas, as não conformidades documentais. */
export default function OccurrencesPage() {
  const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const [q, setQ] = useState(""); const dq = useDebounced(q, 300);
  const [campaignId, setCampaignId] = useState(""); const [diagnosis, setDiagnosis] = useState(""); const [risk, setRisk] = useState(""); const [inv, setInv] = useState("");
  const campaigns = useFetch<{ id: string; code: string; title: string }[]>(`/api/projects/${project.id}/campaigns`);
  const { data, error, loading, reload } = useFetch<Row[]>(`/api/projects/${project.id}/occurrences${qs({ q: dq, campaignId, diagnosis, risk, investigation: inv })}`);
  const ncs = useFetch<Nc[]>(`/api/projects/${project.id}/nonconformities`);
  const docs = useFetch<{ items: { id: string; title: string }[] }>(`/api/projects/${project.id}/documents`);
  const reqs = useFetch<{ items: { id: string; title: string }[] }>(`/api/projects/${project.id}/document-requirements`);
  const norms = useFetch<Norm[]>("/api/norms?status=ACTIVE");
  const [nc, setNc] = useState<FormState>(undefined);
  const [resolve, setResolve] = useState<FormState>(undefined);
  const sections = (norms.data ?? []).flatMap((n) => n.editions.flatMap((e) => e.sections.map((x) => [x.id, `${n.code}:${e.edition} — ${x.ref} ${x.title}`] as [string, string])));
  const editable = can.write && project.status === "ACTIVE";
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Ocorrências registradas em campo, com caracterização, causa, riscos, evidências, investigação e diagnóstico. As não conformidades documentais ficam separadas, mais abaixo.</p>
      <div className="toolbar">
        <TextField label="Buscar" name="q" value={q} onChange={setQ} placeholder="OCR-…, título, componente" />
        <SelectField label="Campanha" name="campaignId" value={campaignId} onChange={setCampaignId} placeholder="Todas" options={(campaigns.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`])} />
        <SelectField label="Diagnóstico" name="diagnosis" value={diagnosis} onChange={setDiagnosis} placeholder="Todos" options={[["NONE", "Sem diagnóstico"], ["DRAFT", "Rascunho"], ["IN_REVIEW", "Em validação"], ["RETURNED", "Devolvido"], ["APPROVED", "Aprovado"]]} />
        <SelectField label="Risco" name="risk" value={risk} onChange={setRisk} placeholder="Todos" options={[["HIGH", "Alto"], ["MEDIUM", "Médio ou alto"]]} />
        <SelectField label="Investigação" name="inv" value={inv} onChange={setInv} placeholder="Todas" options={[["OPEN", "Com investigação pendente"]]} />
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? (
        <Empty title="Nenhuma ocorrência">As ocorrências são registradas no app de campo, dentro de uma campanha.</Empty>
      ) : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Ocorrência</th><th>Componente</th><th>Manifestação / tipo</th><th>Risco</th><th>Causa</th><th>Diagnóstico</th><th>Evidências</th></tr></thead>
          <tbody>{data.map((o) => (
            <tr key={o.id}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/ocorrencias/${o.id}`}><b className="mono">{o.publicCode}</b></Link> <b>{o.title}</b><div className="sub">{o.campaign.code}{o.openInvestigations ? ` · ${o.openInvestigations} investigação(ões) pendente(s)` : ""}</div></td>
              <td data-label="Componente">{o.component.name}<div className="sub mono">{o.component.publicCode}</div></td>
              <td data-label="Manifestação / tipo">{o.manifestation ?? <span className="muted">—</span>}{o.irregularityType && <div className="sub">{o.irregularityType}</div>}</td>
              <td data-label="Risco">{o.maxRisk ? <span className={`badge ${riskBadge[o.maxRisk]}`}>{riskLevelLabels[o.maxRisk]}</span> : <span className="muted">Não avaliado</span>}</td>
              <td data-label="Causa">{o.causeStatus ? causeStatusLabels[o.causeStatus] : <span className="muted">Não registrada</span>}</td>
              <td data-label="Diagnóstico">{o.diagnosis ? <><span className={`badge ${diagnosisStatusBadge[o.diagnosis.status]}`}>{diagnosisStatusLabels[o.diagnosis.status]}</span>{o.diagnosis.outcome && <div className="sub">{diagnosisOutcomeLabels[o.diagnosis.outcome]}</div>}{o.diagnosis.pendingRevision && <div className="sub">nova revisão em andamento</div>}</> : <span className="muted">—</span>}</td>
              <td data-label="Evidências"><span className="sub">{o.evidence.photos} fotos · {o.evidence.measurements} medidas · {o.evidence.documents} doc.</span></td>
            </tr>))}</tbody>
        </table></div>)}

      <section className="panel">
        <div className="sectionhead"><h2>Não conformidades documentais</h2>
          {editable && <button className="btn btn-sm btn-primary" onClick={() => setNc({ values: { title: "", description: "", documentId: "", requirementId: "", campaignId: "", normSectionId: "", normReference: "" } })}>Nova não conformidade</button>}</div>
        <p className="muted" style={{ marginTop: 0 }}>Irregularidades nos documentos (projeto ausente, ART faltando, manual desatualizado…). Ficam separadas das ocorrências observadas em campo.</p>
        {!ncs.data ? <Loading /> : !ncs.data.length ? <p className="muted">Nenhuma registrada.</p> : (
          <ul className="rowlist">{ncs.data.map((n) => (
            <li key={n.id} style={{ display: "block" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span><b className="mono">{n.publicCode}</b> <b>{n.title}</b> <span className={`badge ${n.ncStatus === "OPEN" ? "badge-warn" : "badge-ok"}`}>{ncStatusLabels[n.ncStatus]}</span></span>
                {editable && <span className="actions">
                  <button className="btn btn-quiet btn-sm" onClick={() => setNc({ id: n.id, values: { title: n.title, description: n.description, documentId: s(n.documentId), requirementId: s(n.requirementId), campaignId: s(n.campaignId), normSectionId: s(n.normSectionId), normReference: s(n.normReference) } })}>Editar</button>
                  {n.ncStatus === "OPEN" ? <button className="btn btn-quiet btn-sm" onClick={() => setResolve({ id: n.id, values: { resolution: "" } })}>Resolver</button>
                    : <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/nonconformities/${n.id}/reopen`, { method: "POST" }), "Reaberta."); ncs.reload(); }}>Reabrir</button>}
                  <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { const r = await confirm({ title: "Desativar esta não conformidade?", confirmLabel: "Desativar", danger: true, message: "Ela sai da lista, mas continua guardada." }); if (!r.ok) return; await run(() => api(`/api/nonconformities/${n.id}/deactivate`, { method: "POST" }), "Desativada."); ncs.reload(); }}>Desativar</button>
                </span>}
              </div>
              <div className="prewrap">{n.description}</div>
              <div className="sub">{[n.document && `Documento: ${n.document.title}`, n.requirement && `Checklist: ${n.requirement.title}`, n.campaign && `Campanha ${n.campaign.code}`, n.normSection?.label, n.normReference].filter(Boolean).join(" · ")}</div>
              {n.resolution && <div className="sub"><b>Resolução:</b> {n.resolution}</div>}
              <div className="who">Registrada por {n.createdBy ?? "—"} em {fdt(n.createdAt)}</div>
            </li>))}</ul>)}
      </section>

      <FormModal title={nc?.id ? "Editar não conformidade documental" : "Nova não conformidade documental"} state={nc} okMsg="Não conformidade salva." wide
        fields={[
          { name: "title", label: "Título", required: true, maxLength: 200 },
          { name: "description", label: "Descrição", kind: "area", required: true, maxLength: 4000 },
          { name: "documentId", label: "Documento", kind: "select", options: (docs.data?.items ?? []).map((d) => [d.id, d.title]), span: 6, hint: "Informe o documento ou o item do checklist." },
          { name: "requirementId", label: "Item do checklist", kind: "select", options: (reqs.data?.items ?? []).map((d) => [d.id, d.title]), span: 6 },
          { name: "campaignId", label: "Campanha", kind: "select", options: (campaigns.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`]), span: 6 },
          { name: "normSectionId", label: "Seção normativa", kind: "select", options: sections, span: 6 },
          { name: "normReference", label: "Referência normativa (texto)", maxLength: 500 },
        ]}
        onClose={() => setNc(undefined)} onSaved={() => { setNc(undefined); ncs.reload(); }}
        submit={(v, id) => (id ? api(`/api/nonconformities/${id}`, { method: "PUT", body: v }) : api(`/api/projects/${project.id}/nonconformities`, { body: v }))} />
      <FormModal title="Resolver não conformidade" state={resolve} okMsg="Não conformidade resolvida."
        fields={[{ name: "resolution", label: "Como foi resolvida", kind: "area", required: true, maxLength: 4000 }]}
        onClose={() => setResolve(undefined)} onSaved={() => { setResolve(undefined); ncs.reload(); }}
        submit={(v, id) => api(`/api/nonconformities/${id}/resolve`, { body: v })} />
    </div>
  );
}
