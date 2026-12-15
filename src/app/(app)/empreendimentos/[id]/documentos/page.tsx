"use client";
import Link from "next/link";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { DocumentCharts } from "@/components/project-charts";
import { FormModal, type FormState } from "@/components/FormModal";
import { DocumentModal, RequirementStatusModal, type DocTypeOpt } from "@/components/DocumentModals";
import { ValidityBadge, fdate, type Validity } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, SelectField, TextField, opts, useAction, useCan, useConfirm, useDebounced, useFetch, useToast } from "@/ui/kit";
import {
  analysisResultBadge, analysisResultLabels, documentCategoryLabels, requestStatusBadge, requestStatusLabels, validityLabels,
} from "@/lib/labels";

type Req = {
  id: string; title: string; description: string | null; mandatory: boolean; notes: string | null; status: "ACTIVE" | "INACTIVE";
  documentType: { id: string; name: string; category: keyof typeof documentCategoryLabels };
  requestStatus: keyof typeof requestStatusLabels; requestedAt: string | null; requestedFrom: string | null; dueDate: string | null; receivedAt: string | null;
  unavailableReason: string | null; overdue: boolean; documents: { id: string; title: string }[];
};
type ReqRes = { items: Req[]; summary: { total: number; PENDING: number; REQUESTED: number; RECEIVED: number; UNAVAILABLE: number; overdue: number } };
type Doc = {
  id: string; title: string; documentNumber: string | null; expiryDate: string | null; status: string;
  documentType: { id: string; name: string; category: keyof typeof documentCategoryLabels }; validity: Validity;
  currentVersion: { versionNumber: number; url: string; fileName: string } | null; latestAnalysis: { result: keyof typeof analysisResultLabels } | null;
  links: { id: string }[]; requirement: { id: string; title: string } | null;
};
type DocRes = { items: Doc[]; summary: { total: number; EXPIRED: number; EXPIRING: number; MISSING: number } };
export default function DocumentsPage() {
  const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const toast = useToast(); const { busy, run } = useAction();
  const editable = can.write && project.status === "ACTIVE";
  const types = useFetch<DocTypeOpt[]>("/api/document-types");
  const reqs = useFetch<ReqRes>(`/api/projects/${project.id}/document-requirements`);
  const allDocs = useFetch<DocRes>(`/api/projects/${project.id}/documents`);
  const validityCount = { VALID: 0, EXPIRING: 0, EXPIRED: 0, MISSING: 0, NONE: 0 };
  for (const d of allDocs.data?.items ?? []) if (d.status === "ACTIVE") validityCount[d.validity.state as keyof typeof validityCount]++;
  const [q, setQ] = useState(""); const dq = useDebounced(q); const [category, setCategory] = useState(""); const [validity, setValidity] = useState(""); const [showInactive, setShowInactive] = useState(false);
  const docs = useFetch<DocRes>(`/api/projects/${project.id}/documents${qs({ q: dq, category, validity, status: showInactive ? "ALL" : undefined })}`);
  const [reqModal, setReqModal] = useState<FormState>(undefined);
  const [statusItem, setStatusItem] = useState<Req | null>(null);
  const [upload, setUpload] = useState<{ requirementId?: string; documentTypeId?: string; title?: string } | null | undefined>(undefined);
  const reloadAll = () => { reqs.reload(); docs.reload(); };

  async function applyDefaults() {
    const r = await run(() => api<{ added: number }>(`/api/projects/${project.id}/document-requirements/defaults`, { method: "POST" }));
    if (r) { toast.ok(r.added ? `${r.added} documento(s) adicionado(s) ao checklist.` : "O checklist já tem todos os documentos padrão."); reqs.reload(); }
  }
  async function toggleReq(r: Req) {
    if (r.status === "ACTIVE") {
      const c = await confirm({ title: `Remover “${r.title}” do checklist?`, danger: true, confirmLabel: "Remover", message: "O item sai do checklist, mas continua guardado com o histórico de solicitações. Documentos já enviados não são afetados." });
      if (!c.ok) return;
    }
    await run(() => api(`/api/document-requirements/${r.id}/${r.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), r.status === "ACTIVE" ? "Item removido do checklist." : "Item reativado.");
    reqs.reload();
  }
  const typeOpts: [string, string][] = (types.data ?? []).filter((t) => t.status === "ACTIVE").map((t) => [t.id, `${documentCategoryLabels[t.category]} — ${t.name}`]);
  const sm = reqs.data?.summary; const ds = docs.data?.summary;

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Documentos aplicáveis à inspeção: o que foi pedido, o que chegou, o que falta e o que vence. Cada documento guarda todas as suas versões.</p>
      {sm && ds && <dl className="stats" aria-label="Resumo documental">
        <div><dt>No checklist</dt><dd>{sm.total}</dd></div>
        <div><dt>Pendentes</dt><dd className={sm.PENDING ? "warn" : undefined}>{sm.PENDING}</dd></div>
        <div><dt>Solicitados</dt><dd>{sm.REQUESTED}{sm.overdue > 0 && <small className="badge badge-bad" style={{ marginLeft: 6, fontSize: "0.7rem" }}>{sm.overdue} atrasado(s)</small>}</dd></div>
        <div><dt>Recebidos</dt><dd className="ok">{sm.RECEIVED}</dd></div>
        <div><dt>Indisponíveis</dt><dd>{sm.UNAVAILABLE}</dd></div>
        <div><dt>Vencidos</dt><dd className={ds.EXPIRED ? "bad" : undefined}>{ds.EXPIRED}</dd></div>
        <div><dt>A vencer (30 dias)</dt><dd className={ds.EXPIRING ? "warn" : undefined}>{ds.EXPIRING}</dd></div>
      </dl>}
      {reqs.data && allDocs.data && <DocumentCharts req={reqs.data.summary} validity={validityCount} />}

      <section className="panel">
        <div className="sectionhead"><h2>Checklist documental</h2>
          {editable && <div className="actions"><button className="btn btn-sm" disabled={busy} onClick={applyDefaults}>Adicionar documentos padrão</button>
            <button className="btn btn-sm btn-primary" onClick={() => setReqModal({ values: { documentTypeId: "", title: "", description: "", mandatory: true, dueDate: "", notes: "" } })}>Novo item</button></div>}</div>
        {reqs.error ? <ErrorBox error={reqs.error} onRetry={reqs.reload} /> : !reqs.data ? <Loading /> : !reqs.data.items.length ? (
          <Empty title="Checklist vazio">{editable ? <>Use <b>Adicionar documentos padrão</b> para começar com os documentos usuais (projetos, manual, AVCB…) e ajuste depois.</> : "Nenhum documento listado."}</Empty>
        ) : (
          <div className="tablewrap"><table className="t stack">
            <thead><tr><th>Documento</th><th>Situação</th><th>Arquivos</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{reqs.data.items.map((r) => (
              <tr key={r.id}>
                <td className="first"><b>{r.title}</b>{!r.mandatory && <span className="badge badge-plain" style={{ marginLeft: 6 }}>opcional</span>}
                  <div className="sub">{documentCategoryLabels[r.documentType.category]} · {r.documentType.name}</div>{r.notes && <div className="sub muted">{r.notes}</div>}</td>
                <td data-label="Situação"><div><span className={`badge ${requestStatusBadge[r.requestStatus]}`}>{requestStatusLabels[r.requestStatus]}</span>{r.overdue && <span className="badge badge-bad" style={{ marginLeft: 4 }}>prazo vencido</span>}
                  <div className="sub muted">
                    {r.requestStatus === "REQUESTED" && <>em {fdate(r.requestedAt)}{r.requestedFrom ? ` a ${r.requestedFrom}` : ""}{r.dueDate ? ` · prazo ${fdate(r.dueDate)}` : ""}</>}
                    {r.requestStatus === "RECEIVED" && <>em {fdate(r.receivedAt)}</>}
                    {r.requestStatus === "UNAVAILABLE" && r.unavailableReason}
                  </div></div></td>
                <td data-label="Arquivos">{r.documents.length ? <div>{r.documents.map((d) => <div key={d.id}><Link href={`/empreendimentos/${project.id}/documentos/${d.id}`}>{d.title}</Link></div>)}</div> : <span className="muted">—</span>}</td>
                <td className="rowact">{editable && <>
                  <button className="btn btn-quiet btn-sm" onClick={() => setStatusItem(r)}>Situação</button>
                  <button className="btn btn-quiet btn-sm" onClick={() => setUpload({ requirementId: r.id, documentTypeId: r.documentType.id, title: r.title })}>Enviar arquivo</button>
                  <button className="btn btn-quiet btn-sm" onClick={() => setReqModal({ id: r.id, values: { documentTypeId: r.documentType.id, title: r.title, description: r.description ?? "", mandatory: r.mandatory, dueDate: r.dueDate ?? "", notes: r.notes ?? "" } })}>Editar</button>
                  <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => toggleReq(r)}>Remover</button></>}</td>
              </tr>))}</tbody>
          </table></div>)}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Documentos do empreendimento</h2>{editable && <button className="btn btn-sm btn-primary" onClick={() => setUpload(null)}>Enviar documento</button>}</div>
        <div className="toolbar">
          <TextField label="Buscar" name="q" value={q} onChange={setQ} placeholder="Título, número ou emissor" />
          <SelectField label="Classe" name="category" value={category} onChange={setCategory} options={opts(documentCategoryLabels)} placeholder="Todas" />
          <SelectField label="Validade" name="validity" value={validity} onChange={setValidity} options={opts(validityLabels)} placeholder="Todas" />
          <label className="checkline"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar inativos</label>
        </div>
        {docs.error ? <ErrorBox error={docs.error} onRetry={docs.reload} /> : !docs.data ? <Loading /> : !docs.data.items.length ? <Empty title="Nenhum documento">{editable ? "Envie o primeiro documento (PDF, imagem ou planilha)." : "Nada encontrado."}</Empty> : (
          <div className="tablewrap"><table className="t stack">
            <thead><tr><th>Documento</th><th>Classe</th><th>Validade</th><th>Versão</th><th>Análise</th></tr></thead>
            <tbody>{docs.data.items.map((d) => (
              <tr key={d.id} style={d.status !== "ACTIVE" ? { opacity: 0.65 } : undefined}>
                <td className="first"><Link href={`/empreendimentos/${project.id}/documentos/${d.id}`}><b>{d.title}</b></Link>
                  <div className="sub">{d.documentType.name}{d.documentNumber ? ` · nº ${d.documentNumber}` : ""}{d.links.length ? ` · ${d.links.length} vínculo(s)` : ""}{d.status !== "ACTIVE" ? " · inativo" : ""}</div></td>
                <td data-label="Classe">{documentCategoryLabels[d.documentType.category]}</td>
                <td data-label="Validade"><ValidityBadge v={d.validity} expiry={d.expiryDate} /></td>
                <td data-label="Versão">{d.currentVersion ? <a href={d.currentVersion.url} title={`Baixar ${d.currentVersion.fileName}`}>v{d.currentVersion.versionNumber} ↓</a> : "—"}</td>
                <td data-label="Análise">{d.latestAnalysis ? <span className={`badge ${analysisResultBadge[d.latestAnalysis.result]}`}>{analysisResultLabels[d.latestAnalysis.result]}</span> : <span className="muted">Não analisado</span>}</td>
              </tr>))}</tbody>
          </table></div>)}
      </section>

      <FormModal title={reqModal?.id ? "Editar item do checklist" : "Novo item do checklist"} state={reqModal} okMsg="Item salvo."
        fields={[
          { name: "documentTypeId", label: "Tipo de documento", kind: "select", required: true, options: typeOpts, span: 6 },
          { name: "title", label: "Nome no checklist", maxLength: 200, span: 6, hint: "Em branco = nome do tipo." },
          { name: "dueDate", label: "Prazo", kind: "date", span: 6 },
          { name: "mandatory", label: "Documento obrigatório para a inspeção", kind: "check", span: 6 },
          { name: "description", label: "Descrição", kind: "area", maxLength: 2000 },
          { name: "notes", label: "Observações", kind: "area", maxLength: 2000 },
        ]}
        onClose={() => setReqModal(undefined)} onSaved={() => { setReqModal(undefined); reqs.reload(); }}
        submit={(v, id) => (id ? api(`/api/document-requirements/${id}`, { method: "PUT", body: v }) : api(`/api/projects/${project.id}/document-requirements`, { body: v }))} />
      <RequirementStatusModal item={statusItem} onClose={() => setStatusItem(null)} onSaved={() => { setStatusItem(null); reqs.reload(); }} />
      <DocumentModal projectId={project.id} open={upload !== undefined} doc={null} preset={upload} types={types.data ?? []} requirements={reqs.data?.items ?? []}
        onClose={() => setUpload(undefined)} onSaved={() => { setUpload(undefined); reloadAll(); }} />
    </div>
  );
}
