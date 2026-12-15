"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate, fsize } from "@/components/doc-ui";
import { fdt } from "@/components/field-ui";
import { ActionFormModal } from "@/components/ActionFormModal";
import { ACCEPT } from "@/components/DocumentModals";
import { FormModal, type FormState } from "@/components/FormModal";
import {
  ActionStatusBadges, TechPriority, actionStatusLabels, reinspectionBadge, reinspectionLabels, validationBadge, validationLabels, type ActionRow,
} from "@/components/action-ui";
import { api, ApiError } from "@/ui/api";
import { PublicationControl } from "@/components/PublicationControl";
import { ErrorBox, Loading, TextField, opts, useAction, useCan, useFetch, useSession, useToast } from "@/ui/kit";

type Detail = ActionRow & {
  projectId: string;
  evidences: { id: string; description: string; fileName: string | null; mimeType: string | null; sizeBytes: number | null; hasFile: boolean; status: "ACTIVE" | "INACTIVE"; by: string | null; at: string }[];
  reinspections: { id: string; inspectedOn: string; result: keyof typeof reinspectionLabels; notes: string; campaign: { id: string; code: string } | null; by: string | null; at: string }[];
};
type Hist = { id: string; at: string; by: string | null; action: string; changes: Record<string, unknown> | null };
type Camp = { id: string; code: string; title: string };

const FIELD_NAMES: Record<string, string> = {
  title: "Ação", description: "Descrição", justification: "Justificativa", acceptanceCriteria: "Critério de aceitação", responsibleId: "Responsável", dueDate: "Prazo",
  requiresValidation: "Exige validação", executionStatus: "Situação", validationStatus: "Validação", reason: "Motivo", note: "Observação",
};
const showVal = (v: unknown, resp: Map<string, string>) => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "sim" : "não";
  const s = String(v);
  if (resp.has(s)) return resp.get(s)!;
  if (s in actionStatusLabels) return actionStatusLabels[s as keyof typeof actionStatusLabels];
  if (s in validationLabels) return validationLabels[s as keyof typeof validationLabels];
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00\.000Z)?$/.test(s)) return fdate(s.slice(0, 10));
  return s;
};

