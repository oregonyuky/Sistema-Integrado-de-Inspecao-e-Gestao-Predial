"use client";
import Link from "next/link";
import { use, useRef, useState } from "react";
import { api, ApiError } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { FormModal, type FormState } from "@/components/FormModal";
import { DocumentModal, ACCEPT, type DocTypeOpt, type DocEdit } from "@/components/DocumentModals";
import { ValidityBadge, fdate, fsize, type Validity } from "@/components/doc-ui";
import { ErrorBox, Loading, SelectField, StatusBadge, TextField, opts, useAction, useCan, useConfirm, useFetch, useToast } from "@/ui/kit";
import { analysisResultBadge, analysisResultLabels, documentCategoryLabels } from "@/lib/labels";
import { todayISO } from "@/lib/dates";

type Version = { id: string; versionNumber: number; fileName: string; mimeType: string; sizeBytes: number; sha256: string; changeNote: string | null; createdAt: string; url: string };
type Analysis = { id: string; result: keyof typeof analysisResultLabels; summary: string; reservations: string | null; analyzedOn: string; analystName: string | null; versionNumber: number | null; status: string; voidReason: string | null };
type Doc = DocEdit & {
  projectId: string; status: "ACTIVE" | "INACTIVE"; validity: Validity;
  documentType: { id: string; name: string; category: keyof typeof documentCategoryLabels; requiresExpiry: boolean };
  versions: Version[]; currentVersion: Version | null; analyses: Analysis[]; latestAnalysis: Analysis | null;
  links: { id: string; system: { id: string; code: string; name: string } | null; component: { id: string; publicCode: string; name: string; status: string } | null }[];
};
type ReqLite = { id: string; title: string; documentType: { id: string }; status: string };

