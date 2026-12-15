"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/ui/api";
import { Modal, SelectField, TextArea, TextField, opts, useToast } from "@/ui/kit";
import { documentCategoryLabels, requestStatusLabels } from "@/lib/labels";

export type DocTypeOpt = { id: string; name: string; category: keyof typeof documentCategoryLabels; requiresExpiry: boolean; status: string };
export type ReqLite = { id: string; title: string; documentType: { id: string }; status: string };
export type DocEdit = {
  id: string; title: string; documentNumber: string | null; issuer: string | null; technicalResponsible: string | null; issueDate: string | null; expiryDate: string | null;
  notes: string | null; documentType: { id: string; name: string }; requirement: { id: string; title: string } | null;
};
const s = (x: unknown) => (x === null || x === undefined ? "" : String(x));
export const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.docx,.txt";
const typeOptions = (types: DocTypeOpt[], keep?: string): [string, string][] =>
  types.filter((t) => t.status === "ACTIVE" || t.id === keep).map((t) => [t.id, `${documentCategoryLabels[t.category]} — ${t.name}`]);

/** Envio (com arquivo = versão 1) ou edição dos dados de um documento. */
export function DocumentModal({ projectId, open, doc, preset, types, requirements, onClose, onSaved }: {
  projectId: string; open: boolean; doc: DocEdit | null; preset?: { requirementId?: string; documentTypeId?: string; title?: string } | null;
  types: DocTypeOpt[]; requirements: ReqLite[]; onClose: () => void; onSaved: (id: string) => void;
}) {
  const toast = useToast(); const file = useRef<HTMLInputElement>(null);
  const [v, setV] = useState<Record<string, string>>({}); const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return; setErrs({}); setTop(""); setBusy(false);
    setV({
      documentTypeId: s(doc?.documentType.id ?? preset?.documentTypeId), requirementId: s(doc?.requirement?.id ?? preset?.requirementId), title: s(doc?.title ?? preset?.title),
      documentNumber: s(doc?.documentNumber), issuer: s(doc?.issuer), technicalResponsible: s(doc?.technicalResponsible), issueDate: s(doc?.issueDate), expiryDate: s(doc?.expiryDate), notes: s(doc?.notes),
    });
    /* eslint-disable-next-line */
  }, [open]);
  const set = (k: string) => (x: string) => { setV((o) => ({ ...o, [k]: x })); setErrs((o) => ({ ...o, [k]: "" })); };
  const type = types.find((t) => t.id === v.documentTypeId);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!v.documentTypeId) er.documentTypeId = "Selecione o tipo."; if (!v.title?.trim()) er.title = "Campo obrigatório.";
    const f = file.current?.files?.[0];
    if (!doc && !f) er.file = "Selecione o arquivo.";
    setErrs(er); if (Object.keys(er).length) return setTop("Revise os campos destacados.");
    setBusy(true); setTop("");
    const meta = { ...v, requirementId: v.requirementId || null };
    try {
      let id = doc?.id;
      if (doc) await api(`/api/documents/${doc.id}`, { method: "PUT", body: meta });
      else {
        const fd = new FormData(); fd.append("file", f!); fd.append("meta", JSON.stringify(meta));
        id = (await api<{ id: string }>(`/api/projects/${projectId}/documents`, { form: fd })).id;
      }
      toast.ok(doc ? "Documento atualizado." : "Documento enviado."); onSaved(id!);
    } catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={doc ? "Editar dados do documento" : "Enviar documento"} onSubmit={submit} wide
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Enviando…" : doc ? "Salvar" : "Enviar"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        {!doc && <div style={{ gridColumn: "span 12" }} className="field">
          <label htmlFor="doc-file" className="lbl">Arquivo <span className="req">*</span></label>
          <input id="doc-file" ref={file} type="file" accept={ACCEPT} className="input" aria-invalid={!!errs.file} onChange={(e) => { const n = e.target.files?.[0]?.name; if (n && !v.title) set("title")(n.replace(/\.[^.]+$/, "")); }} />
          <p className="hint">PDF, imagem (PNG, JPG, WEBP) ou planilha (XLSX, XLS, CSV), até 15 MB. Para trocar o arquivo depois, envie uma nova versão.</p>
          {errs.file && <p className="err" role="alert">{errs.file}</p>}
        </div>}
        <div className="c6"><SelectField label="Tipo de documento" name="documentTypeId" required value={v.documentTypeId ?? ""} onChange={set("documentTypeId")} error={errs.documentTypeId} options={typeOptions(types, doc?.documentType.id)} placeholder="Selecione" /></div>
        <div className="c6"><SelectField label="Atende ao item do checklist" name="requirementId" value={v.requirementId ?? ""} onChange={set("requirementId")} error={errs.requirementId}
          options={requirements.filter((r) => r.status === "ACTIVE" || r.id === doc?.requirement?.id).map((r) => [r.id, r.title])} placeholder="Nenhum" hint="O item passa a constar como recebido." /></div>
        <div style={{ gridColumn: "span 12" }}><TextField label="Título" name="title" required value={v.title ?? ""} onChange={set("title")} error={errs.title} maxLength={300} /></div>
        <div className="c4"><TextField label="Número (ART, RRT, certificado…)" name="documentNumber" value={v.documentNumber ?? ""} onChange={set("documentNumber")} error={errs.documentNumber} maxLength={100} /></div>
        <div className="c4"><TextField label="Emitido por" name="issuer" value={v.issuer ?? ""} onChange={set("issuer")} error={errs.issuer} maxLength={200} /></div>
        <div className="c4"><TextField label="Responsável técnico" name="technicalResponsible" value={v.technicalResponsible ?? ""} onChange={set("technicalResponsible")} error={errs.technicalResponsible} maxLength={200} /></div>
        <div className="c4"><TextField label="Data de emissão" name="issueDate" type="date" value={v.issueDate ?? ""} onChange={set("issueDate")} error={errs.issueDate} /></div>
        <div className="c4"><TextField label="Vencimento" name="expiryDate" type="date" value={v.expiryDate ?? ""} onChange={set("expiryDate")} error={errs.expiryDate}
          hint={type?.requiresExpiry ? "Este tipo tem validade: informe o vencimento." : "Se o documento tiver validade."} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Observações" name="notes" value={v.notes ?? ""} onChange={set("notes")} error={errs.notes} maxLength={4000} /></div>
      </div>
    </Modal>
  );
}

