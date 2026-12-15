"use client";
import Link from "next/link";
import { useState } from "react";
import { fdate } from "@/components/doc-ui";
import { FormModal, type FormState } from "@/components/FormModal";
import { api, ApiError } from "@/ui/api";
import { Empty, ErrorBox, Loading, Modal, SelectField, TextArea, TextField, opts, useCan, useFetch, useSession, useToast } from "@/ui/kit";

const kindLabels = { INSPECTION: "Inspeção em campo", ANALYSIS: "Análise técnica", REVIEW: "Revisão / validação", OTHER: "Outra" } as const;
const statusLabels = { OPEN: "Aberta", DONE: "Concluída", CANCELLED: "Cancelada" } as const;
type T = { id: string; publicCode: string; kind: keyof typeof kindLabels; title: string; description: string | null; project: { id: string; name: string }; campaign: { id: string; code: string } | null; assigneeId: string; assignee: string | null; dueDate: string | null; status: keyof typeof statusLabels; overdue: boolean; completionNote: string | null; createdBy: string | null };

/** MOD-14 — RF-154: distribuição de inspeções e tarefas entre usuários autorizados. */
export default function TasksPage() {
  const can = useCan(); const me = useSession();
  const [scope, setScope] = useState("MINE"); const [status, setStatus] = useState("OPEN");
  const { data, error, loading, reload } = useFetch<T[]>(`/api/tasks?scope=${scope}&status=${status}`);
  const projects = useFetch<{ items: { id: string; code: string; name: string }[] }>(can.write ? "/api/projects?pageSize=100" : null);
  const [st, setSt] = useState<FormState>(undefined);
  const [stForm, setStForm] = useState<{ id: string; status: string } | null>(null); const [fs2, setFs2] = useState<FormState>(undefined);
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Tarefas</h1><p className="meta">Inspeções e tarefas atribuídas a pessoas com acesso ao empreendimento e permissão para o tipo de tarefa. O responsável recebe uma notificação.</p></div>
        {can.write && <button className="btn btn-primary" onClick={() => { setSt({ values: { projectId: "", kind: "INSPECTION", campaignId: "", assigneeId: "", title: "", description: "", dueDate: "" } }); }}>Nova tarefa</button>}</div>
      <div className="grid">
        <div className="c4"><SelectField label="Quais" name="scope" value={scope} onChange={setScope} options={[["MINE", "Atribuídas a mim"], ["CREATED", "Criadas por mim"], ...(can.write ? [["ALL", "Todas"] as [string, string]] : [])]} /></div>
        <div className="c4"><SelectField label="Situação" name="status" value={status} onChange={setStatus} options={[...opts(statusLabels), ["ANY", "Todas"]] as [string, string][]} /></div>
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma tarefa" /> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Tarefa</th><th>Empreendimento</th><th>Responsável</th><th>Prazo</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{data.map((t) => (
            <tr key={t.id}>
              <td className="first"><b className="mono">{t.publicCode}</b> <b>{t.title}</b><div className="sub">{kindLabels[t.kind]}{t.campaign && ` · ${t.campaign.code}`} · criada por {t.createdBy}</div>{t.description && <div className="sub prewrap">{t.description}</div>}</td>
              <td data-label="Empreendimento"><Link href={`/empreendimentos/${t.project.id}${t.campaign ? `/campanhas/${t.campaign.id}` : ""}`}>{t.project.name}</Link></td>
              <td data-label="Responsável">{t.assignee}{t.assigneeId === me.id && <span className="badge badge-plain" style={{ marginLeft: 4 }}>você</span>}</td>
              <td data-label="Prazo">{t.dueDate ? <span style={{ color: t.overdue ? "var(--bad)" : undefined, fontWeight: t.overdue ? 600 : undefined }}>{fdate(t.dueDate)}</span> : "—"}{t.overdue && <span className="badge badge-bad" style={{ marginLeft: 4 }}>atrasada</span>}</td>
              <td data-label="Situação"><span className={`badge ${t.status === "OPEN" ? "badge-warn" : t.status === "DONE" ? "badge-ok" : "badge-off"}`}>{statusLabels[t.status]}</span>{t.completionNote && <div className="sub">{t.completionNote}</div>}</td>
              <td className="rowact">{t.status === "OPEN" ? <>
                {t.assigneeId === me.id && <button className="btn btn-sm" onClick={() => { setStForm({ id: t.id, status: "DONE" }); setFs2({ values: { note: "" } }); }}>Concluir</button>}
                {(can.admin || t.createdBy === me.name) && <button className="btn btn-sm btn-quiet" onClick={() => { setStForm({ id: t.id, status: "CANCELLED" }); setFs2({ values: { note: "" } }); }}>Cancelar</button>}
              </> : (t.assigneeId === me.id || can.admin) && <button className="btn btn-sm btn-quiet" onClick={() => { setStForm({ id: t.id, status: "OPEN" }); setFs2({ values: { note: "" } }); }}>Reabrir</button>}</td>
            </tr>))}</tbody>
        </table></div>)}
      {st && <NewTaskModal projects={projects.data?.items ?? []} onClose={() => setSt(undefined)} onSaved={() => { setSt(undefined); reload(); }} />}
      <FormModal title={stForm?.status === "DONE" ? "Concluir tarefa" : stForm?.status === "CANCELLED" ? "Cancelar tarefa" : "Reabrir tarefa"} state={fs2} okMsg="Tarefa atualizada." onClose={() => { setFs2(undefined); setStForm(null); }} onSaved={() => { setFs2(undefined); setStForm(null); reload(); }}
        fields={[{ name: "note", label: "Observação", kind: "area", maxLength: 2000 }]} submit={(v) => api(`/api/tasks/${stForm!.id}/status`, { body: { status: stForm!.status, note: v.note } })} />
    </div>
  );
}

