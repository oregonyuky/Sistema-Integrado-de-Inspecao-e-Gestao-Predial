"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { OptionSelect, type Opt } from "@/components/OptionSelect";
import { Empty, ErrorBox, Loading, Modal, SelectField, StatusBadge, TextArea, TextField, opts, useAction, useCan, useConfirm, useDebounced, useFetch, useToast } from "@/ui/kit";
import { interventionProgressLabels } from "@/lib/labels";

type Interv = {
  id: string; name: string; description: string | null; notes: string | null; type: { id: string; code: string; name: string }; location: { id: string; code: string; name: string } | null;
  startDate: string | null; endDate: string | null; progress: keyof typeof interventionProgressLabels; status: "ACTIVE" | "INACTIVE";
  areas: { id: string; categoryId: string; categoryName: string; areaM2: number | null; description: string | null }[]; totalAreaM2: number;
  components: { id: string; publicCode: string; name: string; status: string }[];
};
type Comp = { id: string; publicCode: string; name: string; type: { name: string } | null; location: { name: string; path: string[] | null } | null; status: string };
const fdate = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("pt-BR") : "");
const area = (n: number | null) => (n === null ? "" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m²`);
const progressBadge: Record<string, string> = { PLANNED: "badge-plain", IN_PROGRESS: "badge-warn", DONE: "badge-ok", CANCELLED: "badge-off" };

export default function InterventionsPage() {
  const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const [typeId, setTypeId] = useState(""); const [status, setStatus] = useState("ACTIVE");
  const types = useFetch<Opt[]>(`/api/options${qs({ list: "INTERVENTION_TYPE" })}`);
  const { data, error, loading, reload } = useFetch<Interv[]>(`/api/projects/${project.id}/interventions${qs({ typeId, status })}`);
  const [modal, setModal] = useState<Interv | null | undefined>(undefined);
  const editable = can.write && project.status === "ACTIVE";
  async function toggle(i: Interv) {
    if (i.status === "ACTIVE") {
      const r = await confirm({ title: `Desativar “${i.name}”?`, danger: true, confirmLabel: "Desativar", message: "A intervenção sai da lista, mas continua guardada com áreas, componentes e histórico. É possível reativar depois." });
      if (!r.ok) return;
    }
    await run(() => api(`/api/interventions/${i.id}/${i.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), i.status === "ACTIVE" ? "Intervenção desativada." : "Intervenção reativada.");
    reload();
  }
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Atividades realizadas no empreendimento: manutenção, reforma, demolição e ampliação (obra nova que aumenta a área coberta). Cada intervenção pode ter áreas por categoria e ser ligada aos componentes em que é feita.</p>
      <div className="toolbar">
        <SelectField label="Tipo" name="typeId" value={typeId} onChange={setTypeId} options={(types.data ?? []).map((t) => [t.id, t.name])} placeholder="Todos" />
        <SelectField label="Situação do registro" name="status" value={status} onChange={setStatus} options={[["ACTIVE", "Ativas"], ["INACTIVE", "Inativas"], ["ALL", "Todas"]]} />
        {editable && <button className="btn btn-primary" onClick={() => setModal(null)}>Nova intervenção</button>}
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? (
        <Empty title="Nenhuma intervenção registrada">{editable ? "Registre, por exemplo, a “Ampliação 1” com a área coberta e o subsolo construídos." : "Nada por aqui ainda."}</Empty>
      ) : data.map((i) => (
        <section key={i.id} className="panel" style={i.status === "INACTIVE" ? { opacity: 0.7 } : undefined}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0 }}>{i.name}</h2>
              <div className="meta"><span className="badge badge-plain">{i.type.name}</span><span className={`badge ${progressBadge[i.progress]}`}>{interventionProgressLabels[i.progress]}</span>
                {(i.startDate || i.endDate) && <span>{fdate(i.startDate) || "?"} a {fdate(i.endDate) || "em aberto"}</span>}{i.location && <span>Local: {i.location.name}</span>}{i.status === "INACTIVE" && <StatusBadge status="INACTIVE" />}</div>
            </div>
            {editable && <div className="actions">{i.status === "ACTIVE" && <button className="btn btn-sm" onClick={() => setModal(i)}>Editar</button>}
              <button className="btn btn-sm" disabled={busy} onClick={() => toggle(i)}>{i.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></div>}
          </div>
          {i.description && <p style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>{i.description}</p>}
          <div className="cols" style={{ marginTop: 12 }}>
            <div><h3>Áreas por categoria</h3>
              {!i.areas.length ? <p className="muted">Nenhuma área informada.</p> : (
                <div className="tablewrap"><table className="t"><thead><tr><th>Categoria</th><th>Área</th><th>Descrição</th></tr></thead><tbody>
                  {i.areas.map((a) => <tr key={a.id}><td>{a.categoryName}</td><td>{area(a.areaM2)}</td><td>{a.description}</td></tr>)}
                  <tr><td><b>Total</b></td><td><b>{area(i.totalAreaM2)}</b></td><td></td></tr>
                </tbody></table></div>)}</div>
            <div><h3>Componentes (itens da parametrização)</h3>
              {!i.components.length ? <p className="muted">Nenhum componente vinculado.</p> : (
                <ul className="rowlist">{i.components.map((c) => <li key={c.id}><Link href={`/empreendimentos/${project.id}/componentes/${c.id}`}><span className="mono">{c.publicCode}</span> {c.name}</Link>{c.status !== "ACTIVE" && <span className="badge badge-off">inativo</span>}</li>)}</ul>)}</div>
          </div>
        </section>))}
      <InterventionModal projectId={project.id} state={modal} onClose={() => setModal(undefined)} onSaved={() => { setModal(undefined); reload(); }} />
    </div>
  );
}