/** RF-025: muda a situação de um item do checklist. */
export function RequirementStatusModal({ item, onClose, onSaved }: {
  item: { id: string; title: string; requestStatus: keyof typeof requestStatusLabels; requestedFrom: string | null; dueDate: string | null } | null; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [v, setV] = useState<Record<string, string>>({}); const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!item) return; setErrs({}); setTop(""); setBusy(false);
    setV({ requestStatus: item.requestStatus === "PENDING" ? "REQUESTED" : item.requestStatus, date: "", requestedFrom: s(item.requestedFrom), dueDate: s(item.dueDate), reason: "", notes: "" });
  }, [item]);
  const set = (k: string) => (x: string) => { setV((o) => ({ ...o, [k]: x })); setErrs((o) => ({ ...o, [k]: "" })); };
  const st = v.requestStatus;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (st === "UNAVAILABLE" && !v.reason?.trim()) { setErrs({ reason: "Informe o motivo." }); return setTop("Revise os campos destacados."); }
    setBusy(true); setTop("");
    try { await api(`/api/document-requirements/${item!.id}/status`, { body: v }); toast.ok("Situação registrada."); onSaved(); }
    catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  const dateLabel = st === "REQUESTED" ? "Solicitado em" : st === "RECEIVED" ? "Recebido em" : null;
  return (
    <Modal open={!!item} onClose={onClose} title={`Situação — ${item?.title ?? ""}`} onSubmit={submit}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Registrar"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        <div style={{ gridColumn: "span 12" }}><SelectField label="Situação" name="requestStatus" required value={st ?? ""} onChange={set("requestStatus")} options={opts(requestStatusLabels)} /></div>
        {dateLabel && <div className="c6"><TextField label={dateLabel} name="date" type="date" value={v.date ?? ""} onChange={set("date")} error={errs.date} hint="Em branco = hoje." /></div>}
        {st === "REQUESTED" && <>
          <div className="c6"><TextField label="Prazo de entrega" name="dueDate" type="date" value={v.dueDate ?? ""} onChange={set("dueDate")} error={errs.dueDate} /></div>
          <div style={{ gridColumn: "span 12" }}><TextField label="Solicitado a" name="requestedFrom" value={v.requestedFrom ?? ""} onChange={set("requestedFrom")} error={errs.requestedFrom} maxLength={200} placeholder="Ex.: Síndico, construtora, administradora" /></div>
        </>}
        {st === "UNAVAILABLE" && <div style={{ gridColumn: "span 12" }}><TextArea label="Motivo da indisponibilidade" name="reason" required value={v.reason ?? ""} onChange={set("reason")} error={errs.reason} maxLength={1000} /></div>}
        {st === "RECEIVED" && <p className="hint" style={{ gridColumn: "span 12" }}>Dica: ao enviar o arquivo com "Enviar documento", o item é marcado como recebido automaticamente.</p>}
        <div style={{ gridColumn: "span 12" }}><TextArea label="Observações" name="notes" value={v.notes ?? ""} onChange={set("notes")} error={errs.notes} maxLength={2000} /></div>
      </div>
    </Modal>
  );
}
