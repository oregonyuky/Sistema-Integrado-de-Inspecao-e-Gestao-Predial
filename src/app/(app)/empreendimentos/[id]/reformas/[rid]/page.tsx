"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdate, fsize } from "@/components/doc-ui";
import { fdt } from "@/components/field-ui";
import { ACCEPT } from "@/components/DocumentModals";
import { FormModal, type FormState } from "@/components/FormModal";
import { brl } from "@/components/maintenance-ui";
import { PriorityBadge, type Prio } from "@/components/PriorityPanels";
import { renovationDocPurposeLabels, renovationPhaseBadge, renovationPhaseLabels, renovationRoleLabels } from "@/lib/renovation";
import { responsibilityKinds } from "@/lib/report";
import { api, ApiError } from "@/ui/api";
import { ErrorBox, Loading, TextField, opts, useAction, useCan, useConfirm, useFetch, useToast } from "@/ui/kit";

type Phase = keyof typeof renovationPhaseLabels;
type R = {
  id: string; publicCode: string; title: string; need: string; scope: string | null; limits: string | null; memorial: string | null; phase: Phase; cancelReason: string | null; status: string;
  acceptance: { acceptedAt: string; acceptedByName: string; acceptedByRole: string | null; notes: string | null; recordedBy: string | null } | null;
  recommendations: { id: string; publicCode: string; title: string; occurrence: { id: string; publicCode: string; title: string; currentPriority: Prio | null } }[];
  responsibles: { id: string; responsible: { name: string; companyName: string | null; professionalRegistration: string | null }; role: keyof typeof renovationRoleLabels; roleDetail: string | null; documentKind: string; documentNumber: string; document: { id: string; title: string } | null; status: string }[];
  documents: { id: string; purpose: keyof typeof renovationDocPurposeLabels; note: string | null; document: { id: string; title: string; number: string | null; type: string } }[];
  proposals: { id: string; supplier: string; technicalSummary: string; technicalScore: number | null; price: number; durationDays: number; paymentTerms: string | null; warrantyMonths: number | null; validUntil: string | null; document: { id: string; title: string } | null; selected: boolean; selectionReason: string | null; status: string; best: { price: boolean; duration: boolean; score: boolean }; expired: boolean }[];
  stages: { id: string; name: string; plannedStart: string; plannedEnd: string; weight: number; progressPct: number; actualStart: string | null; actualEnd: string | null; sortOrder: number; late: boolean }[];
  progress: number;
  budget: { items: { id: string; description: string; stageId: string | null; estimatedCost: number | null; contractedCost: number | null }[]; estimated: number; contracted: number };
  progressEntries: { id: string; stage: string; reportedOn: string; progressPct: number; notes: string; by: string | null; at: string; evidences: { id: string; description: string; fileName: string; mimeType: string; sizeBytes: number; by: string | null; at: string }[] }[];
  history: { id: string; at: string; by: string | null; action: string; changes: Record<string, unknown> | null }[];
};
const ACTIONS: Record<string, string> = {
  CREATE: "Criada", UPDATE: "Alterada", PHASE: "Fase alterada", RESPONSIBLE_ADD: "Responsável incluído", RESPONSIBLE_REMOVE: "Responsável retirado", DOCUMENT_LINK: "Documento ligado", DOCUMENT_UNLINK: "Documento desligado",
  PROPOSAL_ADD: "Proposta incluída", PROPOSAL_UPDATE: "Proposta alterada", PROPOSAL_SELECT: "Proposta escolhida", PROPOSAL_REMOVE: "Proposta desativada", STAGE_ADD: "Etapa incluída", STAGE_UPDATE: "Etapa alterada",
  STAGE_REMOVE: "Etapa excluída", BUDGET_ADD: "Item de orçamento incluído", BUDGET_UPDATE: "Item de orçamento alterado", BUDGET_REMOVE: "Item de orçamento excluído", PROGRESS: "Avanço apontado", EVIDENCE_ADD: "Evidência anexada", ACCEPT: "Entrega aceita",
};
const pct = (n: number) => `${String(n).replace(".", ",")}%`;

