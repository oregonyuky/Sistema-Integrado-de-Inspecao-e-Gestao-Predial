"use client";
import { useState } from "react";
import { fdt } from "@/components/field-ui";
import { REPORT_SECTIONS, type TemplateSection } from "@/lib/report";
import { api, ApiError } from "@/ui/api";
import { ErrorBox, Loading, Modal, TextArea, TextField, useCan, useFetch, useToast } from "@/ui/kit";

type Tpl = { id: string; code: string; name: string; version: number; changeNote: string | null; builtin: boolean; createdAt: string; createdBy: string | null; sections: TemplateSection[] };

/** RF-088: modelo estruturado e versionado do laudo. Cada alteração gera uma nova versão; as anteriores ficam preservadas. */
export default function TemplatesPage() {
  const can = useCan(); const toast = useToast();
  const { data, error, loading, reload } = useFetch<Tpl[]>("/api/report-templates");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ base: Tpl; name: string; changeNote: string; sections: TemplateSection[] } | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState("");
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  const cur = data.find((t) => t.id === sel) ?? data[0];
  async function save(ev: React.FormEvent) {
    ev.preventDefault(); if (!edit) return;
    try { const r = await api<{ version: number }>(`/api/report-templates/${edit.base.id}/versions`, { body: { name: edit.name, changeNote: edit.changeNote, sections: edit.sections } }); toast.ok(`Versão ${r.version} criada.`); setEdit(null); setSel(null); reload(); }
    catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } }
  }
  return (
    <div className="stack">
      <div className="pagehead"><h1>Modelo de laudo</h1></div>
      <p className="muted" style={{ maxWidth: 820 }}>
        Estrutura do laudo de inspeção predial: treze seções fixas, cada uma preenchida com os dados do sistema. O administrador pode mudar o título e o texto de abertura de cada seção.
        Cada alteração cria uma <b>nova versão</b>. Laudos emitidos guardam a versão usada, e as versões anteriores não mudam.
      </p>
      <div className="toolbar" style={{ gap: 8, flexWrap: "wrap" }}>
        {data.map((t) => <button key={t.id} role="tab" aria-selected={t.id === cur.id} className={`btn btn-sm ${t.id === cur.id ? "btn-primary" : ""}`} onClick={() => setSel(t.id)}>v{t.version}</button>)}
        {can.admin && <button className="btn btn-sm" style={{ marginLeft: "auto" }} onClick={() => { setErrs({}); setTop(""); setEdit({ base: cur, name: cur.name, changeNote: "", sections: cur.sections.map((s) => ({ ...s })) }); }}>Criar nova versão a partir da v{cur.version}</button>}
      </div>
      <section className="panel">
        <div className="sectionhead"><h2>{cur.name} — versão {cur.version}</h2><span className="sub">{cur.builtin ? "Modelo padrão do sistema" : `por ${cur.createdBy} em ${fdt(cur.createdAt)}`}</span></div>
        {cur.changeNote && <p className="sub">Alteração: {cur.changeNote}</p>}
        <ol>{cur.sections.map((s) => (
          <li key={s.key} style={{ marginBottom: 6 }}><b>{s.title}</b> <span className="sub">({REPORT_SECTIONS.find((x) => x.key === s.key)?.rf})</span>{s.intro && <div className="sub prewrap">{s.intro}</div>}</li>))}</ol>
      </section>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Nova versão do modelo (a partir da v${edit?.base.version ?? ""})`} onSubmit={save} wide
        footer={<><button type="button" className="btn" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary">Criar versão</button></>}>
        {edit && <>
          {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
          <div className="grid">
            <div className="c6"><TextField label="Nome do modelo" name="name" required value={edit.name} onChange={(x) => setEdit({ ...edit, name: x })} error={errs.name} maxLength={200} /></div>
            <div className="c6"><TextField label="O que mudou nesta versão" name="changeNote" required value={edit.changeNote} onChange={(x) => setEdit({ ...edit, changeNote: x })} error={errs.changeNote} maxLength={1000} /></div>
          </div>
          {edit.sections.map((s, i) => (
            <div key={s.key} className="grid" style={{ borderTop: "1px solid var(--line, #ddd)", paddingTop: 8, marginTop: 8 }}>
              <div className="c4"><TextField label={`Seção ${i + 1} — título`} name={`t-${s.key}`} required value={s.title} onChange={(x) => setEdit({ ...edit, sections: edit.sections.map((y, j) => (j === i ? { ...y, title: x } : y)) })} maxLength={200} /></div>
              <div className="c8"><TextArea label="Texto de abertura (opcional)" name={`i-${s.key}`} value={s.intro ?? ""} onChange={(x) => setEdit({ ...edit, sections: edit.sections.map((y, j) => (j === i ? { ...y, intro: x } : y)) })} maxLength={4000} /></div>
            </div>))}
        </>}
      </Modal>
    </div>
  );
}