/** RF-126 a RF-136: ficha da ação — andamento, evidências, validação técnica, reinspeção e histórico. */
export default function ActionPage() {
  const { project } = useProject(); const { aid } = useParams<{ aid: string }>();
  const can = useCan(); const me = useSession(); const toast = useToast(); const { busy, run } = useAction();
  const { data: a, error, loading, reload } = useFetch<Detail>(`/api/actions/${aid}`);
  const hist = useFetch<Hist[]>(`/api/actions/${aid}/history`);
  const resps = useFetch<{ id: string; name: string }[]>("/api/responsibles?status=ALL");
  const camps = useFetch<Camp[]>(`/api/projects/${project.id}/campaigns`);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<{ kind: "status" | "review" | "reinspection"; preset?: string } | null>(null);
  const [fs, setFs] = useState<FormState>(undefined);
  const [desc, setDesc] = useState(""); const fileRef = useRef<HTMLInputElement>(null); const [upErr, setUpErr] = useState("");
  const refresh = () => { reload(); hist.reload(); };
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !a) return <Loading />;
  if (!a) return null;
  const open = a.status === "ACTIVE" && a.executionStatus !== "DONE";
  const w = can.write && open;
  const reviewer = can.write && !!me.technicalReviewer;
  const respMap = new Map((resps.data ?? []).map((r) => [r.id, r.name]));
  const canClose = a.evidenceCount > 0 && (!a.requiresValidation || a.validationStatus === "APPROVED");

  const openStatus = (status: string) => { setForm({ kind: "status", preset: status }); setFs({ values: { status, reason: "" } }); };
  async function upload(ev: React.FormEvent) {
    ev.preventDefault(); setUpErr("");
    if (!desc.trim()) return setUpErr("Descreva a evidência.");
    const fd = new FormData(); fd.set("description", desc);
    const f = fileRef.current?.files?.[0]; if (f) fd.set("file", f);
    try { await api(`/api/actions/${aid}/evidences`, { form: fd }); toast.ok("Evidência anexada."); setDesc(""); if (fileRef.current) fileRef.current.value = ""; refresh(); }
    catch (x) { setUpErr(x instanceof ApiError ? x.message : "Não foi possível enviar."); }
  }

  return (
    <div className="stack">
      <div>
        <Link href={`/empreendimentos/${project.id}/acoes`} className="sub">← Plano de ação</Link>
        <h2 style={{ margin: "4px 0" }}><span className="mono">{a.publicCode}</span> {a.title}</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <ActionStatusBadges a={a} />
          <span className="sub">· plano <b className="mono">{a.plan.publicCode}</b> {a.plan.title}</span>
          {a.status !== "ACTIVE" && <span className="badge badge-off">desativada</span>}
          {a.status === "ACTIVE" && <span><span className="sub">Portal do cliente: </span><PublicationControl type="ACTION" id={a.id} /></span>}
        </div>
      </div>

      {a.executionStatus === "BLOCKED" && <div className="alert alert-bad"><b>Bloqueada:</b> {a.blockedReason}</div>}
      {a.validationStatus === "REJECTED" && open && <div className="alert alert-bad"><b>Devolvida por {a.validatedBy}:</b> {a.validationNote} — corrija, anexe novas evidências e peça a validação de novo.</div>}

      {can.write && a.status === "ACTIVE" && (
        <div className="toolbar" style={{ flexWrap: "wrap" }}>
          {w && <button className="btn" onClick={() => setEdit(true)}>Editar</button>}
          {w && a.executionStatus === "PENDING" && <button className="btn" disabled={busy} onClick={async () => { await run(() => api(`/api/actions/${aid}/status`, { body: { status: "IN_PROGRESS" } }), "Ação iniciada."); refresh(); }}>Iniciar</button>}
          {w && a.executionStatus === "BLOCKED" && <button className="btn" disabled={busy} onClick={async () => { await run(() => api(`/api/actions/${aid}/status`, { body: { status: "IN_PROGRESS" } }), "Ação retomada."); refresh(); }}>Retomar</button>}
          {w && a.executionStatus !== "BLOCKED" && <button className="btn" onClick={() => openStatus("BLOCKED")}>Bloquear</button>}
          {w && a.requiresValidation && a.executionStatus === "IN_PROGRESS" && (a.validationStatus === "NOT_REQUESTED" || a.validationStatus === "REJECTED") &&
            <button className="btn btn-primary" disabled={busy} onClick={async () => { await run(() => api(`/api/actions/${aid}/request-validation`, { method: "POST" }), "Validação pedida."); refresh(); }}>Pedir validação técnica</button>}
          {reviewer && open && a.validationStatus === "REQUESTED" && <button className="btn btn-primary" onClick={() => { setForm({ kind: "review" }); setFs({ values: { decision: "APPROVE", note: "" } }); }}>Validar execução</button>}
          {w && <button className={`btn ${canClose ? "btn-primary" : ""}`} onClick={() => openStatus("DONE")} title={canClose ? undefined : "Exige evidência e, se pedido, aprovação técnica"}>Concluir</button>}
          {(a.executionStatus === "DONE" || a.validationStatus !== "NOT_REQUESTED") && <button className="btn" onClick={() => { setForm({ kind: "reinspection" }); setFs({ values: { inspectedOn: new Date().toISOString().slice(0, 10), result: "", notes: "", campaignId: "" } }); }}>Registrar reinspeção</button>}
        </div>)}

      <div className="cols">
        <section className="panel">
          <div className="sectionhead"><h2>Ação</h2></div>
          <dl className="kv">
            <dt>Justificativa</dt><dd className="prewrap">{a.justification}</dd>
            {a.description && <><dt>Descrição</dt><dd className="prewrap">{a.description}</dd></>}
            {a.acceptanceCriteria && <><dt>Critério de aceitação</dt><dd className="prewrap">{a.acceptanceCriteria}</dd></>}
            <dt>Responsável</dt><dd>{a.responsible.name}{a.responsible.companyName && <span className="sub"> · {a.responsible.companyName}</span>}</dd>
            <dt>Prazo</dt><dd><b style={{ color: a.overdue ? "var(--bad)" : undefined }}>{fdate(a.dueDate)}</b>{a.overdue && <span className="badge badge-bad" style={{ marginLeft: 6 }}>Atrasada</span>}</dd>
            <dt>Situação</dt><dd>{actionStatusLabels[a.executionStatus]}{a.startedAt && <span className="sub"> · iniciada em {fdt(a.startedAt)}</span>}{a.completedAt && <span className="sub"> · concluída em {fdt(a.completedAt)}</span>}{a.completionNote && <div className="sub">{a.completionNote}</div>}</dd>
            <dt>Criada</dt><dd className="sub">por {a.createdBy} em {fdt(a.createdAt)}</dd>
          </dl>
        </section>
        <section className="panel">
          <div className="sectionhead"><h2>Origem técnica</h2></div>
          <dl className="kv">
            <dt>Ocorrência</dt><dd><Link className="mono" href={`/empreendimentos/${project.id}/ocorrencias/${a.occurrence.id}`}>{a.occurrence.publicCode}</Link> {a.occurrence.title}</dd>
            <dt>Prioridade técnica</dt><dd><TechPriority p={a.technicalPriority} />{a.occurrence.priorityDeadline && <span className="sub"> · tratar até {fdate(a.occurrence.priorityDeadline)}</span>}{a.occurrence.immediateRisk && <span className="badge badge-bad" style={{ marginLeft: 6 }}>Risco imediato</span>}
              <div className="sub">Definida e validada na ocorrência; não muda com a situação da ação.</div></dd>
            {a.recommendation && <><dt>Recomendação</dt><dd><span className="mono">{a.recommendation.publicCode}</span> {a.recommendation.title}</dd></>}
            <dt>Validação técnica</dt><dd>{!a.requiresValidation ? <span className="muted">Não exigida</span> : <>
              <span className={`badge ${validationBadge[a.validationStatus]}`}>{validationLabels[a.validationStatus]}</span>
              {a.validationRequestedAt && <div className="sub">pedida por {a.validationRequestedBy} em {fdt(a.validationRequestedAt)}</div>}
              {a.validatedAt && <div className="sub">{a.validationStatus === "APPROVED" ? "aprovada" : "analisada"} por {a.validatedBy} em {fdt(a.validatedAt)}{a.validationNote && ` — ${a.validationNote}`}</div>}</>}</dd>
          </dl>
        </section>
      </div>

      <section className="panel">
        <div className="sectionhead"><h2>Evidências de execução (RF-132)</h2></div>
        {!a.evidences.length ? <p className="muted">Nenhuma evidência anexada.</p> : <ul className="rowlist">{a.evidences.map((e) => (
          <li key={e.id} style={{ opacity: e.status === "ACTIVE" ? 1 : 0.55, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span>
              {e.hasFile && e.mimeType?.startsWith("image/") && <a href={`/api/action-evidences/${e.id}`} target="_blank" rel="noreferrer"><img src={`/api/action-evidences/${e.id}`} alt={e.description} style={{ width: 72, height: 54, objectFit: "cover", borderRadius: 4, verticalAlign: "middle", marginRight: 8 }} /></a>}
              <b>{e.description}</b>{e.hasFile && <> · <a href={`/api/action-evidences/${e.id}`} target="_blank" rel="noreferrer">{e.fileName}</a> <span className="sub">({fsize(e.sizeBytes ?? 0)})</span></>}
              {e.status !== "ACTIVE" && <span className="badge badge-off" style={{ marginLeft: 6 }}>oculta</span>}
              <div className="who">por {e.by} em {fdt(e.at)}</div>
            </span>
            {w && <button className="btn btn-sm btn-quiet" disabled={busy} onClick={async () => { await run(() => api(`/api/action-evidences/${e.id}/${e.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), "Evidência atualizada."); refresh(); }}>{e.status === "ACTIVE" ? "Ocultar" : "Restaurar"}</button>}
          </li>))}</ul>}
        {w && <form onSubmit={upload} className="grid" style={{ marginTop: 12 }}>
          <div className="c6"><TextField label="Descrição da evidência" name="evDescription" required value={desc} onChange={setDesc} maxLength={2000} error={upErr} /></div>
          <div className="c4 field"><label htmlFor="ev-file" className="lbl">Arquivo (opcional)</label><input id="ev-file" ref={fileRef} type="file" accept={ACCEPT} className="input" /></div>
          <div className="c2" style={{ alignSelf: "end", paddingBottom: 4 }}><button className="btn btn-primary">Anexar</button></div>
        </form>}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Reinspeção (RF-134)</h2></div>
        {!a.reinspections.length ? <p className="muted">Nenhuma verificação registrada após a intervenção.</p> : <ul className="rowlist">{a.reinspections.map((r) => (
          <li key={r.id} style={{ display: "block" }}>
            <b>{fdate(r.inspectedOn)}</b> <span className={`badge ${reinspectionBadge[r.result]}`}>{reinspectionLabels[r.result]}</span>{r.campaign && <span className="sub"> · {r.campaign.code}</span>}
            <div className="prewrap">{r.notes}</div><div className="who">por {r.by} em {fdt(r.at)}</div>
          </li>))}</ul>}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Histórico da ação (RF-136)</h2></div>
        {!hist.data ? <Loading /> : <ul className="rowlist">{hist.data.map((h) => (
          <li key={h.id} style={{ display: "block" }}>
            <b>{h.action}</b> <span className="sub">por {h.by ?? "sistema"} em {fdt(h.at)}</span>
            {h.changes && <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{Object.entries(h.changes).filter(([k]) => FIELD_NAMES[k]).map(([k, v]) => (
              <li key={k} className="sub">{FIELD_NAMES[k]}: {v && typeof v === "object" && "from" in (v as object)
                ? <>{showVal((v as { from: unknown }).from, respMap)} → <b>{showVal((v as { to: unknown }).to, respMap)}</b></>
                : <b>{showVal(v, respMap)}</b>}</li>))}</ul>}
          </li>))}</ul>}
      </section>

      {edit && <ActionFormModal projectId={project.id} edit={{ id: a.id, title: a.title, description: a.description, justification: a.justification, acceptanceCriteria: a.acceptanceCriteria, responsibleId: a.responsible.id, dueDate: a.dueDate, requiresValidation: a.requiresValidation }}
        onClose={() => setEdit(false)} onSaved={() => { setEdit(false); refresh(); }} />}
      <FormModal
        title={form?.kind === "review" ? "Validar a execução" : form?.kind === "reinspection" ? "Registrar reinspeção" : form?.preset === "DONE" ? "Concluir a ação" : "Bloquear a ação"}
        state={fs} okMsg="Registrado." onClose={() => { setFs(undefined); setForm(null); }} onSaved={() => { setFs(undefined); setForm(null); refresh(); }}
        fields={form?.kind === "review" ? [
          { name: "decision", label: "Decisão", kind: "select", required: true, options: [["APPROVE", "Aprovar a execução"], ["REJECT", "Devolver para correção"]] },
          { name: "note", label: "Observação (obrigatória ao devolver)", kind: "area", maxLength: 4000 },
        ] : form?.kind === "reinspection" ? [
          { name: "inspectedOn", label: "Data da verificação", kind: "date", required: true, span: 6 },
          { name: "result", label: "Resultado", kind: "select", required: true, options: opts(reinspectionLabels), span: 6 },
          { name: "campaignId", label: "Campanha (opcional)", kind: "select", options: (camps.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`] as [string, string]) },
          { name: "notes", label: "O que foi verificado", kind: "area", required: true, maxLength: 4000 },
        ] : form?.preset === "DONE" ? [
          { name: "reason", label: "Observação de encerramento", kind: "area", maxLength: 2000, hint: "A conclusão exige ao menos uma evidência e, se a ação exige validação, a aprovação técnica." },
        ] : [
          { name: "reason", label: "Motivo do bloqueio", kind: "area", required: true, maxLength: 2000 },
        ]}
        submit={(v) => form?.kind === "review" ? api(`/api/actions/${aid}/review`, { body: v })
          : form?.kind === "reinspection" ? api(`/api/actions/${aid}/reinspections`, { body: v })
          : api(`/api/actions/${aid}/status`, { body: { status: form?.preset, reason: v.reason } })} />
    </div>
  );
}
