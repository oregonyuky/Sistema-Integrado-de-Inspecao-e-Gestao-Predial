"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate, fsize } from "@/components/doc-ui";
import { fdt } from "@/components/field-ui";
import { ACCEPT } from "@/components/DocumentModals";
import { FormModal, type FormState } from "@/components/FormModal";
import { activityFields, activityValues, brl, type Activity, type MaintOpts } from "@/components/maintenance-ui";
import { maintenanceTypeLabels } from "@/lib/maintenance";
import { api, ApiError } from "@/ui/api";
import { ErrorBox, Loading, TextField, useAction, useCan, useFetch, useToast } from "@/ui/kit";

type Detail = Activity & {
  planId: string;
  executions: { id: string; dueDate: string; executedOn: string; executedBy: string; notes: string | null; actualCost: number | null; status: "ACTIVE" | "INACTIVE"; voidReason: string | null; by: string | null; at: string;
    evidences: { id: string; description: string; fileName: string | null; mimeType: string | null; sizeBytes: number | null; hasFile: boolean; by: string | null; at: string }[] }[];
  history: { id: string; at: string; by: string | null; action: string; changes: Record<string, unknown> | null }[];
};
const ACTIONS: Record<string, string> = { CREATE: "Criada", UPDATE: "Alterada", EXECUTION: "Execução registrada", EXECUTION_VOID: "Execução anulada", EVIDENCE_ADD: "Comprovação anexada", DEACTIVATE: "Desativada", REACTIVATE: "Reativada" };
const LABELS: Record<string, string> = { title: "Atividade", maintenanceType: "Tipo", frequencyUnit: "Unidade", frequencyValue: "Intervalo", periodicityBasis: "Referência da periodicidade", firstDueDate: "Primeira data", procedure: "Procedimento", verification: "Verificação", responsibleId: "Responsável", estimatedCost: "Custo estimado", dueDate: "Data prevista", executedOn: "Executada em", executedBy: "Por", reason: "Motivo", description: "Descrição", documentIds: "Documentos", normSectionIds: "Normas" };
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : Array.isArray(v) ? `${v.length} item(ns)` : typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? fdate(v.slice(0, 10)) : String(v));

