"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { ComponentModal, type CompData } from "@/components/ComponentModal";
import { CriterionModal } from "@/components/CatalogModals";
import type { Criterion } from "@/components/catalog-types";
import { Empty, ErrorBox, Loading, SelectField, StatusBadge, TextField, useAction, useCan, useConfirm, useFetch, useToast } from "@/ui/kit";
import { ValidityBadge, type Validity } from "@/components/doc-ui";
import { criterionResponseLabels, interventionProgressLabels } from "@/lib/labels";

type Field = { id: string; code: string; label: string; kind: "TEXT" | "NUMBER" | "DATE" | "BOOLEAN" | "SELECT"; unit: string | null; options: string[]; required: boolean };
type Inherited = { id: string; code: string; label: string; responseType: keyof typeof criterionResponseLabels; required: boolean; unit: string | null; options: string[]; excluded: boolean; exclusionReason: string | null };
type Detail = CompData & {
  publicCode: string; status: "ACTIVE" | "INACTIVE"; deactivatedAt: string | null; params: Record<string, unknown>;
  system: { name: string } | null; subsystem: { name: string } | null; location: { id: string; name: string; path: string[] | null } | null;
  locationSystem: { id: string; systemName: string; integratedName: string | null; status: string } | null;
  norms: { linkId: string; inheritedFrom: string | null; sectionRef: string; sectionTitle: string; edition: string; normCode: string }[];
  fields: Field[];
  inspection: { inherited: Inherited[]; own: (Criterion & { componentId: string })[] };
  photos: { id: string; fileName: string; caption: string | null; url: string; createdAt: string }[];
  documents: { id: string; title: string; type: string; validity: Validity; via: "COMPONENT" | "SYSTEM" }[];
  interventions: { id: string; name: string; type: string; progress: keyof typeof interventionProgressLabels; startDate: string | null; endDate: string | null; status: string }[];
};
type Hist = { items: { id: string; action: string; createdAt: string; user: string | null }[]; sources: { cadastro: boolean; inspecoes: boolean; ocorrencias: boolean } };
const actionLabels: Record<string, string> = {
  CREATE: "Cadastro", UPDATE: "Edição", DEACTIVATE: "Desativação", REACTIVATE: "Reativação", PARAMS: "Parametrização atualizada",
  CRITERION_ADD: "Critério próprio adicionado", CRITERION_UPDATE: "Critério próprio editado", CRITERION_DEACTIVATE: "Critério próprio desativado", CRITERION_REACTIVATE: "Critério próprio reativado",
  CRITERION_EXCLUDE: "Critério do tipo dispensado", CRITERION_INCLUDE: "Critério do tipo voltou a ser exigido", PHOTO_ADD: "Foto adicionada", PHOTO_REMOVE: "Foto removida", PHOTO_RESTORE: "Foto restaurada",
};
const fmt = (d: string) => new Date(d).toLocaleString("pt-BR");
const fdate = (d: string | null) => (d ? new Date(d.slice(0, 10) + "T00:00:00").toLocaleDateString("pt-BR") : "");
const showVal = (f: Field, v: unknown) => v === undefined || v === null || v === "" ? null : f.kind === "BOOLEAN" ? (v ? "Sim" : "Não") : f.kind === "DATE" ? fdate(String(v)) : `${String(v).replace(".", ",")}${f.unit ? ` ${f.unit}` : ""}`;