function NewTaskModal({ projects, onClose, onSaved }: { projects: { id: string; code: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ projectId: "", kind: "INSPECTION", campaignId: "", assigneeId: "", title: "", description: "", dueDate: "" });
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  const camps = useFetch<{ id: string; code: string; title: string }[]>(v.projectId ? `/api/projects/${v.projectId}/campaigns` : null);
  const users = useFetch<{ id: string; name: string }[]>(v.projectId ? `/api/tasks/assignable?projectId=${v.projectId}&kind=${v.kind}` : null);
  const set = (k: keyof typeof v) => (x: string) => { setV((o) => ({ ...o, [k]: x, ...(k === "projectId" ? { campaignId: "", assigneeId: "" } : k === "kind" ? { assigneeId: "" } : {}) })); setErrs((o) => ({ ...o, [k]: "" })); };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setTop("");
    try { await api("/api/tasks", { body: v }); toast.ok("Tarefa atribuída."); onSaved(); }
    catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title="Nova tarefa" onSubmit={submit} wide footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>Atribuir</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        <div className="c6"><SelectField label="Empreendimento" name="projectId" required value={v.projectId} onChange={set("projectId")} error={errs.projectId} placeholder="Selecione" options={projects.map((p) => [p.id, `${p.code} — ${p.name}`] as [string, string])} /></div>
        <div className="c6"><SelectField label="Tipo" name="kind" required value={v.kind} onChange={set("kind")} options={opts(kindLabels)} /></div>
        <div className="c6"><SelectField label="Campanha (opcional)" name="campaignId" value={v.campaignId} onChange={set("campaignId")} placeholder="Nenhuma" options={(camps.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`] as [string, string])} /></div>
        <div className="c6"><SelectField label="Responsável" name="assigneeId" required value={v.assigneeId} onChange={set("assigneeId")} error={errs.assigneeId} placeholder={v.projectId ? `${users.data?.length ?? 0} pessoa(s) autorizada(s)` : "Escolha o empreendimento"} options={(users.data ?? []).map((u) => [u.id, u.name] as [string, string])} hint="Só aparecem pessoas com acesso ao empreendimento e permissão para este tipo de tarefa." /></div>
        <div style={{ gridColumn: "span 12" }}><TextField label="Tarefa" name="title" required value={v.title} onChange={set("title")} error={errs.title} maxLength={200} /></div>
        <div className="c6"><TextField label="Prazo" name="dueDate" type="date" value={v.dueDate} onChange={set("dueDate")} error={errs.dueDate} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Descrição" name="description" value={v.description} onChange={set("description")} maxLength={4000} /></div>
      </div>
    </Modal>
  );
}