/** MOD-09: atividade — dados, execuções com comprovação e histórico. */
export default function MaintenanceActivityPage() {
  const { project } = useProject(); const { pid, aid } = useParams<{ pid: string; aid: string }>();
  const can = useCan(); const toast = useToast(); const { busy, run } = useAction();
  const { data: a, error, loading, reload } = useFetch<Detail>(`/api/maintenance-activities/${aid}`);
  const o = useFetch<MaintOpts>(`/api/maintenance-plans/${pid}/options`);
  const resps = useFetch<{ id: string; name: string }[]>("/api/responsibles");
  const [st, setSt] = useState<FormState>(undefined); const [voidSt, setVoidSt] = useState<FormState>(undefined);
  const [ev, setEv] = useState<{ exec: string; desc: string; err: string } | null>(null); const fileRef = useRef<HTMLInputElement>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !a) return <Loading />;
  if (!a) return null;
  const w = can.write && a.status === "ACTIVE";
  async function upload(e: React.FormEvent) {
    e.preventDefault(); if (!ev) return;
    if (!ev.desc.trim()) return setEv({ ...ev, err: "Descreva a comprovação." });
    const fd = new FormData(); fd.set("description", ev.desc); const f = fileRef.current?.files?.[0]; if (f) fd.set("file", f);
    try { await api(`/api/maintenance-executions/${ev.exec}/evidences`, { form: fd }); toast.ok("Comprovação anexada."); setEv(null); reload(); }
    catch (x) { setEv({ ...ev, err: x instanceof ApiError ? x.message : "Não foi possível enviar." }); }
  }
  return (
    <div className="stack">
      <div>
        <Link href={`/empreendimentos/${project.id}/manutencao/${pid}`} className="sub">← Plano de manutenção</Link>
        <h2 style={{ margin: "4px 0" }}><span className="mono">{a.publicCode}</span> {a.title}</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="badge badge-info">{maintenanceTypeLabels[a.maintenanceType]}</span><span className="sub">{a.frequency} · desde {fdate(a.firstDueDate)}</span>
          {a.status !== "ACTIVE" && <span className="badge badge-off">desativada</span>}
          {can.write && <span className="actions" style={{ marginLeft: "auto" }}>{w && <button className="btn btn-sm" onClick={() => setSt({ id: a.id, values: activityValues(a) })}>Editar</button>}
            <button className="btn btn-sm btn-quiet" disabled={busy} onClick={async () => { await run(() => api(`/api/maintenance-activities/${aid}/${a.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), "Atividade atualizada."); reload(); }}>{a.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></span>}
        </div>
      </div>
      <div className="cols">
        <section className="panel"><div className="sectionhead"><h2>Como executar</h2></div>
          <dl className="kv">
            <dt>Aplica-se a</dt><dd>{a.system ? `Sistema: ${a.system.name}` : `${a.component!.publicCode} ${a.component!.name}`}</dd>
            <dt>Procedimento</dt><dd className="prewrap">{a.procedure}</dd>
            <dt>Verificação</dt><dd className="prewrap">{a.verification}</dd>
            <dt>Responsável</dt><dd>{a.responsible.name}</dd>
            <dt>Periodicidade</dt><dd>{a.frequency}<div className="sub">Referência: {a.periodicityBasis}</div></dd>
          </dl></section>
        <section className="panel"><div className="sectionhead"><h2>Referências, recursos e custo</h2></div>
          <dl className="kv">
            <dt>Documentos</dt><dd>{a.documents.length ? a.documents.map((d) => <div key={d.id}>{d.title} <span className="sub">({d.type})</span></div>) : "—"}</dd>
            <dt>Normas</dt><dd>{a.norms.length ? a.norms.map((n) => <div key={n.id}>{n.label}</div>) : "—"}</dd>
            {a.referenceNotes && <><dt>Outras</dt><dd className="prewrap">{a.referenceNotes}</dd></>}
            <dt>Materiais</dt><dd>{a.materials ?? "—"}</dd><dt>Equipamentos</dt><dd>{a.equipment ?? "—"}</dd><dt>Mão de obra</dt><dd>{a.labor ?? "—"}</dd>
            <dt>Custo estimado</dt><dd>{brl(a.estimatedCost)}{a.costBasis && <span className="sub"> · {a.costBasis}</span>}</dd>
          </dl></section>
      </div>
      <section className="panel">
        <div className="sectionhead"><h2>Execuções e comprovações (RF-112)</h2><span className="sub">Registre a execução no calendário do plano.</span></div>
        {!a.executions.length ? <p className="muted">Nenhuma execução registrada.</p> : <ul className="rowlist">{a.executions.map((e) => (
          <li key={e.id} style={{ display: "block", opacity: e.status === "ACTIVE" ? 1 : 0.55 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span><b>Prevista {fdate(e.dueDate)}</b> · executada em {fdate(e.executedOn)} por {e.executedBy}{e.actualCost !== null && <> · {brl(e.actualCost)}</>}{e.status !== "ACTIVE" && <span className="badge badge-off" style={{ marginLeft: 6 }}>anulada: {e.voidReason}</span>}</span>
              {can.write && e.status === "ACTIVE" && <span className="actions"><button className="btn btn-sm" onClick={() => setEv({ exec: e.id, desc: "", err: "" })}>Anexar comprovação</button><button className="btn btn-sm btn-quiet" onClick={() => setVoidSt({ id: e.id, values: { reason: "" } })}>Anular</button></span>}
            </div>
            {e.notes && <div className="sub prewrap">{e.notes}</div>}
            {e.evidences.map((v) => <div key={v.id} className="sub">📎 {v.description}{v.hasFile && <> · <a href={`/api/maintenance-evidences/${v.id}`} target="_blank" rel="noreferrer">{v.fileName}</a> ({fsize(v.sizeBytes ?? 0)})</>} — {v.by}, {fdt(v.at)}</div>)}
            {ev?.exec === e.id && <form onSubmit={upload} className="grid" style={{ marginTop: 8 }}>
              <div className="c6"><TextField label="Descrição da comprovação" name="evDesc" required value={ev.desc} onChange={(x) => setEv({ ...ev, desc: x, err: "" })} error={ev.err} maxLength={2000} /></div>
              <div className="c4 field"><label htmlFor="ev-file" className="lbl">Arquivo (opcional)</label><input id="ev-file" ref={fileRef} type="file" accept={ACCEPT} className="input" /></div>
              <div className="c2" style={{ alignSelf: "end", paddingBottom: 4 }}><button className="btn btn-primary">Anexar</button></div>
            </form>}
            <div className="who">registrada por {e.by} em {fdt(e.at)}</div>
          </li>))}</ul>}
      </section>
      <section className="panel"><div className="sectionhead"><h2>Histórico</h2></div>
        <ul className="rowlist">{a.history.map((h) => (
          <li key={h.id} style={{ display: "block" }}><b>{ACTIONS[h.action] ?? h.action}</b> <span className="sub">por {h.by ?? "sistema"} em {fdt(h.at)}</span>
            {h.changes && h.action !== "CREATE" && <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{Object.entries(h.changes).filter(([k]) => LABELS[k]).map(([k, v]) => (
              <li key={k} className="sub">{LABELS[k]}: {v && typeof v === "object" && !Array.isArray(v) && "from" in (v as object) ? <>{show((v as { from: unknown }).from)} → <b>{show((v as { to: unknown }).to)}</b></> : <b>{show(v)}</b>}</li>))}</ul>}
          </li>))}</ul>
      </section>
      <FormModal wide title="Editar atividade" state={st} okMsg="Atividade salva." fields={activityFields(o.data, resps.data ?? [])} onClose={() => setSt(undefined)} onSaved={() => { setSt(undefined); reload(); }}
        submit={(v, id) => api(`/api/maintenance-activities/${id}`, { method: "PUT", body: v })} />
      <FormModal title="Anular execução" state={voidSt} okMsg="Execução anulada." onClose={() => setVoidSt(undefined)} onSaved={() => { setVoidSt(undefined); reload(); }}
        fields={[{ name: "reason", label: "Motivo", kind: "area", required: true, maxLength: 1000, hint: "A execução anulada continua registrada; a data volta a constar como não realizada." }]}
        submit={(v, id) => api(`/api/maintenance-executions/${id}/void`, { body: v })} />
    </div>
  );
}