type AreaRow = { categoryId: string; areaM2: string; description: string };
function InterventionModal({ projectId, state, onClose, onSaved }: { projectId: string; state: Interv | null | undefined; onClose: () => void; onSaved: () => void }) {
  const open = state !== undefined; const edit = state ?? null; const toast = useToast();
  const [v, setV] = useState<Record<string, string>>({}); const [areas, setAreas] = useState<AreaRow[]>([]); const [comps, setComps] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const tree = useFetch<{ locations: { id: string; name: string; status: string }[] }>(open ? `/api/projects/${projectId}/tree` : null);
  const list = useFetch<{ items: Comp[] }>(open ? `/api/projects/${projectId}/components${qs({ q: dq, pageSize: 100 })}` : null);
  useEffect(() => {
    if (!open) return; setErrs({}); setTop(""); setBusy(false); setQ("");
    setV({ typeId: edit?.type.id ?? "", name: edit?.name ?? "", progress: edit?.progress ?? "PLANNED", startDate: edit?.startDate ?? "", endDate: edit?.endDate ?? "", locationId: edit?.location?.id ?? "", description: edit?.description ?? "", notes: edit?.notes ?? "" });
    setAreas(edit?.areas.map((a) => ({ categoryId: a.categoryId, areaM2: a.areaM2 === null ? "" : String(a.areaM2).replace(".", ","), description: a.description ?? "" })) ?? []);
    setComps(edit?.components.map((c) => c.id) ?? []);
    /* eslint-disable-next-line */
  }, [open]);
  const set = (k: string) => (x: string) => { setV((o) => ({ ...o, [k]: x })); setErrs((o) => ({ ...o, [k]: "" })); };
  const setArea = (i: number, k: keyof AreaRow, x: string) => setAreas((a) => a.map((r, j) => (j === i ? { ...r, [k]: x } : r)));
  const known = useMemo(() => new Map([...(edit?.components ?? []).map((c) => [c.id, `${c.publicCode} ${c.name}`] as [string, string]), ...(list.data?.items ?? []).map((c) => [c.id, `${c.publicCode} ${c.name}`] as [string, string])]), [edit, list.data]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!v.typeId) er.typeId = "Selecione o tipo."; if (!v.name?.trim()) er.name = "Campo obrigatório.";
    areas.forEach((a, i) => { if (!a.categoryId) er[`areas.${i}.categoryId`] = "Selecione a categoria."; });
    setErrs(er); if (Object.keys(er).length) return setTop("Revise os campos destacados.");
    setBusy(true); setTop("");
    const body = { ...v, locationId: v.locationId || null, areas, componentIds: comps };
    try {
      if (edit) await api(`/api/interventions/${edit.id}`, { method: "PUT", body }); else await api(`/api/projects/${projectId}/interventions`, { body });
      toast.ok(edit ? "Intervenção atualizada." : "Intervenção registrada."); onSaved();
    } catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={edit ? "Editar intervenção" : "Nova intervenção"} onSubmit={submit} wide
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        <div className="c6"><OptionSelect list="INTERVENTION_TYPE" label="Tipo de intervenção" name="typeId" required value={v.typeId ?? ""} onChange={set("typeId")} error={errs.typeId} newLabel="Novo tipo de intervenção"
          keep={edit ? { id: edit.type.id, name: edit.type.name } : null} /></div>
        <div className="c6"><TextField label="Nome" name="name" required value={v.name ?? ""} onChange={set("name")} error={errs.name} maxLength={200} placeholder="Ex.: Ampliação 1" /></div>
        <div className="c4"><SelectField label="Situação" name="progress" value={v.progress ?? "PLANNED"} onChange={set("progress")} error={errs.progress} options={opts(interventionProgressLabels)} /></div>
        <div className="c4"><TextField label="Início" name="startDate" type="date" value={v.startDate ?? ""} onChange={set("startDate")} error={errs.startDate} /></div>
        <div className="c4"><TextField label="Término" name="endDate" type="date" value={v.endDate ?? ""} onChange={set("endDate")} error={errs.endDate} /></div>
        <div style={{ gridColumn: "span 12" }}><SelectField label="Local principal (opcional)" name="locationId" value={v.locationId ?? ""} onChange={set("locationId")} error={errs.locationId}
          options={(tree.data?.locations ?? []).filter((l) => l.status === "ACTIVE" || l.id === edit?.location?.id).map((l) => [l.id, l.name])} placeholder="Não informado" /></div>
        <fieldset style={{ gridColumn: "span 12", border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Áreas por categoria</legend>
          {errs.areas && <p className="err" role="alert">{errs.areas}</p>}
          {areas.map((a, i) => (
            <div key={i} className="grid" style={{ marginBottom: 8, alignItems: "end" }}>
              <div className="c5"><OptionSelect list="AREA_CATEGORY" label="Categoria" name={`cat-${i}`} required value={a.categoryId} onChange={(x) => setArea(i, "categoryId", x)} error={errs[`areas.${i}.categoryId`]} newLabel="Nova categoria" /></div>
              <div className="c3"><TextField label="Área (m²)" name={`area-${i}`} value={a.areaM2} onChange={(x) => setArea(i, "areaM2", x)} error={errs[`areas.${i}.areaM2`]} inputMode="decimal" /></div>
              <div className="c3"><TextField label="Descrição" name={`adesc-${i}`} value={a.description} onChange={(x) => setArea(i, "description", x)} maxLength={1000} /></div>
              <div style={{ gridColumn: "span 1" }}><button type="button" className="btn btn-quiet btn-sm" aria-label={`Remover categoria ${i + 1}`} onClick={() => setAreas((x) => x.filter((_, j) => j !== i))}>Remover</button></div>
            </div>))}
          <button type="button" className="btn btn-sm" onClick={() => setAreas((x) => [...x, { categoryId: "", areaM2: "", description: "" }])}>+ Adicionar categoria de área</button>
        </fieldset>
        <fieldset style={{ gridColumn: "span 12", border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Componentes onde a intervenção é realizada</legend>
          {comps.length > 0 && <div className="actions" style={{ marginBottom: 8 }}>{comps.map((id) => <span key={id} className="badge badge-plain">{known.get(id) ?? id}<button type="button" className="btn btn-quiet btn-sm" aria-label="Desvincular" onClick={() => setComps((c) => c.filter((x) => x !== id))}>×</button></span>)}</div>}
          {errs.componentIds && <p className="err" role="alert">{errs.componentIds}</p>}
          <TextField label="Buscar componente" name="cq" value={q} onChange={setQ} placeholder="Nome, plaqueta ou ID (CMP-…)" />
          <div className="tablewrap" style={{ marginTop: 8, maxHeight: 200, overflow: "auto" }}>
            {!list.data ? <p className="muted" style={{ padding: 12 }}>Carregando…</p> : !list.data.items.length ? <p className="muted" style={{ padding: 12 }}>Nenhum componente ativo encontrado.</p> : (
              <table className="t"><tbody>{list.data.items.map((c) => (
                <tr key={c.id}><td style={{ width: 32 }}><input type="checkbox" aria-label={`Vincular ${c.name}`} checked={comps.includes(c.id)} onChange={(e) => setComps((x) => (e.target.checked ? [...x, c.id] : x.filter((y) => y !== c.id)))} /></td>
                  <td><span className="mono">{c.publicCode}</span> {c.name}<div className="sub muted">{c.type?.name}{c.location ? ` · ${(c.location.path ?? [c.location.name]).join(" › ")}` : ""}</div></td></tr>))}</tbody></table>)}
          </div>
        </fieldset>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Descrição" name="description" value={v.description ?? ""} onChange={set("description")} error={errs.description} maxLength={4000} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Observações" name="notes" value={v.notes ?? ""} onChange={set("notes")} error={errs.notes} maxLength={4000} /></div>
      </div>
    </Modal>
  );
}