/** MOD-10: ficha da reforma. */
export default function RenovationPage() {
  const { project } = useProject(); const { rid } = useParams<{ rid: string }>();
  const can = useCan(); const toast = useToast(); const confirm = useConfirm(); const { busy, run } = useAction();
  const { data: r, error, loading, reload } = useFetch<R>(`/api/renovations/${rid}`);
  const docs = useFetch<{ items: { id: string; title: string; documentType: { name: string } }[] }>(`/api/projects/${project.id}/documents`);
  const resps = useFetch<{ id: string; name: string }[]>("/api/responsibles");
  const src = useFetch<{ publicCode: string; recommendations: { id: string; publicCode: string; title: string }[] }[]>(`/api/projects/${project.id}/action-sources`);
  const [form, setForm] = useState<{ kind: string; url: string; method?: string } | null>(null); const [fs, setFs] = useState<FormState>(undefined);
  const [ev, setEv] = useState<{ id: string; desc: string; err: string } | null>(null); const fileRef = useRef<HTMLInputElement>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !r) return <Loading />;
  if (!r) return null;
  const open = r.status === "ACTIVE" && r.phase !== "DELIVERED" && r.phase !== "CANCELLED";
  const w = can.write && open;
  const docOpts = (docs.data?.items ?? []).map((d) => [d.id, `${d.title} (${d.documentType.name})`] as [string, string]);
  const openForm = (kind: string, url: string, values: Record<string, string | boolean | string[]>, method?: string, id?: string) => { setForm({ kind, url, method }); setFs({ id, values }); };
  const fields = {
    edit: [
      { name: "title", label: "Reforma", required: true, maxLength: 200 }, { name: "need", label: "Necessidade", kind: "area", required: true, maxLength: 4000 },
      { name: "scope", label: "Escopo: serviços necessários (RF-116)", kind: "area", maxLength: 20000 }, { name: "limits", label: "Limites da intervenção", kind: "area", maxLength: 8000 },
      { name: "memorial", label: "Memorial descritivo (RF-117)", kind: "area", maxLength: 50000 },
      { name: "recommendationIds", label: "Recomendações técnicas", kind: "multi", options: (src.data ?? []).flatMap((o) => o.recommendations.map((x) => [x.id, `${x.publicCode} ${x.title} (${o.publicCode})`] as [string, string])) },
    ],
    resp: [
      { name: "responsibleId", label: "Profissional ou empresa", kind: "select", required: true, options: (resps.data ?? []).map((x) => [x.id, x.name]) },
      { name: "role", label: "Função", kind: "select", required: true, options: opts(renovationRoleLabels), span: 6 }, { name: "roleDetail", label: "Detalhe da função", span: 6, maxLength: 200 },
      { name: "documentKind", label: "Documento", kind: "select", required: true, options: opts(responsibilityKinds), span: 4 }, { name: "documentNumber", label: "Número", required: true, span: 8, maxLength: 60 },
      { name: "documentId", label: "Arquivo da ART/RRT (dos documentos do empreendimento)", kind: "select", options: docOpts },
    ],
    doc: [
      { name: "documentId", label: "Documento do empreendimento", kind: "select", required: true, options: docOpts, hint: "Envie o arquivo antes na aba Documentos." },
      { name: "purpose", label: "Finalidade", kind: "select", required: true, options: opts(renovationDocPurposeLabels) }, { name: "note", label: "Observação", maxLength: 1000 },
    ],
    proposal: [
      { name: "supplier", label: "Proponente", required: true, maxLength: 200, span: 8 }, { name: "technicalScore", label: "Nota técnica (0 a 10)", span: 4 },
      { name: "technicalSummary", label: "Proposta técnica (método, equipe, equipamentos)", kind: "area", required: true, maxLength: 8000 },
      { name: "price", label: "Preço (R$)", required: true, span: 4 }, { name: "durationDays", label: "Prazo (dias)", required: true, span: 4 }, { name: "warrantyMonths", label: "Garantia (meses)", span: 4 },
      { name: "paymentTerms", label: "Condições de pagamento", span: 8, maxLength: 1000 }, { name: "validUntil", label: "Validade", kind: "date", span: 4 },
      { name: "documentId", label: "Arquivo da proposta", kind: "select", options: docOpts },
    ],
    select: [{ name: "selectionReason", label: "Justificativa da escolha", kind: "area", required: true, maxLength: 2000 }],
    stage: [
      { name: "name", label: "Etapa", required: true, maxLength: 200 }, { name: "plannedStart", label: "Início previsto", kind: "date", required: true, span: 4 },
      { name: "plannedEnd", label: "Término previsto", kind: "date", required: true, span: 4 }, { name: "weight", label: "Peso no avanço físico", span: 4, hint: "Ex.: 1, 2, 3 (proporcional)." }, { name: "sortOrder", label: "Ordem", span: 4 },
    ],
    budget: [
      { name: "description", label: "Item", required: true, maxLength: 500 }, { name: "stageId", label: "Etapa", kind: "select", options: r.stages.map((x) => [x.id, x.name]) },
      { name: "estimatedCost", label: "Custo estimado (R$)", span: 6 }, { name: "contractedCost", label: "Custo contratado (R$)", span: 6 },
    ],
    progress: [
      { name: "reportedOn", label: "Data", kind: "date", required: true, span: 6 }, { name: "progressPct", label: "Avanço da etapa (%)", required: true, span: 6 },
      { name: "notes", label: "O que foi executado", kind: "area", required: true, maxLength: 4000, hint: "Depois de salvar, anexe as fotos e documentos no apontamento." },
    ],
    phase: [{ name: "reason", label: "Motivo do cancelamento", kind: "area", required: true, maxLength: 2000 }],
    accept: [
      { name: "acceptedAt", label: "Data do aceite", kind: "date", required: true, span: 6 }, { name: "acceptedByName", label: "Aceite por (nome)", required: true, span: 6, maxLength: 200 },
      { name: "acceptedByRole", label: "Função (ex.: síndico)", maxLength: 200 }, { name: "acceptanceNotes", label: "Observações e pendências", kind: "area", maxLength: 4000 },
    ],
  } as const;
  const titles: Record<string, string> = { edit: "Editar reforma", resp: "Responsável técnico", doc: "Ligar documento", proposal: "Proposta", select: "Escolher proposta", stage: "Etapa do cronograma", budget: "Item do orçamento", progress: "Apontar avanço físico", phase: "Cancelar reforma", accept: "Registrar entrega e aceite" };
  const phaseTo = async (phase: Phase) => { await run(() => api(`/api/renovations/${rid}/phase`, { body: { phase } }), "Fase alterada."); reload(); };
  async function upload(e: React.FormEvent) {
    e.preventDefault(); if (!ev) return;
    const fd = new FormData(); fd.set("description", ev.desc); const f = fileRef.current?.files?.[0]; if (f) fd.set("file", f);
    try { await api(`/api/renovation-progress/${ev.id}/evidences`, { form: fd }); toast.ok("Evidência anexada."); setEv(null); reload(); }
    catch (x) { setEv({ ...ev, err: x instanceof ApiError ? x.message : "Não foi possível enviar." }); }
  }
  const s = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  return (
    <div className="stack">
      <div>
        <Link href={`/empreendimentos/${project.id}/reformas`} className="sub">← Reformas</Link>
        <h2 style={{ margin: "4px 0" }}><span className="mono">{r.publicCode}</span> {r.title}</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className={`badge ${renovationPhaseBadge[r.phase]}`}>{renovationPhaseLabels[r.phase]}</span><span className="sub">Avanço físico {pct(r.progress)}</span>
          {w && <span className="actions" style={{ marginLeft: "auto" }}>
            <button className="btn btn-sm" onClick={() => openForm("edit", `/api/renovations/${rid}`, { title: r.title, need: r.need, scope: s(r.scope), limits: s(r.limits), memorial: s(r.memorial), recommendationIds: r.recommendations.map((x) => x.id) }, "PUT")}>Editar</button>
            {r.phase === "PLANNING" && <button className="btn btn-sm" disabled={busy} onClick={() => phaseTo("CONTRACTING")}>Ir para contratação</button>}
            {(r.phase === "PLANNING" || r.phase === "CONTRACTING") && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => phaseTo("IN_PROGRESS")}>Iniciar execução</button>}
            {r.phase === "IN_PROGRESS" && <button className="btn btn-sm btn-primary" onClick={() => openForm("accept", `/api/renovations/${rid}/accept`, { acceptedAt: new Date().toISOString().slice(0, 10), acceptedByName: "", acceptedByRole: "", acceptanceNotes: "" })}>Registrar entrega</button>}
            <button className="btn btn-sm btn-quiet" onClick={() => openForm("phase", `/api/renovations/${rid}/phase`, { reason: "" })}>Cancelar reforma</button>
          </span>}
        </div>
      </div>
      {r.phase === "CANCELLED" && <div className="alert alert-bad">Cancelada: {r.cancelReason}</div>}
      {r.acceptance && <div className="alert alert-ok"><b>Entregue e aceita</b> em {fdate(r.acceptance.acceptedAt)} por {r.acceptance.acceptedByName}{r.acceptance.acceptedByRole && ` (${r.acceptance.acceptedByRole})`}.{r.acceptance.notes && ` ${r.acceptance.notes}`} <span className="sub">Registrado por {r.acceptance.recordedBy}.</span></div>}

      <div className="cols">
        <section className="panel"><div className="sectionhead"><h2>Necessidade, escopo e memorial (RF-115 a RF-117)</h2></div>
          <dl className="kv"><dt>Necessidade</dt><dd className="prewrap">{r.need}</dd><dt>Escopo</dt><dd className="prewrap">{r.scope ?? <span className="muted">não definido</span>}</dd>
            <dt>Limites</dt><dd className="prewrap">{r.limits ?? "—"}</dd><dt>Memorial</dt><dd className="prewrap">{r.memorial ?? <span className="muted">não elaborado</span>}</dd></dl></section>
        <section className="panel"><div className="sectionhead"><h2>Recomendações que motivam</h2></div>
          {!r.recommendations.length ? <p className="muted">Nenhuma recomendação ligada.</p> : <ul className="rowlist">{r.recommendations.map((x) => (
            <li key={x.id} style={{ display: "block" }}><b className="mono">{x.publicCode}</b> {x.title}<div className="sub"><Link href={`/empreendimentos/${project.id}/ocorrencias/${x.occurrence.id}`} className="mono">{x.occurrence.publicCode}</Link> {x.occurrence.title} <PriorityBadge p={x.occurrence.currentPriority} /></div></li>))}</ul>}</section>
      </div>

      <div className="cols">
        <section className="panel"><div className="sectionhead"><h2>Responsáveis técnicos (RF-119)</h2>{w && <button className="btn btn-sm" onClick={() => openForm("resp", `/api/renovations/${rid}/responsibles`, { responsibleId: "", role: "", roleDetail: "", documentKind: "ART", documentNumber: "", documentId: "" })}>Incluir</button>}</div>
          {!r.responsibles.length ? <p className="muted">Nenhum responsável.</p> : <ul className="rowlist">{r.responsibles.map((x) => (
            <li key={x.id} style={{ opacity: x.status === "ACTIVE" ? 1 : 0.5, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span><b>{x.responsible.name}</b> · {renovationRoleLabels[x.role]}{x.roleDetail && ` (${x.roleDetail})`}<div className="sub">{x.documentKind} nº {x.documentNumber}{x.responsible.professionalRegistration && ` · ${x.responsible.professionalRegistration}`}{x.document && ` · arquivo: ${x.document.title}`}</div></span>
              {w && x.status === "ACTIVE" && <button className="btn btn-sm btn-quiet" disabled={busy} onClick={async () => { await run(() => api(`/api/renovation-responsibles/${x.id}/deactivate`, { method: "POST" }), "Responsável retirado."); reload(); }}>Retirar</button>}
            </li>))}</ul>}</section>
        <section className="panel"><div className="sectionhead"><h2>Projetos e documentos (RF-118, RF-124)</h2>{w && <button className="btn btn-sm" onClick={() => openForm("doc", `/api/renovations/${rid}/documents`, { documentId: "", purpose: "PROJECT", note: "" })}>Ligar documento</button>}</div>
          {!r.documents.length ? <p className="muted">Nenhum documento ligado.</p> : <ul className="rowlist">{r.documents.map((d) => (
            <li key={d.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span><span className="badge badge-plain">{renovationDocPurposeLabels[d.purpose]}</span> <Link href={`/empreendimentos/${project.id}/documentos`}>{d.document.title}</Link> <span className="sub">({d.document.type})</span>{d.note && <div className="sub">{d.note}</div>}</span>
              {w && <button className="btn btn-sm btn-quiet" onClick={async () => { if (await confirm({ title: "Desligar documento?", message: "O documento continua no empreendimento.", confirmLabel: "Desligar" })) { await run(() => api(`/api/renovation-documents/${d.id}`, { method: "DELETE" }), "Documento desligado."); reload(); } }}>Desligar</button>}
            </li>))}</ul>}</section>
      </div>

      <section className="panel"><div className="sectionhead"><h2>Propostas técnicas e comerciais (RF-120)</h2>{w && <button className="btn btn-sm" onClick={() => openForm("proposal", `/api/renovations/${rid}/proposals`, { supplier: "", technicalScore: "", technicalSummary: "", price: "", durationDays: "", warrantyMonths: "", paymentTerms: "", validUntil: "", documentId: "" })}>Nova proposta</button>}</div>
        {!r.proposals.length ? <p className="muted">Nenhuma proposta.</p> : <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Proponente</th><th>Proposta técnica</th><th>Nota</th><th>Preço</th><th>Prazo</th><th>Garantia</th><th>Validade</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{r.proposals.map((p) => (
            <tr key={p.id} style={{ opacity: p.status === "ACTIVE" ? 1 : 0.5, background: p.selected ? "var(--ok-tint, #e8f3ec)" : undefined }}>
              <td className="first"><b>{p.supplier}</b>{p.selected && <div><span className="badge badge-ok">Escolhida</span></div>}{p.selected && p.selectionReason && <div className="sub">{p.selectionReason}</div>}</td>
              <td data-label="Técnica" className="prewrap">{p.technicalSummary}{p.paymentTerms && <div className="sub">Pagamento: {p.paymentTerms}</div>}</td>
              <td data-label="Nota">{p.technicalScore ?? "—"}{p.best.score && <span className="badge badge-ok" style={{ marginLeft: 4 }}>maior</span>}</td>
              <td data-label="Preço">{brl(p.price)}{p.best.price && <span className="badge badge-ok" style={{ marginLeft: 4 }}>menor</span>}</td>
              <td data-label="Prazo">{p.durationDays} dias{p.best.duration && <span className="badge badge-ok" style={{ marginLeft: 4 }}>menor</span>}</td>
              <td data-label="Garantia">{p.warrantyMonths !== null ? `${p.warrantyMonths} meses` : "—"}</td>
              <td data-label="Validade">{p.validUntil ? fdate(p.validUntil) : "—"}{p.expired && <span className="badge badge-bad" style={{ marginLeft: 4 }}>vencida</span>}</td>
              <td className="rowact">{w && p.status === "ACTIVE" && <>
                {!p.selected && <button className="btn btn-sm" onClick={() => openForm("select", `/api/renovation-proposals/${p.id}/select`, { selectionReason: "" })}>Escolher</button>}
                <button className="btn btn-sm btn-quiet" onClick={() => openForm("proposal", `/api/renovation-proposals/${p.id}`, { supplier: p.supplier, technicalScore: s(p.technicalScore), technicalSummary: p.technicalSummary, price: s(p.price).replace(".", ","), durationDays: s(p.durationDays), warrantyMonths: s(p.warrantyMonths), paymentTerms: s(p.paymentTerms), validUntil: s(p.validUntil), documentId: p.document?.id ?? "" }, "PUT")}>Editar</button></>}</td>
            </tr>))}</tbody></table></div>}
      </section>

      <section className="panel"><div className="sectionhead"><h2>Cronograma e avanço físico (RF-121, RF-123)</h2>{w && <button className="btn btn-sm" onClick={() => openForm("stage", `/api/renovations/${rid}/stages`, { name: "", plannedStart: "", plannedEnd: "", weight: "1", sortOrder: String(r.stages.length) })}>Nova etapa</button>}</div>
        <div className="covbar" style={{ marginBottom: 8 }} title={`Avanço físico ${pct(r.progress)}`}><span style={{ width: `${r.progress}%`, background: "var(--ok, #2f7d4f)" }} /></div>
        {!r.stages.length ? <p className="muted">Nenhuma etapa.</p> : <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Etapa</th><th>Previsto</th><th>Real</th><th>Peso</th><th>Avanço</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{r.stages.map((x) => (
            <tr key={x.id}>
              <td className="first"><b>{x.name}</b>{x.late && <span className="badge badge-bad" style={{ marginLeft: 6 }}>atrasada</span>}</td>
              <td data-label="Previsto">{fdate(x.plannedStart)} a {fdate(x.plannedEnd)}</td>
              <td data-label="Real">{x.actualStart ? `${fdate(x.actualStart)}${x.actualEnd ? ` a ${fdate(x.actualEnd)}` : " —"}` : "—"}</td>
              <td data-label="Peso">{String(x.weight).replace(".", ",")}</td>
              <td data-label="Avanço"><div className="covbar" style={{ maxWidth: 120 }}><span style={{ width: `${x.progressPct}%`, background: "var(--ok, #2f7d4f)" }} /></div>{x.progressPct}%</td>
              <td className="rowact">{w && <>
                {r.phase === "IN_PROGRESS" && <button className="btn btn-sm" onClick={() => openForm("progress", `/api/renovation-stages/${x.id}/progress`, { reportedOn: new Date().toISOString().slice(0, 10), progressPct: String(x.progressPct), notes: "" })}>Apontar avanço</button>}
                <button className="btn btn-sm btn-quiet" onClick={() => openForm("stage", `/api/renovation-stages/${x.id}`, { name: x.name, plannedStart: x.plannedStart, plannedEnd: x.plannedEnd, weight: String(x.weight), sortOrder: String(x.sortOrder) }, "PUT")}>Editar</button></>}</td>
            </tr>))}</tbody></table></div>}
        {r.progressEntries.length > 0 && <><h3 style={{ margin: "14px 0 4px" }}>Apontamentos e evidências</h3><ul className="rowlist">{r.progressEntries.map((p) => (
          <li key={p.id} style={{ display: "block" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><span><b>{fdate(p.reportedOn)}</b> · {p.stage} → <b>{p.progressPct}%</b></span>
              {w && <button className="btn btn-sm" onClick={() => setEv({ id: p.id, desc: "", err: "" })}>Anexar evidência</button>}</div>
            <div className="prewrap">{p.notes}</div>
            {p.evidences.map((e) => <div key={e.id} className="sub">📎 {e.description} · <a href={`/api/renovation-evidences/${e.id}`} target="_blank" rel="noreferrer">{e.fileName}</a> ({fsize(e.sizeBytes)})</div>)}
            {ev?.id === p.id && <form onSubmit={upload} className="grid" style={{ marginTop: 8 }}>
              <div className="c6"><TextField label="Descrição" name="evDesc" required value={ev.desc} onChange={(x) => setEv({ ...ev, desc: x, err: "" })} error={ev.err} maxLength={2000} /></div>
              <div className="c4 field"><label htmlFor="ev-file" className="lbl">Arquivo</label><input id="ev-file" ref={fileRef} type="file" accept={ACCEPT} className="input" /></div>
              <div className="c2" style={{ alignSelf: "end", paddingBottom: 4 }}><button className="btn btn-primary">Anexar</button></div></form>}
            <div className="who">por {p.by} em {fdt(p.at)}</div>
          </li>))}</ul></>}
      </section>

      <section className="panel"><div className="sectionhead"><h2>Orçamento (RF-122)</h2>{w && <button className="btn btn-sm" onClick={() => openForm("budget", `/api/renovations/${rid}/budget`, { description: "", stageId: "", estimatedCost: "", contractedCost: "" })}>Novo item</button>}</div>
        {!r.budget.items.length ? <p className="muted">Nenhum item.</p> : <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Item</th><th>Etapa</th><th>Estimado</th><th>Contratado</th><th>Diferença</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{r.budget.items.map((b) => (
            <tr key={b.id}><td className="first">{b.description}</td><td data-label="Etapa">{r.stages.find((x) => x.id === b.stageId)?.name ?? "—"}</td><td data-label="Estimado">{brl(b.estimatedCost)}</td><td data-label="Contratado">{brl(b.contractedCost)}</td>
              <td data-label="Diferença">{b.estimatedCost !== null && b.contractedCost !== null ? brl(b.contractedCost - b.estimatedCost) : "—"}</td>
              <td className="rowact">{w && <button className="btn btn-sm btn-quiet" onClick={() => openForm("budget", `/api/renovation-budget/${b.id}`, { description: b.description, stageId: b.stageId ?? "", estimatedCost: s(b.estimatedCost).replace(".", ","), contractedCost: s(b.contractedCost).replace(".", ",") }, "PUT")}>Editar</button>}</td></tr>))}
            <tr><td className="first"><b>Total</b></td><td /><td data-label="Estimado"><b>{brl(r.budget.estimated)}</b></td><td data-label="Contratado"><b>{brl(r.budget.contracted)}</b></td><td data-label="Diferença"><b>{brl(r.budget.contracted - r.budget.estimated)}</b></td><td /></tr>
          </tbody></table></div>}
      </section>

      <section className="panel"><div className="sectionhead"><h2>Histórico</h2></div>
        <ul className="rowlist">{r.history.map((h) => <li key={h.id}><span><b>{ACTIONS[h.action] ?? h.action}</b> <span className="sub">por {h.by ?? "sistema"} em {fdt(h.at)}</span></span></li>)}</ul></section>

      {form && <FormModal wide={form.kind === "edit" || form.kind === "proposal"} title={titles[form.kind]} state={fs} okMsg="Registrado."
        fields={fields[form.kind as keyof typeof fields] as never} onClose={() => { setFs(undefined); setForm(null); }} onSaved={() => { setFs(undefined); setForm(null); reload(); }}
        submit={(v) => api(form.url, { method: form.method ?? "POST", body: form.kind === "phase" ? { phase: "CANCELLED", reason: v.reason } : v })} />}
    </div>
  );
}