export default function ComponentDetailPage({ params }: { params: Promise<{ cid: string }> }) {
  const { cid } = use(params); const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const toast = useToast(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Detail>(`/api/components/${cid}`);
  const hist = useFetch<Hist>(`/api/components/${cid}/history`);
  const [edit, setEdit] = useState(false);
  const [paramEdit, setParamEdit] = useState(false); const [pv, setPv] = useState<Record<string, string>>({}); const [perr, setPerr] = useState<Record<string, string>>({});
  const [crit, setCrit] = useState<Criterion | null | undefined>(undefined);
  const [caption, setCaption] = useState(""); const fileRef = useRef<HTMLInputElement>(null); const [uploading, setUploading] = useState(false);
  const reloadAll = () => { reload(); hist.reload(); };
  useEffect(() => { if (data && !paramEdit) setPv(Object.fromEntries(data.fields.map((f) => [f.code, data.params[f.code] === undefined || data.params[f.code] === null ? "" : String(data.params[f.code])]))); }, [data, paramEdit]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const editable = can.write && project.status === "ACTIVE" && data.status === "ACTIVE";
  const row = (k: string, v: React.ReactNode) => <><dt>{k}</dt><dd>{v || <span className="muted">Não informado</span>}</dd></>;
  const missing = data.fields.filter((f) => f.required && showVal(f, data.params[f.code]) === null).length;

  async function saveParams(e: React.FormEvent) {
    e.preventDefault(); setPerr({});
    const params: Record<string, unknown> = {};
    for (const f of data!.fields) { const x = pv[f.code] ?? ""; params[f.code] = f.kind === "BOOLEAN" ? (x === "" ? null : x === "true") : x; }
    try { await api(`/api/components/${cid}/params`, { method: "PUT", body: { params } }); toast.ok("Parametrização salva."); setParamEdit(false); reloadAll(); }
    catch (x) { if (x instanceof ApiError) { setPerr(Object.fromEntries(Object.entries(x.fields).map(([k, v]) => [k.replace(/^params\./, ""), v]))); toast.bad(x.message); } }
  }
  async function exclude(k: Inherited) {
    if (k.excluded) { await run(() => api(`/api/components/${cid}/exclusions/${k.id}`, { method: "DELETE" }), "Critério volta a ser exigido."); return reloadAll(); }
    const r = await confirm({ title: `Dispensar “${k.label}” para este componente?`, confirmLabel: "Dispensar", reasonLabel: "Motivo (opcional)", message: "O critério continua valendo para os outros componentes do tipo." });
    if (!r.ok) return;
    await run(() => api(`/api/components/${cid}/exclusions/${k.id}`, { body: { reason: r.reason } }), "Critério dispensado."); reloadAll();
  }
  async function upload() {
    const f = fileRef.current?.files?.[0]; if (!f) return toast.bad("Escolha uma imagem.");
    const fd = new FormData(); fd.append("file", f); fd.append("caption", caption);
    setUploading(true);
    try {
      await api(`/api/components/${cid}/photos`, { form: fd });
      toast.ok("Foto adicionada."); setCaption(""); if (fileRef.current) fileRef.current.value = ""; reloadAll();
    } catch (x) { toast.bad(x instanceof ApiError ? x.message : "Não foi possível enviar."); }
    setUploading(false);
  }
  async function removePhoto(id: string) {
    const r = await confirm({ title: "Remover esta foto?", danger: true, confirmLabel: "Remover", message: "A foto deixa de aparecer na ficha. O arquivo continua guardado no histórico." });
    if (!r.ok) return;
    await run(() => api(`/api/component-photos/${id}/deactivate`, { method: "POST" }), "Foto removida."); reloadAll();
  }
  const inputFor = (f: Field) => {
    const val = pv[f.code] ?? ""; const on = (x: string) => { setPv((o) => ({ ...o, [f.code]: x })); setPerr((o) => ({ ...o, [f.code]: "" })); };
    const label = `${f.label}${f.unit ? ` (${f.unit})` : ""}`;
    if (f.kind === "SELECT") return <SelectField label={label} name={f.code} required={f.required} value={val} onChange={on} error={perr[f.code]} options={f.options.map((o) => [o, o])} placeholder="Não informado" />;
    if (f.kind === "BOOLEAN") return <SelectField label={label} name={f.code} required={f.required} value={val} onChange={on} error={perr[f.code]} options={[["true", "Sim"], ["false", "Não"]]} placeholder="Não informado" />;
    return <TextField label={label} name={f.code} required={f.required} value={val} onChange={on} error={perr[f.code]} type={f.kind === "DATE" ? "date" : "text"} inputMode={f.kind === "NUMBER" ? "decimal" : undefined} maxLength={500} />;
  };

  return (
    <div className="stack">
      <nav className="crumbs" aria-label="Voltar"><Link href={`/empreendimentos/${project.id}/componentes`}>← Componentes</Link> · <Link href={`/empreendimentos/${project.id}/estrutura`}>Ver na estrutura</Link></nav>
      <section className="panel">
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div><h2 style={{ margin: 0 }}>{data.name}</h2><div className="meta"><span className="nh">NH05</span><span className="mono" title="Identificador único e imutável">{data.publicCode}</span><StatusBadge status={data.status} /></div></div>
          {editable && <button className="btn btn-primary" onClick={() => setEdit(true)}>Editar</button>}
        </div>
        {data.status === "INACTIVE" && <div className="alert alert-warn" style={{ margin: "12px 0" }}>Componente desativado{data.deactivatedAt ? ` em ${fmt(data.deactivatedAt)}` : ""}. Continua consultável, com todo o histórico.</div>}
        <dl className="kv" style={{ marginTop: 14 }}>
          {row("Local", data.location ? (data.location.path ?? [data.location.name]).join(" › ") : null)}
          {row("Sistema (NH03)", data.locationSystem ? <>{data.locationSystem.systemName}{data.locationSystem.integratedName && <span className="muted"> · integrado em “{data.locationSystem.integratedName}”</span>}</> : [data.system?.name, data.subsystem?.name].filter(Boolean).join(" › "))}
          {row("Tipo (NH04)", data.type?.name)}
          {row("Plaqueta / TAG", data.tag)}{row("Fabricante", data.manufacturer)}{row("Modelo", data.model)}{row("Nº de série", data.serialNumber)}
          {row("Instalado em", fdate(data.installedOn))}
          {row("Descrição", data.description)}{row("Observações", data.notes)}
        </dl>
        {!data.locationSystem && <p className="hint" style={{ marginTop: 8 }}>Este componente ainda não está ligado a um sistema de pavimento. Use Editar para escolher “Pavimento › sistema”.</p>}
      </section>

      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><h2>Parametrização do componente</h2>
          {missing > 0 && <span className="badge badge-warn">{missing} campo(s) obrigatório(s) pendente(s)</span>}</div>
        <p className="muted" style={{ marginBottom: 10 }}>Dados técnicos definidos no catálogo para o tipo “{data.type?.name}”, usados no controle de patologias e nos relatórios de inspeção.</p>
        {!data.fields.length ? <p className="muted">O tipo ainda não tem campos técnicos. Defina-os no <Link href="/catalogo">Catálogo técnico</Link> (aba Campos técnicos).</p>
          : paramEdit ? (
            <form onSubmit={saveParams} noValidate>
              <div className="grid">{data.fields.map((f) => <div key={f.id} className="c6">{inputFor(f)}</div>)}</div>
              <div className="actions" style={{ marginTop: 12 }}><button className="btn btn-primary">Salvar</button><button type="button" className="btn" onClick={() => { setParamEdit(false); setPerr({}); }}>Cancelar</button></div>
            </form>
          ) : (<>
            <dl className="kv">{data.fields.map((f) => <span key={f.id} style={{ display: "contents" }}>{row(f.label + (f.required ? " *" : ""), showVal(f, data.params[f.code]))}</span>)}</dl>
            {editable && <div className="actions" style={{ marginTop: 12 }}><button className="btn btn-sm btn-primary" onClick={() => setParamEdit(true)}>Preencher / editar</button></div>}
          </>)}
      </section>

      <section className="panel"><h2>Parametrização da inspeção</h2>
        <p className="muted" style={{ marginBottom: 10 }}>Critérios conforme a normativa vigente. O componente herda os critérios do tipo e pode ter critérios próprios.</p>
        {!data.inspection.inherited.length && !data.inspection.own.length ? <p className="muted">Nenhum critério. Configure-os no Catálogo técnico ou adicione um critério próprio.</p> : (
          <ul className="rowlist">
            {data.inspection.inherited.map((k) => (
              <li key={k.id} style={{ opacity: k.excluded ? 0.6 : 1 }}>
                <div style={{ minWidth: 0 }}><b style={k.excluded ? { textDecoration: "line-through" } : undefined}>{k.label}</b>{k.required && !k.excluded && <span className="req"> *</span>}
                  <div className="sub muted">{criterionResponseLabels[k.responseType]}{k.unit ? ` (${k.unit})` : ""}{k.options.length ? `: ${k.options.join(" / ")}` : ""}{k.excluded && k.exclusionReason ? ` · dispensado: ${k.exclusionReason}` : ""}</div></div>
                <span className="actions"><span className={`badge ${k.excluded ? "badge-off" : "badge-plain"}`}>{k.excluded ? "Dispensado" : "Herdado do tipo"}</span>
                  {editable && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => exclude(k)}>{k.excluded ? "Voltar a exigir" : "Dispensar"}</button>}</span>
              </li>))}
            {data.inspection.own.map((k) => (
              <li key={k.id} style={{ opacity: k.status === "INACTIVE" ? 0.6 : 1 }}>
                <div style={{ minWidth: 0 }}><b>{k.label}</b>{k.required && <span className="req"> *</span>}
                  <div className="sub muted"><span className="mono">{k.code}</span> · {criterionResponseLabels[k.responseType]}{k.unit ? ` (${k.unit})` : ""}{k.options.length ? `: ${k.options.join(" / ")}` : ""}{k.status === "INACTIVE" ? " · inativo" : ""}</div></div>
                <span className="actions"><span className="badge badge-warn">Só deste componente</span>
                  {editable && <><button className="btn btn-quiet btn-sm" onClick={() => setCrit(k)}>Editar</button>
                    <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/component-criteria/${k.id}/${k.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" })); reloadAll(); }}>{k.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></>}</span>
              </li>))}
          </ul>)}
        {editable && <div className="actions" style={{ marginTop: 12 }}><button className="btn btn-sm btn-primary" onClick={() => setCrit(null)}>+ Critério só deste componente</button></div>}
      </section>

      <section className="panel"><h2>Fotos de identificação</h2>
        <p className="muted" style={{ marginBottom: 10 }}>Fotos para identificar o componente. O registro fotográfico da inspeção será feito no módulo de inspeções (ainda não implementado).</p>
        {!data.photos.length ? <p className="muted">Nenhuma foto.</p> : (
          <div className="photos">{data.photos.map((p) => (
            <figure key={p.id}><a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.caption ?? p.fileName} loading="lazy" /></a>
              <figcaption><span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{p.caption ?? p.fileName}</span>{editable && <button className="btn btn-quiet btn-sm" onClick={() => removePhoto(p.id)} aria-label={`Remover foto ${p.caption ?? p.fileName}`}>Remover</button>}</figcaption></figure>))}</div>)}
        {editable && <div className="grid" style={{ marginTop: 12, alignItems: "end" }}>
          <div className="c6 field"><label htmlFor="photo-file" className="lbl">Imagem (PNG, JPG ou WEBP, até 15 MB)</label><input id="photo-file" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="input" /></div>
          <div className="c4"><TextField label="Legenda" name="caption" value={caption} onChange={setCaption} maxLength={300} placeholder="Ex.: Face norte" /></div>
          <div className="c3"><button type="button" className="btn btn-primary" disabled={uploading} onClick={upload}>{uploading ? "Enviando…" : "Adicionar foto"}</button></div>
        </div>}
      </section>

      <section className="panel"><h2>Documentos</h2>
        {!data.documents.length ? <p className="muted">Nenhum documento vinculado a este componente ou ao sistema dele.</p> : (
          <ul className="rowlist">{data.documents.map((d) => (
            <li key={d.id}><span><Link href={`/empreendimentos/${project.id}/documentos/${d.id}`}><b>{d.title}</b></Link> <span className="muted">· {d.type} · {d.via === "COMPONENT" ? "vinculado ao componente" : "vinculado ao sistema"}</span></span>
              <ValidityBadge v={d.validity} /></li>))}</ul>)}
        <div className="actions" style={{ marginTop: 10 }}><Link className="btn btn-sm" href={`/empreendimentos/${project.id}/documentos`}>Ir para Documentos</Link></div>
      </section>

      <section className="panel"><h2>Intervenções</h2>
        {!data.interventions.length ? <p className="muted">Nenhuma intervenção vinculada a este componente.</p> : (
          <ul className="rowlist">{data.interventions.map((i) => (
            <li key={i.id}><span><b>{i.name}</b> <span className="muted">· {i.type}{i.startDate ? ` · ${fdate(i.startDate)}` : ""}{i.endDate ? ` a ${fdate(i.endDate)}` : ""}</span></span>
              <span className="badge badge-plain">{interventionProgressLabels[i.progress]}{i.status === "INACTIVE" ? " · inativa" : ""}</span></li>))}</ul>)}
        <div className="actions" style={{ marginTop: 10 }}><Link className="btn btn-sm" href={`/empreendimentos/${project.id}/intervencoes`}>Ir para Intervenções</Link></div>
      </section>

      <section className="panel"><h2>Normas aplicáveis</h2>
        {!data.norms.length ? <p className="muted">Nenhuma norma vinculada ao tipo, subsistema ou sistema deste componente.</p> : (
          <ul style={{ margin: 0, paddingLeft: 20 }}>{data.norms.map((n) => (<li key={n.linkId}><b>{n.normCode}</b> (ed. {n.edition}) — seção {n.sectionRef}: {n.sectionTitle}{n.inheritedFrom && <span className="muted"> · herdada de {n.inheritedFrom}</span>}</li>))}</ul>)}
      </section>

      <section className="panel"><h2>Histórico do componente</h2>
        {hist.data && !hist.data.sources.inspecoes && <div className="alert alert-info" style={{ marginBottom: 12 }}>Por enquanto o histórico mostra as alterações de cadastro, parametrização e fotos. Inspeções e ocorrências aparecerão aqui quando esses módulos forem implementados.</div>}
        {hist.error ? <ErrorBox error={hist.error} onRetry={hist.reload} /> : !hist.data ? <Loading /> : !hist.data.items.length ? <Empty title="Sem registros" /> : (
          <ol className="timeline">{hist.data.items.map((h) => (<li key={h.id} className="tl"><b>{actionLabels[h.action] ?? h.action}</b> <span className="muted">· {fmt(h.createdAt)}{h.user ? ` · ${h.user}` : ""}</span></li>))}</ol>)}
      </section>
      <ComponentModal projectId={project.id} open={edit} component={data} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reloadAll(); }} />
      <CriterionModal typeId={data.type?.id ?? ""} state={crit} createUrl={`/api/components/${cid}/criteria`} updateBase="/api/component-criteria" onClose={() => setCrit(undefined)} onSaved={() => { setCrit(undefined); reloadAll(); }} />
    </div>
  );
}
