"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdt } from "@/components/field-ui";
import { FormModal, type FormState } from "@/components/FormModal";
import { PriorityBadge, type Prio } from "@/components/PriorityPanels";
import { REPORT_SECTIONS, responsibilityKinds, revisionStateBadge, revisionStateLabels, type ReportContent } from "@/lib/report";
import { evaluationKindLabels, anamnesisCategoryLabels } from "@/lib/labels";
import { api, ApiError } from "@/ui/api";
import { PublicationControl } from "@/components/PublicationControl";
import { ErrorBox, Loading, SelectField, TextArea, TextField, opts, useAction, useCan, useFetch, useSession, useToast } from "@/ui/kit";

type Rev = {
  id: string; revision: number; state: keyof typeof revisionStateLabels; templateId: string; revisionReason: string | null; buildingDescription: string | null; methodology: string | null;
  procedures: string | null; conclusion: string | null; limitations: string | null; objective: string | null; siteRepresentative: string | null; documentAnalysis: string | null; overallOpinion: string | null; technicalLeadId: string | null; technicalLead: string | null; responsibilityKind: string | null;
  responsibilityNumber: string | null; occurrenceIds: string[]; photoIds: string[]; anamnesisIds: string[]; evaluationIds: string[]; contentSha256: string | null;
  issuedAt: string | null; issuedBy: string | null; supersededAt: string | null; createdBy: string | null; createdAt: string; updatedBy: string | null; updatedAt: string;
};
type Report = { id: string; publicCode: string; title: string; status: string; campaign: { id: string; code: string; title: string }; revisions: Rev[] };
type Options = {
  occurrences: { id: string; publicCode: string; title: string; status: string; currentPriority: Prio | null; photos: { id: string; caption: string | null; url: string }[] }[];
  anamnesis: { id: string; title: string; category: keyof typeof anamnesisCategoryLabels }[];
  evaluations: { id: string; title: string; kind: keyof typeof evaluationKindLabels; evaluationStatus: "DRAFT" | "FINAL" }[];
  professionals: { id: string; name: string; professionalRegistry: string }[];
};
type Tpl = { id: string; name: string; version: number; code: string };
type Draft = Omit<Rev, "id" | "revision" | "state" | "revisionReason" | "technicalLead" | "contentSha256" | "issuedAt" | "issuedBy" | "supersededAt" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt"> & { title: string };