export default function DocumentDetailPage({ params }: { params: Promise<{ did: string }> }) {
  const { did } = use(params); const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const toast = useToast(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Doc>(`/api/documents/${did}`);
  const types = useFetch<DocTypeOpt[]>("/api/document-types");
  const reqs = useFetch<{ items: ReqLite[] }>(`/api/projects/${project.id}/document-requirements`);
  const systems = useFetch<{ systemId: string; name: string; selected: boolean }[]>(`/api/projects/${project.id}/systems`);
  const comps = useFetch<{ items: { id: string; publicCode: string; name: string }[] }>(`/api/projects/${project.id}/components?pageSize=100`);
  const [edit, setEdit] = useState(false);
  const [anModal, setAnModal] = useState<FormState>(undefined);
  const fileRef = useRef<HTMLInputElement>(null); const [note, setNote] = useState(""); const [sending, setSending] = useState(false);
  const [linkSys, setLinkSys] = useState(""); const [linkComp, setLinkComp] = useState("");
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const editable = can.write && project.status === "ACTIVE" && data.status === "ACTIVE";
  const row = (k: string, v: React.ReactNode) => <><dt>{k}</dt><dd>{v || <span className="muted">Não informado</span>}</dd></>;

  async function newVersion() {
    const f = fileRef.current?.files?.[0]; if (!f) return toast.bad("Escolha o arquivo da nova versão.");
    const fd = new FormData(); fd.append("file", f); fd.append("changeNote", note);
    setSending(true);
    try { await api(`/api/documents/${did}/versions`, { form: fd }); toast.ok("Nova versão enviada. As anteriores continuam guardadas."); setNote(""); if (fileRef.current) fileRef.current.value = ""; reload(); }
    catch (x) { toast.bad(x instanceof ApiError ? x.message : "Não foi possível enviar."); }
    setSending(false);
  }
  async function addLink(body: Record<string, string>) { await run(() => api(`/api/documents/${did}/links`, { body }), "Vínculo adicionado."); setLinkSys(""); setLinkComp(""); reload(); }
  async function removeLink(id: string) { await run(() => api(`/api/document-links/${id}`, { method: "DELETE" }), "Vínculo removido."); reload(); }
  async function voidAn(a: Analysis) {
    const r = await confirm({ title: "Anular esta análise?", danger: true, confirmLabel: "Anular", reasonLabel: "Motivo da anulação", message: "A análise continua visível no histórico, marcada como anulada. Para corrigir, registre uma nova análise." });
    if (!r.ok) return;
    await run(() => api(`/api/document-analyses/${a.id}/void`, { body: { reason: r.reason } }), "Análise anulada."); reload();
  }
  async function toggle() {
    if (data!.status === "ACTIVE") {
      const r = await confirm({ title: `Desativar “${data!.title}”?`, danger: true, confirmLabel: "Desativar", message: "O documento sai das listas, mas todas as versões, análises e vínculos continuam guardados." });
      if (!r.ok) return;
    }
    await run(() => api(`/api/documents/${did}/${data!.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), data!.status === "ACTIVE" ? "Documento desativado." : "Documento reativado."); reload();
  }
  const linkedSys = new Set(data.links.map((l) => l.system?.id)); const linkedComp = new Set(data.links.map((l) => l.component?.id));

  return (
    <div className="stack">
      <nav className="crumbs" aria-label="Voltar"><Link href={`/empreendimentos/${project.id}/documentos`}>← Documentos</Link></nav>
      <section className="panel">
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}><h2 style={{ margin: 0 }}>{data.title}</h2>
            <div className="meta"><span className="badge badge-plain">{documentCategoryLabels[data.documentType.category]}</span><span>{data.documentType.name}</span><StatusBadge status={data.status} /></div></div>
          <div className="actions">{data.currentVersion && <a className="btn" href={data.currentVersion.url}>Baixar versão atual (v{data.currentVersion.versionNumber})</a>}
            {editable && <button className="btn btn-primary" onClick={() => setEdit(true)}>Editar dados</button>}
            {can.write && project.status === "ACTIVE" && <button className="btn" disabled={busy} onClick={toggle}>{data.status === "ACTIVE" ? "Desativar" : "Reativar"}</button>}</div>
        </div>
        <dl className="kv" style={{ marginTop: 14 }}>
          {row("Validade", <ValidityBadge v={data.validity} expiry={data.expiryDate} />)}
          {row("Número", data.documentNumber)}{row("Emitido por", data.issuer)}{row("Responsável técnico", data.technicalResponsible)}
          {row("Emissão", fdate(data.issueDate))}
          {row("Item do checklist", data.requirement?.title)}
          {row("Observações", data.notes && <span className="prewrap">{data.notes}</span>)}
        </dl>
      </section>

      <section className="panel"><h2>Versões</h2>
        <p className="muted" style={{ marginBottom: 10 }}>Todas as versões ficam guardadas e podem ser baixadas. Uma versão nunca é alterada nem apagada.</p>
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Versão</th><th>Arquivo</th><th>Enviada em</th><th>O que mudou</th></tr></thead>
          <tbody>{data.versions.map((v) => (
            <tr key={v.id}><td className="first"><b>v{v.versionNumber}</b>{v.versionNumber === data.currentVersion?.versionNumber && <span className="badge badge-ok" style={{ marginLeft: 6 }}>atual</span>}</td>
              <td data-label="Arquivo"><a href={v.url}>{v.fileName}</a><div className="sub muted">{fsize(v.sizeBytes)} · SHA-256 {v.sha256.slice(0, 12)}…</div></td>
              <td data-label="Enviada em">{new Date(v.createdAt).toLocaleString("pt-BR")}</td>
              <td data-label="O que mudou">{v.changeNote ?? <span className="muted">—</span>}</td></tr>))}</tbody>
        </table></div>
        {editable && <div className="grid" style={{ marginTop: 12, alignItems: "end" }}>
          <div className="c5 field"><label htmlFor="ver-file" className="lbl">Nova versão do arquivo</label><input id="ver-file" ref={fileRef} type="file" accept={ACCEPT} className="input" /></div>
          <div className="c5"><TextField label="O que mudou" name="changeNote" value={note} onChange={setNote} maxLength={1000} placeholder="Ex.: revisão R2, assinatura do responsável" /></div>
          <div className="c2"><button type="button" className="btn btn-primary" disabled={sending} onClick={newVersion}>{sending ? "Enviando…" : "Enviar versão"}</button></div>
        </div>}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Análise documental</h2>{editable && <button className="btn btn-sm btn-primary" onClick={() => setAnModal({ values: { result: "", analyzedOn: todayISO(), analystName: "", versionId: data.currentVersion?.id ?? "", summary: "", reservations: "" } })}>Registrar análise</button>}</div>
        {!data.analyses.length ? <p className="muted">Documento ainda não analisado.</p> : (
          <ul className="rowlist">{data.analyses.map((a) => (
            <li key={a.id} style={{ opacity: a.status === "ACTIVE" ? 1 : 0.6, display: "block" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span><span className={`badge ${analysisResultBadge[a.result]}`}>{analysisResultLabels[a.result]}</span> <span className="muted">· {fdate(a.analyzedOn)}{a.analystName ? ` · ${a.analystName}` : ""}{a.versionNumber ? ` · versão v${a.versionNumber}` : ""}</span>
                  {a.status !== "ACTIVE" && <span className="badge badge-off" style={{ marginLeft: 6 }}>anulada</span>}</span>
                {editable && a.status === "ACTIVE" && <button className="btn btn-quiet btn-sm" onClick={() => voidAn(a)}>Anular</button>}
              </div>
              <p className="prewrap" style={{ margin: "6px 0 0" }}>{a.summary}</p>
              {a.reservations && <p className="prewrap" style={{ margin: "4px 0 0" }}><b>Ressalvas:</b> {a.reservations}</p>}
              {a.voidReason && <p className="sub muted" style={{ margin: "4px 0 0" }}>Motivo da anulação: {a.voidReason}</p>}
            </li>))}</ul>)}
      </section>

      <section className="panel"><h2>Vínculos com sistemas e componentes</h2>
        {!data.links.length ? <p className="muted">Sem vínculos. Vincule para o documento aparecer na ficha dos componentes.</p> : (
          <ul className="rowlist">{data.links.map((l) => (
            <li key={l.id}><span>{l.system ? <>Sistema: <b>{l.system.name}</b> <span className="muted mono">{l.system.code}</span></> : <>Componente: <Link href={`/empreendimentos/${project.id}/componentes/${l.component!.id}`}><b>{l.component!.name}</b></Link> <span className="muted mono">{l.component!.publicCode}</span></>}</span>
              {editable && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => removeLink(l.id)}>Remover</button>}</li>))}</ul>)}
        {editable && <div className="grid" style={{ marginTop: 12, alignItems: "end" }}>
          <div className="c4"><SelectField label="Vincular a um sistema" name="linkSys" value={linkSys} onChange={setLinkSys} placeholder="Selecione"
            options={(systems.data ?? []).filter((x) => x.selected && !linkedSys.has(x.systemId)).map((x) => [x.systemId, x.name])} /></div>
          <div className="c2"><button type="button" className="btn" disabled={!linkSys || busy} onClick={() => addLink({ systemId: linkSys })}>Vincular</button></div>
          <div className="c4"><SelectField label="Vincular a um componente" name="linkComp" value={linkComp} onChange={setLinkComp} placeholder="Selecione"
            options={(comps.data?.items ?? []).filter((x) => !linkedComp.has(x.id)).map((x) => [x.id, `${x.publicCode} ${x.name}`])} /></div>
          <div className="c2"><button type="button" className="btn" disabled={!linkComp || busy} onClick={() => addLink({ componentId: linkComp })}>Vincular</button></div>
        </div>}
      </section>

      <DocumentModal projectId={project.id} open={edit} doc={data} types={types.data ?? []} requirements={reqs.data?.items ?? []} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />
      <FormModal title="Registrar análise documental" state={anModal} okMsg="Análise registrada."
        fields={[
          { name: "result", label: "Resultado", kind: "select", required: true, options: opts(analysisResultLabels), span: 6 },
          { name: "analyzedOn", label: "Data da análise", kind: "date", required: true, span: 6 },
          { name: "versionId", label: "Versão analisada", kind: "select", options: data.versions.map((v) => [v.id, `v${v.versionNumber} — ${v.fileName}`]), span: 6 },
          { name: "analystName", label: "Analista", maxLength: 200, span: 6 },
          { name: "summary", label: "Resultado da análise", kind: "area", required: true, maxLength: 4000, hint: "O que foi verificado e o que se concluiu." },
          { name: "reservations", label: "Ressalvas", kind: "area", maxLength: 4000, hint: "Obrigatório quando o resultado é “conforme com ressalvas”." },
        ]}
        onClose={() => setAnModal(undefined)} onSaved={() => { setAnModal(undefined); reload(); }}
        submit={(v) => api(`/api/documents/${did}/analyses`, { body: { ...v, versionId: v.versionId || null } })} />
    </div>
  );
}
