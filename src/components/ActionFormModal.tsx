"use client";
import { useState } from "react";
import type { Prio } from "./PriorityPanels";
import { api, ApiError } from "@/ui/api";
import { Modal, SelectField, TextArea, TextField, useCan, useFetch, useToast } from "@/ui/kit";

export type Source = {
  id: string; publicCode: string; title: string; campaign: string; currentPriority: Prio | null; priorityDeadline: string | null; openActions: string[];
  recommendations: { id: string; publicCode: string; title: string; suggestedDeadline: string | null; openAction: string | null }[];
};
type Opt = { id: string; name: string };

export type ActionEdit = { id: string; title: string; description: string | null; justification: string; acceptanceCriteria: string | null; responsibleId: string; dueDate: string; requiresValidation: boolean };

export function ActionFormModal({ projectId, planId, edit, onClose, onSaved }: { projectId: string; planId?: string; edit?: ActionEdit; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast(); const can = useCan();
  const src = useFetch<Source[]>(edit ? null : `/api/projects/${projectId}/action-sources`);
  const resps = useFetch<Opt[]>("/api/responsibles");
  const [v, setV] = useState({
    occurrenceId: "", recommendationId: "", title: edit?.title ?? "", description: edit?.description ?? "", justification: edit?.justification ?? "", acceptanceCriteria: edit?.acceptanceCriteria ?? "",
    responsibleId: edit?.responsibleId ?? "", dueDate: edit?.dueDate ?? "", requiresValidation: edit?.requiresValidation ?? true, changeReason: "",
  });
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  const occ = src.data?.find((o) => o.id === v.occurrenceId);
  const changed = edit && (edit.dueDate !== v.dueDate || edit.responsibleId !== v.responsibleId);
  const s = (k: keyof typeof v) => (x: string) => { setV((o) => ({ ...o, [k]: x })); setErrs((o) => ({ ...o, [k]: "" })); };
  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); setBusy(true); setTop("");
    try {
      const { occurrenceId, recommendationId, changeReason, ...rest } = v;
      const r = edit
        ? await api<{ id: string }>(`/api/actions/${edit.id}`, { method: "PUT", body: { ...rest, changeReason } })
        : await api<{ id: string }>(`/api/action-plans/${planId}/actions`, { body: { ...rest, occurrenceId, recommendationId } });
      toast.ok("Ação salva."); onSaved(r.id);
    } catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={edit ? "Editar ação" : "Nova ação"} onSubmit={submit} wide
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        {!edit && <>
          <div className="c6"><SelectField label="Ocorrência" name="occurrenceId" required value={v.occurrenceId} onChange={(x) => setV((o) => ({ ...o, occurrenceId: x, recommendationId: "" }))} error={errs.occurrenceId} placeholder="Selecione" options={(src.data ?? []).map((o) => [o.id, `${o.publicCode} ${o.title}`] as [string, string])} /></div>
          <div className="c6"><SelectField label="Recomendação (opcional)" name="recommendationId" value={v.recommendationId} onChange={s("recommendationId")} error={errs.recommendationId} placeholder="Nenhuma" options={(occ?.recommendations ?? []).map((r) => [r.id, `${r.publicCode} ${r.title}`] as [string, string])} /></div>
        </>}
        <div style={{ gridColumn: "span 12" }}><TextField label="Ação" name="title" required value={v.title} onChange={s("title")} error={errs.title} maxLength={200} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Justificativa (motivo da intervenção)" name="justification" required value={v.justification} onChange={s("justification")} error={errs.justification} maxLength={4000} /></div>
        <div className="c6"><TextArea label="Descrição / escopo" name="description" value={v.description} onChange={s("description")} maxLength={4000} /></div>
        <div className="c6"><TextArea label="Critério de aceitação" name="acceptanceCriteria" value={v.acceptanceCriteria} onChange={s("acceptanceCriteria")} maxLength={4000} /></div>
        <div className="c6"><SelectField label="Responsável pela execução" name="responsibleId" required value={v.responsibleId} onChange={s("responsibleId")} error={errs.responsibleId} placeholder="Selecione" options={(resps.data ?? []).map((r) => [r.id, r.name] as [string, string])} /></div>
        <div className="c6"><TextField label="Prazo de conclusão" name="dueDate" type="date" required value={v.dueDate} onChange={s("dueDate")} error={errs.dueDate} /></div>
        {changed && <div style={{ gridColumn: "span 12" }}><TextArea label="Motivo da mudança de prazo ou responsável" name="changeReason" required value={v.changeReason} onChange={s("changeReason")} error={errs.changeReason} maxLength={1000} /></div>}
        <div style={{ gridColumn: "span 12" }}><label className="checkline"><input type="checkbox" checked={v.requiresValidation} disabled={!can.admin} onChange={(e) => setV((o) => ({ ...o, requiresValidation: e.target.checked }))} /> Exige validação técnica antes de concluir{!can.admin && " (só o administrador altera)"}</label></div>
      </div>
    </Modal>
  );
}