/** MOD-08: elaboração, emissão e revisões do laudo. */
export default function ReportPage() {
  const { project } = useProject(); const { rid } = useParams<{ rid: string }>();
  const can = useCan(); const me = useSession(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Report>(`/api/reports/${rid}`);
  const [newRev, setNewRev] = useState<FormState>(undefined);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  const draft = data.revisions.find((r) => r.state === "DRAFT");
  const issued = data.revisions.find((r) => r.state === "ISSUED");
  return (
    <div className="stack">
      <div>
        <Link href={`/empreendimentos/${project.id}/laudos`} className="sub">← Laudos</Link>
        <h2 style={{ margin: "4px 0" }}><span className="mono">{data.publicCode}</span> {data.title}</h2>
        <div className="sub">Campanha {data.campaign.code} — {data.campaign.title}</div>
      </div>

      <section className="panel">
        <div className="sectionhead"><h2>Revisões (RF-102)</h2>
          {can.write && !draft && issued && <button className="btn btn-sm btn-primary" onClick={() => setNewRev({ values: { reason: "" } })}>Nova revisão</button>}</div>
        <ul className="rowlist">{data.revisions.map((r) => (
          <li key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span><b>Rev. {r.revision}</b> <span className={`badge ${revisionStateBadge[r.state]}`}>{revisionStateLabels[r.state]}</span>
              {r.issuedAt && <span className="sub"> · emitida por {r.issuedBy} em {fdt(r.issuedAt)}</span>}
              {r.supersededAt && <span className="sub"> · substituída em {fdt(r.supersededAt)}</span>}
              {r.revisionReason && <div className="sub">Motivo: {r.revisionReason}</div>}
              {r.contentSha256 && <div className="sub mono" title="Resumo SHA-256 do conteúdo congelado">SHA-256 {r.contentSha256.slice(0, 16)}…</div>}
              {r.state === "ISSUED" && <div><span className="sub">Portal do cliente: </span><PublicationControl type="REPORT_REVISION" id={r.id} /></div>}</span>
            <span className="actions">
              <a className="btn btn-sm" href={`/api/report-revisions/${r.id}/export?format=pdf`}>PDF{r.state === "DRAFT" ? " (minuta)" : ""}</a>
              <a className="btn btn-sm" href={`/api/report-revisions/${r.id}/export?format=docx`}>DOCX{r.state === "DRAFT" ? " (minuta)" : ""}</a>
            </span>
          </li>))}</ul>
      </section>

      {draft && <DraftEditor key={draft.id} report={data} rev={draft} canWrite={can.write} meId={me.id} reload={reload} busy={busy} run={run} />}
      {!draft && issued && <ContentView revId={issued.id} />}

      <FormModal title="Nova revisão do laudo" state={newRev} okMsg="Revisão aberta." onClose={() => setNewRev(undefined)} onSaved={() => { setNewRev(undefined); reload(); }}
        fields={[{ name: "reason", label: "Motivo da revisão", kind: "area", required: true, maxLength: 2000, hint: "A revisão emitida continua valendo, sem alteração, até a nova ser emitida." }]}
        submit={(v) => api(`/api/reports/${rid}/revisions`, { body: v })} />
    </div>
  );
}

function DraftEditor({ report, rev, canWrite, meId, reload, busy, run }: { report: Report; rev: Rev; canWrite: boolean; meId: string; reload: () => void; busy: boolean; run: ReturnType<typeof useAction>["run"] }) {
  const toast = useToast();
  const o = useFetch<Options>(`/api/reports/${report.id}/options`);
  const tpls = useFetch<Tpl[]>("/api/report-templates");
  const [v, setV] = useState<Draft>(() => ({
    title: report.title, templateId: rev.templateId, buildingDescription: rev.buildingDescription ?? "", methodology: rev.methodology ?? "", procedures: rev.procedures ?? "",
    conclusion: rev.conclusion ?? "", limitations: rev.limitations ?? "", objective: rev.objective ?? "", siteRepresentative: rev.siteRepresentative ?? "",
    documentAnalysis: rev.documentAnalysis ?? "", overallOpinion: rev.overallOpinion ?? "", technicalLeadId: rev.technicalLeadId ?? "", responsibilityKind: rev.responsibilityKind ?? "",
    responsibilityNumber: rev.responsibilityNumber ?? "", occurrenceIds: rev.occurrenceIds, photoIds: rev.photoIds, anamnesisIds: rev.anamnesisIds, evaluationIds: rev.evaluationIds,
  }));
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [dirty, setDirty] = useState(false); const [ver, setVer] = useState(0);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]) => { setV((p) => ({ ...p, [k]: x })); setErrs((p) => ({ ...p, [k]: "" })); setDirty(true); };
  const toggle = (k: "occurrenceIds" | "photoIds" | "anamnesisIds" | "evaluationIds", id: string) => set(k, v[k].includes(id) ? v[k].filter((x) => x !== id) : [...v[k], id]);
  const ro = !canWrite;
  async function save(quiet = false) {
    setTop("");
    try { await api(`/api/report-revisions/${rev.id}`, { method: "PUT", body: v }); setDirty(false); setVer((n) => n + 1); if (!quiet) toast.ok("Revisão salva."); return true; }
    catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); return false; }
  }
  async function issue() {
    if (dirty && !(await save(true))) return;
    try { await api(`/api/report-revisions/${rev.id}/issue`, { method: "POST" }); toast.ok(`Revisão ${rev.revision} emitida.`); reload(); }
    catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível emitir."); }
  }
  const tplOpts = (tpls.data ?? []).map((t) => [t.id, `${t.name} — v${t.version}`] as [string, string]);
  const isLead = v.technicalLeadId === meId;
  return (
    <>
      <section className="panel">
        <div className="sectionhead"><h2>Revisão {rev.revision} em elaboração</h2>
          {canWrite && <span className="actions"><button className="btn" disabled={busy} onClick={() => save()}>Salvar{dirty ? " *" : ""}</button>
            <button className="btn btn-primary" disabled={busy || !isLead} title={isLead ? undefined : "Só o responsável técnico indicado emite o laudo"} onClick={() => run(issue)}>Emitir revisão {rev.revision}</button></span>}</div>
        {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
        {!isLead && canWrite && <p className="sub">A emissão é feita pelo responsável técnico indicado abaixo, com o próprio login.</p>}
        <div className="grid">
          <div className="c8"><TextField label="Título do laudo" name="title" required value={v.title} onChange={(x) => set("title", x)} error={errs.title} maxLength={300} disabled={ro} /></div>
          <div className="c4"><SelectField label="Modelo (RF-088)" name="templateId" required value={v.templateId} onChange={(x) => set("templateId", x)} options={tplOpts} disabled={ro} /></div>
          <div className="c8"><TextArea label="Objetivo e finalidade (seção 2)" name="objective" value={v.objective ?? ""} onChange={(x) => set("objective", x)} maxLength={20000} hint="Em branco, o laudo usa o texto padrão de objetivo da inspeção predial (NBR 16747). Os objetivos específicos e a limitação de finalidade entram sempre." /></div>
          <div className="c4"><TextField label="Representante durante a vistoria" name="siteRepresentative" value={v.siteRepresentative ?? ""} onChange={(x) => set("siteRepresentative", x)} maxLength={300} hint="Ex.: Carlos Eduardo — zelador." disabled={ro} /></div>
          <div style={{ gridColumn: "span 12" }}><TextArea label="Caracterização técnica da edificação (RF-090)" name="buildingDescription" value={v.buildingDescription ?? ""} onChange={(x) => set("buildingDescription", x)} maxLength={20000} hint="Os dados cadastrais (áreas, idade, tipologia, blocos e sistemas) entram automaticamente." /></div>
          <div className="c6"><TextArea label="Metodologia (RF-091)" name="methodology" required value={v.methodology ?? ""} onChange={(x) => set("methodology", x)} error={errs.methodology} maxLength={20000} hint="Datas, equipe, escopo e instrumentos vêm da campanha." /></div>
          <div className="c6"><TextArea label="Procedimentos adotados" name="procedures" value={v.procedures ?? ""} onChange={(x) => set("procedures", x)} maxLength={20000} /></div>
          <div style={{ gridColumn: "span 12" }}><TextArea label="Análise documental (seção 6.1)" name="documentAnalysis" value={v.documentAnalysis ?? ""} onChange={(x) => set("documentAnalysis", x)} maxLength={20000} hint="A matriz solicitado × disponibilizado, os documentos pendentes e o checklist do Anexo C vêm do checklist de documentos do empreendimento." /></div>
        </div>
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Irregularidades e evidências (RF-095)</h2><span className="sub">{v.occurrenceIds.length} ocorrência(s), {v.photoIds.length} foto(s)</span></div>
        {!o.data ? <Loading /> : !o.data.occurrences.length ? <p className="muted">Nenhuma ocorrência na campanha.</p> : <ul className="rowlist">{o.data.occurrences.map((x) => (
          <li key={x.id} style={{ display: "block", opacity: x.status === "ACTIVE" ? 1 : 0.5 }}>
            <label className="checkline"><input type="checkbox" disabled={ro || x.status !== "ACTIVE"} checked={v.occurrenceIds.includes(x.id)} onChange={() => {
              const on = !v.occurrenceIds.includes(x.id);
              setV((p) => ({ ...p, occurrenceIds: on ? [...p.occurrenceIds, x.id] : p.occurrenceIds.filter((y) => y !== x.id), photoIds: on ? [...new Set([...p.photoIds, ...x.photos.map((f) => f.id)])] : p.photoIds.filter((f) => !x.photos.some((y) => y.id === f)) })); setDirty(true);
            }} /> <span><b className="mono">{x.publicCode}</b> {x.title} <PriorityBadge p={x.currentPriority} /></span></label>
            {v.occurrenceIds.includes(x.id) && x.photos.length > 0 && <div className="photogrid" style={{ marginLeft: 28, marginTop: 6 }}>{x.photos.map((f) => (
              <label key={f.id} style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 2, fontSize: 12 }}>
                <img src={f.url} alt={f.caption ?? "Foto"} style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 4, outline: v.photoIds.includes(f.id) ? "2px solid var(--accent, #2f5d7c)" : "none", opacity: v.photoIds.includes(f.id) ? 1 : 0.45 }} />
                <span><input type="checkbox" disabled={ro} checked={v.photoIds.includes(f.id)} onChange={() => toggle("photoIds", f.id)} /> {f.caption ?? "no laudo"}</span>
              </label>))}</div>}
          </li>))}</ul>}
        <p className="sub">Só entram as prioridades <b>validadas</b> e os diagnósticos <b>aprovados</b>; o que faltar aparece nas ressalvas do laudo.</p>
      </section>

      <div className="cols">
        <section className="panel">
          <div className="sectionhead"><h2>Anamnese (RF-093)</h2></div>
          {!o.data?.anamnesis.length ? <p className="muted">Nenhum registro de anamnese.</p> : o.data.anamnesis.map((a) => (
            <label key={a.id} className="checkline"><input type="checkbox" disabled={ro} checked={v.anamnesisIds.includes(a.id)} onChange={() => toggle("anamnesisIds", a.id)} /> {anamnesisCategoryLabels[a.category]} — {a.title}</label>))}
        </section>
        <section className="panel">
          <div className="sectionhead"><h2>Avaliações de manutenção e uso (RF-172)</h2></div>
          {!o.data?.evaluations.length ? <p className="muted">Nenhuma avaliação registrada.</p> : o.data.evaluations.map((a) => (
            <label key={a.id} className="checkline"><input type="checkbox" disabled={ro} checked={v.evaluationIds.includes(a.id)} onChange={() => toggle("evaluationIds", a.id)} /> {evaluationKindLabels[a.kind]} — {a.title} {a.evaluationStatus === "DRAFT" && <span className="badge badge-warn">rascunho: impede a emissão</span>}</label>))}
          {errs.evaluationIds && <p className="err">{errs.evaluationIds}</p>}
        </section>
      </div>

      <section className="panel">
        <div className="sectionhead"><h2>Conclusão, limitações e responsabilidade técnica</h2></div>
        <div className="grid">
          <div style={{ gridColumn: "span 12" }}><TextArea label="Conclusão do responsável técnico (RF-098)" name="conclusion" required value={v.conclusion ?? ""} onChange={(x) => set("conclusion", x)} error={errs.conclusion} maxLength={20000} /></div>
          <div style={{ gridColumn: "span 12" }}><TextField label="Parecer global (seção 13.1)" name="overallOpinion" value={v.overallOpinion ?? ""} onChange={(x) => set("overallOpinion", x)} maxLength={2000} hint="Síntese gerencial, ex.: Condição geral regular com necessidade de intervenções e aprofundamentos técnicos." disabled={ro} /></div>
          <div style={{ gridColumn: "span 12" }}><TextArea label="Limitações e ressalvas (RF-099)" name="limitations" value={v.limitations ?? ""} onChange={(x) => set("limitations", x)} maxLength={20000} hint="Itens sem acesso, inspeções parciais, documentos indisponíveis, prioridades e diagnósticos pendentes e ressalvas das avaliações são acrescentados automaticamente." /></div>
          <div className="c6"><SelectField label="Responsável técnico (RF-100)" name="technicalLeadId" required value={v.technicalLeadId ?? ""} onChange={(x) => set("technicalLeadId", x)} error={errs.technicalLeadId} placeholder="Selecione" disabled={ro}
            options={(o.data?.professionals ?? []).map((p) => [p.id, `${p.name} — ${p.professionalRegistry}`] as [string, string])} hint="Usuários com registro profissional cadastrado." /></div>
          <div className="c2"><SelectField label="Documento" name="responsibilityKind" required value={v.responsibilityKind ?? ""} onChange={(x) => set("responsibilityKind", x)} error={errs.responsibilityKind} placeholder="—" options={opts(responsibilityKinds)} disabled={ro} /></div>
          <div className="c4"><TextField label="Número da ART/RRT" name="responsibilityNumber" required value={v.responsibilityNumber ?? ""} onChange={(x) => set("responsibilityNumber", x)} error={errs.responsibilityNumber} maxLength={60} disabled={ro} /></div>
        </div>
      </section>

      <ContentView revId={rev.id} version={ver} />
    </>
  );
}

