"use client";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/ui/api";
import { Modal, SelectField, TextArea, TextField, opts, useFetch, useToast } from "@/ui/kit";
import { anamnesisCategoryLabels, evaluationKindLabels, evaluationRatingLabels, priorityLabels } from "@/lib/labels";
import { todayISO } from "@/lib/dates";

export type Evaluation = {
  id: string; kind: keyof typeof evaluationKindLabels; title: string; campaignRef: string | null; evaluatedOn: string; rating: keyof typeof evaluationRatingLabels | null;
  basis: string | null; occupation: string | null; unavailableInfo: string | null; limitations: string | null; conclusion: string | null;
  evaluationStatus: "DRAFT" | "FINAL"; finalizedAt: string | null; status: "ACTIVE" | "INACTIVE";
  recommendations: { id: string; text: string; priority: keyof typeof priorityLabels }[];
  documents: { id: string; title: string; status: string }[]; anamnesis: { id: string; title: string; category: keyof typeof anamnesisCategoryLabels; status: string }[];
};
type Rec = { text: string; priority: string };
const s = (x: unknown) => (x === null || x === undefined ? "" : String(x));

/** RF-170/171: rascunho da avaliação (manutenção ou uso) com fontes consideradas e recomendações. */
export function EvaluationModal({ projectId, state, onClose, onSaved }: {
  projectId: string; state: { kind: Evaluation["kind"]; edit: Evaluation | null } | null; onClose: () => void; onSaved: (id: string) => void;
}) {
  const open = !!state; const edit = state?.edit ?? null; const kind = state?.kind ?? "MAINTENANCE"; const toast = useToast();
  const docs = useFetch<{ items: { id: string; title: string; documentType: { name: string } }[] }>(open ? `/api/projects/${projectId}/documents` : null);
  const ana = useFetch<{ id: string; title: string; category: keyof typeof anamnesisCategoryLabels }[]>(open ? `/api/projects/${projectId}/anamnesis` : null);
  const [v, setV] = useState<Record<string, string>>({}); const [recs, setRecs] = useState<Rec[]>([]); const [docIds, setDocIds] = useState<string[]>([]); const [anIds, setAnIds] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return; setErrs({}); setTop(""); setBusy(false);
    setV({
      title: s(edit?.title ?? `${evaluationKindLabels[kind]} — ${new Date().getFullYear()}`), campaignRef: s(edit?.campaignRef), evaluatedOn: s(edit?.evaluatedOn ?? todayISO()), rating: s(edit?.rating),
      basis: s(edit?.basis), occupation: s(edit?.occupation), unavailableInfo: s(edit?.unavailableInfo), limitations: s(edit?.limitations), conclusion: s(edit?.conclusion),
    });
    setRecs(edit?.recommendations.map((r) => ({ text: r.text, priority: r.priority })) ?? []);
    setDocIds(edit?.documents.map((d) => d.id) ?? []); setAnIds(edit?.anamnesis.map((a) => a.id) ?? []);
    /* eslint-disable-next-line */
  }, [open]);
  const set = (k: string) => (x: string) => { setV((o) => ({ ...o, [k]: x })); setErrs((o) => ({ ...o, [k]: "" })); };
  const toggle = (arr: string[], setArr: (x: string[]) => void, id: string) => setArr(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!v.title?.trim()) { setErrs({ title: "Campo obrigatório." }); return setTop("Revise os campos destacados."); }
    setBusy(true); setTop("");
    const body = { ...v, kind, rating: v.rating || null, recommendations: recs.filter((r) => r.text.trim()), documentIds: docIds, anamnesisIds: anIds };
    try {
      const r = edit ? await api<{ id: string }>(`/api/evaluations/${edit.id}`, { method: "PUT", body }) : await api<{ id: string }>(`/api/projects/${projectId}/evaluations`, { body });
      toast.ok("Rascunho salvo."); onSaved(r.id);
    } catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  const isUse = kind === "USE";
  return (
    <Modal open={open} onClose={onClose} title={`${edit ? "Editar" : "Nova"} ${evaluationKindLabels[kind].toLowerCase()}`} onSubmit={submit} wide
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar rascunho"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <p className="hint" style={{ marginBottom: 10 }}>Você pode salvar incompleto. Para finalizar, são exigidos o conceito, a fundamentação e a conclusão. Depois de finalizada, a avaliação não muda mais.</p>
      <div className="grid">
        <div className="c8"><TextField label="Título" name="title" required value={v.title ?? ""} onChange={set("title")} error={errs.title} maxLength={200} /></div>
        <div className="c4"><TextField label="Data da avaliação" name="evaluatedOn" type="date" required value={v.evaluatedOn ?? ""} onChange={set("evaluatedOn")} error={errs.evaluatedOn} /></div>
        <div className="c6"><TextField label="Campanha / referência da inspeção" name="campaignRef" value={v.campaignRef ?? ""} onChange={set("campaignRef")} error={errs.campaignRef} maxLength={200} hint="Ex.: Inspeção predial 2026 (o cadastro de campanhas ainda não existe)." /></div>
        <div className="c6"><SelectField label="Conceito" name="rating" value={v.rating ?? ""} onChange={set("rating")} error={errs.rating} options={opts(evaluationRatingLabels)} placeholder="A definir" /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label={isUse ? "Fundamentação (projeto, manuais e ocupação observada)" : "Fundamentação (registros e evidências da manutenção)"} name="basis" value={v.basis ?? ""} onChange={set("basis")} error={errs.basis} maxLength={10000} /></div>
        {isUse && <div style={{ gridColumn: "span 12" }}><TextArea label="Ocupação e uso observados" name="occupation" value={v.occupation ?? ""} onChange={set("occupation")} error={errs.occupation} maxLength={4000} hint="Como a edificação está sendo usada e o que difere do previsto." /></div>}
        <div className="c6"><TextArea label="Informações indisponíveis" name="unavailableInfo" value={v.unavailableInfo ?? ""} onChange={set("unavailableInfo")} error={errs.unavailableInfo} maxLength={4000} hint="Documentos ou registros que não foram apresentados." /></div>
        <div className="c6"><TextArea label="Limitações da avaliação" name="limitations" value={v.limitations ?? ""} onChange={set("limitations")} error={errs.limitations} maxLength={4000} hint="Ex.: áreas sem acesso, unidades não vistoriadas." /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Conclusão" name="conclusion" value={v.conclusion ?? ""} onChange={set("conclusion")} error={errs.conclusion} maxLength={10000} /></div>
        <fieldset style={{ gridColumn: "span 12", border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Recomendações</legend>
          {recs.map((r, i) => (
            <div key={i} className="grid" style={{ marginBottom: 8, alignItems: "end" }}>
              <div className="c8"><TextField label={`Recomendação ${i + 1}`} name={`rec-${i}`} value={r.text} onChange={(x) => setRecs((a) => a.map((y, j) => (j === i ? { ...y, text: x } : y)))} maxLength={2000} error={errs[`recommendations.${i}.text`]} /></div>
              <div className="c2"><SelectField label="Prioridade" name={`prio-${i}`} value={r.priority} onChange={(x) => setRecs((a) => a.map((y, j) => (j === i ? { ...y, priority: x } : y)))} options={opts(priorityLabels)} /></div>
              <div className="c2"><button type="button" className="btn btn-quiet btn-sm" onClick={() => setRecs((a) => a.filter((_, j) => j !== i))} aria-label={`Remover recomendação ${i + 1}`}>Remover</button></div>
            </div>))}
          <button type="button" className="btn btn-sm" onClick={() => setRecs((a) => [...a, { text: "", priority: "MEDIUM" }])}>+ Adicionar recomendação</button>
        </fieldset>
        <fieldset className="c6" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Documentos considerados</legend>
          {errs.documentIds && <p className="err">{errs.documentIds}</p>}
          <div style={{ maxHeight: 180, overflow: "auto" }}>{!(docs.data?.items ?? []).length ? <p className="muted">Nenhum documento enviado.</p> : docs.data!.items.map((d) => (
            <label key={d.id} className="checkline"><input type="checkbox" checked={docIds.includes(d.id)} onChange={() => toggle(docIds, setDocIds, d.id)} /> <span>{d.title} <span className="muted">· {d.documentType.name}</span></span></label>))}</div>
        </fieldset>
        <fieldset className="c6" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Registros de anamnese considerados</legend>
          {errs.anamnesisIds && <p className="err">{errs.anamnesisIds}</p>}
          <div style={{ maxHeight: 180, overflow: "auto" }}>{!(ana.data ?? []).length ? <p className="muted">Nenhum registro de anamnese.</p> : ana.data!.map((a) => (
            <label key={a.id} className="checkline"><input type="checkbox" checked={anIds.includes(a.id)} onChange={() => toggle(anIds, setAnIds, a.id)} /> <span>{a.title} <span className="muted">· {anamnesisCategoryLabels[a.category]}</span></span></label>))}</div>
        </fieldset>
      </div>
    </Modal>
  );
}