/** Conferência do conteúdo na tela (o mesmo que vai para o PDF e o DOCX). */
function ContentView({ revId, version = 0 }: { revId: string; version?: number }) {
  const [url, setUrl] = useState(`/api/report-revisions/${revId}/content`);
  useEffect(() => { setUrl(`/api/report-revisions/${revId}/content?v=${version}`); }, [revId, version]);
  const { data } = useFetch<ReportContent>(url);
  if (!data) return <Loading />;
  const t = (k: string) => data.sections.find((s) => s.key === k)?.title ?? k;
  return (
    <section className="panel">
      <div className="sectionhead"><h2>{data.meta.draft ? "Conferência da minuta" : `Conteúdo emitido — Rev. ${data.meta.revision}`}</h2><span className="sub">Modelo {data.meta.template.name} v{data.meta.template.version}</span></div>
      <ol className="sub" style={{ columns: 2, margin: "0 0 12px" }}>{REPORT_SECTIONS.map((s) => <li key={s.key}>{t(s.key)} <span className="muted">({s.rf})</span></li>)}</ol>
      <dl className="stats">
        <div><dt>Ocorrências</dt><dd>{data.occurrences.length}</dd></div>
        <div><dt>Fotos</dt><dd>{data.occurrences.reduce((n, o) => n + o.photos.length, 0)}</dd></div>
        <div><dt>Recomendações</dt><dd>{data.recommendations.length}</dd></div>
        <div><dt>Avaliações</dt><dd>{data.evaluations.length}</dd></div>
        <div><dt>Ressalvas automáticas</dt><dd className={data.limitations.automatic.length ? "warn" : undefined}>{data.limitations.automatic.length}</dd></div>
      </dl>
      {data.limitations.automatic.length > 0 && <><h3 style={{ margin: "12px 0 4px" }}>Ressalvas que entram no laudo</h3><ul className="sub">{data.limitations.automatic.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      <h3 style={{ margin: "12px 0 4px" }}>{t("classificacao")}</h3>
      <dl className="kv">{data.classification.byPriority.map(([k, val]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
    </section>
  );
}
