"use client";
import { useState } from "react";
import { api } from "@/ui/api";
import { FormModal, type Field, type FormState } from "@/components/FormModal";
import { fdt } from "@/components/field-ui";
import { fdate } from "@/components/doc-ui";
import { opts, useAction, useConfirm, useFetch, useSession } from "@/ui/kit";

export const priorityLabels = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3" } as const;
export const priorityBadge = { P1: "badge-bad", P2: "badge-warn", P3: "badge-info" } as const;
export type Prio = keyof typeof priorityLabels;
export const assessmentStatusLabels = { PROPOSED: "Proposta (aguardando validação)", VALIDATED: "Validada (vigente)", SUPERSEDED: "Substituída", DISCARDED: "Descartada" } as const;
export const recommendationKindLabels = { CORRECTIVE: "Corretiva", PREVENTIVE: "Preventiva", INVESTIGATIVE: "Investigativa" } as const;

export type Assessment = {
  id: string; revision: number; priority: Prio; criterion: { id: string; level: string; title: string; description: string; normReference: string | null } | null;
  justification: string | null; treatmentDeadline: string | null; deadlineNote: string | null; immediateRisk: boolean; immediateMeasures: string | null; reclassificationReason: string | null;
  matrix: { methodology: string; methodologyId: string; probability: string; consequence: string; probabilityLevel: number; consequenceLevel: number; score: number; band: string | null } | null;
  assessmentStatus: keyof typeof assessmentStatusLabels; createdBy: string | null; createdAt: string; updatedBy: string | null; validatedBy: string | null; validatedAt: string | null;
};
type Crit = { id: string; level: Prio; title: string; description: string; normReference: string | null; normSection: string | null };
type Method = { id: string; name: string; probabilityLabel: string; consequenceLabel: string; probabilityLevels: string[]; consequenceLevels: string[]; bands: { max: number; label: string }[] };
type Comm = { id: string; communicatedAt: string; communicatedTo: string; channel: string; message: string; measuresTaken: string | null; createdBy: string | null };
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function PriorityBadge({ p }: { p: Prio | null }) {
  return p ? <span className={`badge ${priorityBadge[p]}`}>{p}</span> : <span className="muted">Sem prioridade</span>;
}

/** MOD-06: prioridade normativa (P1–P3) com critério, justificativa, prazo, risco imediato, matriz auxiliar e histórico. */
export function PrioritySection({ occurrenceId, current, deadline, immediate, priorities, communications, writable, reload }: {
  occurrenceId: string; current: Prio | null; deadline: string | null; immediate: boolean; priorities: Assessment[]; communications: Comm[]; writable: boolean; reload: () => void;
}) {
  const me = useSession(); const confirm = useConfirm(); const { busy, run } = useAction();
  const crit = useFetch<Crit[]>("/api/priority-criteria");
  const meth = useFetch<Method[]>("/api/risk-methodologies");
  const [st, setSt] = useState<FormState>(undefined);
  const [comm, setComm] = useState<FormState>(undefined);
  const [showCrit, setShowCrit] = useState(false);
  const proposed = priorities.find((p) => p.assessmentStatus === "PROPOSED");
  const validated = priorities.find((p) => p.assessmentStatus === "VALIDATED");
  const m = (meth.data ?? [])[0];
  const fields: Field[] = [
    { name: "priority", label: "Prioridade", kind: "select", required: true, options: opts(priorityLabels), span: 6 },
    { name: "criterionId", label: "Critério normativo aplicado", kind: "select", options: (crit.data ?? []).map((c) => [c.id, `${c.level} — ${c.title}`]), span: 6, hint: "Consulte os critérios no botão \"Ver critérios\"." },
    { name: "justification", label: "Justificativa técnica", kind: "area", maxLength: 4000, hint: "Obrigatória para validar." },
    { name: "treatmentDeadline", label: "Prazo de tratamento", kind: "date", span: 6, hint: "Definido pelo profissional. Obrigatório para validar." },
    { name: "deadlineNote", label: "Observação do prazo", maxLength: 500, span: 6 },
    ...(validated ? [{ name: "reclassificationReason", label: "Motivo da reclassificação", kind: "area" as const, maxLength: 4000, hint: `Há uma prioridade validada (${validated.priority}). O motivo é obrigatório para validar a mudança.` }] : []),
    { name: "immediateRisk", label: "Situação de risco que exige comunicação e medidas imediatas", kind: "check" },
    { name: "immediateMeasures", label: "Medidas imediatas necessárias", kind: "area", maxLength: 4000, hint: "Obrigatório quando há risco imediato." },
    ...(m ? [
      { name: "methodologyId", label: "Matriz auxiliar (opcional, não define a prioridade)", kind: "select" as const, options: (meth.data ?? []).map((x) => [x.id, x.name] as [string, string]) },
      { name: "probabilityLevel", label: m.probabilityLabel, kind: "select" as const, options: m.probabilityLevels.map((l, i) => [String(i + 1), `${i + 1} — ${l}`] as [string, string]), span: 6 as const },
      { name: "consequenceLevel", label: m.consequenceLabel, kind: "select" as const, options: m.consequenceLevels.map((l, i) => [String(i + 1), `${i + 1} — ${l}`] as [string, string]), span: 6 as const },
    ] : []),
  ];
  const values = (a?: Assessment) => ({
    priority: s(a?.priority), criterionId: s(a?.criterion?.id), justification: s(a?.justification), treatmentDeadline: s(a?.treatmentDeadline), deadlineNote: s(a?.deadlineNote),
    reclassificationReason: s(a?.reclassificationReason), immediateRisk: a?.immediateRisk ?? false, immediateMeasures: s(a?.immediateMeasures),
    methodologyId: s(a?.matrix?.methodologyId), probabilityLevel: s(a?.matrix?.probabilityLevel), consequenceLevel: s(a?.matrix?.consequenceLevel),
  });
  return (
    <section className="panel">
      <div className="sectionhead"><h2>Prioridade (RF-069 a RF-076)</h2>
        <span className="actions"><button className="btn btn-sm btn-quiet" onClick={() => setShowCrit((x) => !x)}>{showCrit ? "Ocultar critérios" : "Ver critérios"}</button>
          {writable && !proposed && <button className="btn btn-sm btn-primary" onClick={() => setSt({ values: values() })}>{validated ? "Reclassificar" : "Atribuir prioridade"}</button>}</span></div>
      {showCrit && <div className="alert alert-info" style={{ marginBottom: 10 }}>{(crit.data ?? []).map((c) => <div key={c.id} style={{ marginBottom: 6 }}><b>{c.level} — {c.title}:</b> {c.description}{c.normSection && <div className="sub">{c.normSection}</div>}{c.normReference && <div className="sub">{c.normReference}</div>}</div>)}
        <div className="sub">A prioridade é escolhida pelo profissional; o sistema não a deduz da manifestação.</div></div>}
      <dl className="kv">
        <dt>Vigente</dt><dd><PriorityBadge p={current} />{current && deadline && <span> · tratar até <b>{fdate(deadline)}</b></span>}{immediate && <span className="badge badge-bad" style={{ marginLeft: 6 }}>Risco imediato</span>}</dd>
      </dl>
      {priorities.length > 0 && <><h3>Avaliações (mais recente primeiro)</h3><ul className="rowlist">{priorities.map((a) => (
        <li key={a.id} style={{ display: "block", opacity: ["SUPERSEDED", "DISCARDED"].includes(a.assessmentStatus) ? 0.65 : 1 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span><b>Rev. {a.revision}</b> <PriorityBadge p={a.priority} /> <span className={`badge ${a.assessmentStatus === "VALIDATED" ? "badge-ok" : a.assessmentStatus === "PROPOSED" ? "badge-warn" : "badge-off"}`}>{assessmentStatusLabels[a.assessmentStatus]}</span></span>
            {writable && a.assessmentStatus === "PROPOSED" && <span className="actions">
              <button className="btn btn-sm" onClick={() => setSt({ id: a.id, values: values(a) })}>Editar</button>
              {me.technicalReviewer && <button className="btn btn-sm btn-primary" disabled={busy} onClick={async () => { const r = await confirm({ title: "Validar a prioridade?", confirmLabel: "Validar", message: "A validação fica registrada com o seu nome e não pode ser alterada; mudanças posteriores exigem reclassificação justificada." }); if (!r.ok) return; await run(() => api(`/api/priority-assessments/${a.id}/validate`, { method: "POST" }), "Prioridade validada."); reload(); }}>Validar</button>}
              <button className="btn btn-sm btn-quiet" disabled={busy} onClick={async () => { await run(() => api(`/api/priority-assessments/${a.id}/discard`, { method: "POST" }), "Proposta descartada."); reload(); }}>Descartar</button></span>}
          </div>
          {a.criterion && <div className="sub">Critério: {a.criterion.level} — {a.criterion.title}</div>}
          <div>{a.justification ? <span className="prewrap">{a.justification}</span> : <span className="err">Sem justificativa: a validação está bloqueada.</span>}</div>
          {a.treatmentDeadline && <div className="sub">Prazo: {fdate(a.treatmentDeadline)}{a.deadlineNote ? ` · ${a.deadlineNote}` : ""}</div>}
          {a.reclassificationReason && <div className="sub"><b>Motivo da reclassificação:</b> {a.reclassificationReason}</div>}
          {a.immediateRisk && <div className="sub" style={{ color: "var(--bad)" }}><b>Risco imediato.</b> Medidas: {a.immediateMeasures}</div>}
          {a.matrix && <div className="sub">Matriz auxiliar ({a.matrix.methodology}): {a.matrix.probability} × {a.matrix.consequence} = {a.matrix.score} · <b>{a.matrix.band}</b></div>}
          <div className="who">Proposta por {a.createdBy} em {fdt(a.createdAt)}{a.validatedBy && ` · validada por ${a.validatedBy} em ${fdt(a.validatedAt)}`}</div>
        </li>))}</ul></>}
      {proposed && !me.technicalReviewer && <p className="hint">Aguardando validação por um revisor técnico.</p>}
      {(immediate || communications.length > 0) && <>
        <div className="sectionhead" style={{ marginTop: 12 }}><h3 style={{ margin: 0 }}>Comunicação imediata (RF-072)</h3>
          {writable && <button className="btn btn-sm" onClick={() => setComm({ values: { communicatedAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), communicatedTo: "", channel: "", message: "", measuresTaken: "" } })}>Registrar comunicação</button>}</div>
        {!communications.length ? <p className="err">Nenhuma comunicação registrada.</p> : <ul className="rowlist">{communications.map((c) => (
          <li key={c.id} style={{ display: "block" }}><b>{fdt(c.communicatedAt)}</b> · para {c.communicatedTo} · {c.channel}<div className="prewrap">{c.message}</div>{c.measuresTaken && <div className="sub">Medidas tomadas: {c.measuresTaken}</div>}<div className="who">Registrada por {c.createdBy}</div></li>))}</ul>}
      </>}
      <FormModal title={st?.id ? "Editar proposta de prioridade" : validated ? "Reclassificação" : "Atribuir prioridade"} fields={fields} state={st} okMsg="Proposta salva." wide
        onClose={() => setSt(undefined)} onSaved={() => { setSt(undefined); reload(); }}
        submit={(v, id) => {
          const body = { ...v, immediateRisk: v.immediateRisk === true, methodologyId: v.methodologyId || null, probabilityLevel: v.probabilityLevel || null, consequenceLevel: v.consequenceLevel || null };
          return id ? api(`/api/priority-assessments/${id}`, { method: "PUT", body }) : api(`/api/occurrences/${occurrenceId}/priorities`, { body });
        }} />
      <FormModal title="Registrar comunicação imediata" state={comm} okMsg="Comunicação registrada."
        fields={[{ name: "communicatedAt", label: "Data e hora (AAAA-MM-DDTHH:MM)", required: true }, { name: "communicatedTo", label: "Comunicado a", required: true, maxLength: 200, hint: "Ex.: síndica, administradora, Defesa Civil" },
          { name: "channel", label: "Meio", required: true, maxLength: 100, hint: "Ex.: telefone, e-mail, presencial" }, { name: "message", label: "O que foi comunicado", kind: "area", required: true, maxLength: 4000 },
          { name: "measuresTaken", label: "Medidas tomadas", kind: "area", maxLength: 4000 }]}
        onClose={() => setComm(undefined)} onSaved={() => { setComm(undefined); reload(); }}
        submit={(v) => api(`/api/occurrences/${occurrenceId}/communications`, { body: { ...v, communicatedAt: new Date(String(v.communicatedAt)).toISOString() } })} />
    </section>
  );
}

type Rec = { id: string; publicCode: string; kind: keyof typeof recommendationKindLabels; title: string; description: string; suggestedDeadline: string | null; status: string; createdBy: string | null; createdAt: string; updatedBy: string | null; updatedAt: string };

/** RF-084: recomendações técnicas (ações corretivas, preventivas ou investigativas). */
export function RecommendationsSection({ occurrenceId, items, writable, reload }: { occurrenceId: string; items: Rec[]; writable: boolean; reload: () => void }) {
  const { busy, run } = useAction();
  const [st, setSt] = useState<FormState>(undefined);
  const fields: Field[] = [
    { name: "kind", label: "Tipo de ação", kind: "select", required: true, options: opts(recommendationKindLabels), span: 6 },
    { name: "suggestedDeadline", label: "Prazo sugerido", kind: "date", span: 6 },
    { name: "title", label: "Ação", required: true, maxLength: 200 },
    { name: "description", label: "Descrição técnica", kind: "area", required: true, maxLength: 8000 },
  ];
  return (
    <section className="panel">
      <div className="sectionhead"><h2>Recomendações técnicas (RF-084)</h2>{writable && <button className="btn btn-sm btn-primary" onClick={() => setSt({ values: { kind: "", suggestedDeadline: "", title: "", description: "" } })}>Nova recomendação</button>}</div>
      {!items.length ? <p className="muted">Nenhuma recomendação.</p> : <ul className="rowlist">{items.map((r) => (
        <li key={r.id} style={{ display: "block", opacity: r.status === "ACTIVE" ? 1 : 0.6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span><b className="mono">{r.publicCode}</b> <b>{r.title}</b> <span className="badge badge-plain">{recommendationKindLabels[r.kind]}</span>{r.status !== "ACTIVE" && <span className="badge badge-off" style={{ marginLeft: 6 }}>desativada</span>}</span>
            {writable && <span className="actions">{r.status === "ACTIVE" && <button className="btn btn-sm btn-quiet" onClick={() => setSt({ id: r.id, values: { kind: r.kind, suggestedDeadline: s(r.suggestedDeadline), title: r.title, description: r.description } })}>Editar</button>}
              <button className="btn btn-sm btn-quiet" disabled={busy} onClick={async () => { await run(() => api(`/api/recommendations/${r.id}/${r.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), "Recomendação atualizada."); reload(); }}>{r.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></span>}
          </div>
          <div className="prewrap">{r.description}</div>{r.suggestedDeadline && <div className="sub">Prazo sugerido: {fdate(r.suggestedDeadline)}</div>}
          <div className="who">por {r.createdBy} em {fdt(r.createdAt)}{r.updatedAt !== r.createdAt && ` · alterada por ${r.updatedBy} em ${fdt(r.updatedAt)}`}</div>
        </li>))}</ul>}
      <FormModal title={st?.id ? "Editar recomendação" : "Nova recomendação técnica"} fields={fields} state={st} okMsg="Recomendação salva."
        onClose={() => setSt(undefined)} onSaved={() => { setSt(undefined); reload(); }}
        submit={(v, id) => (id ? api(`/api/recommendations/${id}`, { method: "PUT", body: v }) : api(`/api/occurrences/${occurrenceId}/recommendations`, { body: v }))} />
    </section>
  );
}

type Scen = { id: string; title: string; assumption: string | null; expectedEvolution: string; consequences: string | null; horizon: string | null; basis: string };
/** RF-083: cenários fundamentados de evolução do diagnóstico. */
export function ScenarioList({ diagnosisId, items, editable, reload }: { diagnosisId: string; items: Scen[]; editable: boolean; reload: () => void }) {
  const { busy, run } = useAction();
  const [st, setSt] = useState<FormState>(undefined);
  const fields: Field[] = [
    { name: "title", label: "Cenário", required: true, maxLength: 200, hint: "Ex.: sem intervenção, com reparo localizado" },
    { name: "assumption", label: "Premissa", kind: "area", maxLength: 2000 }, { name: "expectedEvolution", label: "Evolução esperada", kind: "area", required: true, maxLength: 4000 },
    { name: "consequences", label: "Consequências", kind: "area", maxLength: 4000 }, { name: "horizon", label: "Horizonte de tempo", maxLength: 200 },
    { name: "basis", label: "Fundamentação", kind: "area", required: true, maxLength: 4000 },
  ];
  return (
    <div style={{ marginTop: 8 }}>
      <div className="sectionhead"><h3 style={{ margin: 0 }}>Cenários de evolução ({items.length})</h3>{editable && <button className="btn btn-sm" onClick={() => setSt({ values: { title: "", assumption: "", expectedEvolution: "", consequences: "", horizon: "", basis: "" } })}>Novo cenário</button>}</div>
      {items.map((x) => (
        <div key={x.id} style={{ borderTop: "1px solid var(--rule-2)", padding: "6px 0" }}>
          <b>{x.title}</b>{x.horizon && <span className="muted"> · {x.horizon}</span>}{x.assumption && <div className="sub">Premissa: {x.assumption}</div>}
          <div>{x.expectedEvolution}</div>{x.consequences && <div className="sub">Consequências: {x.consequences}</div>}<div className="sub">Fundamentação: {x.basis}</div>
          {editable && <span className="actions"><button className="linkbtn" onClick={() => setSt({ id: x.id, values: { title: x.title, assumption: s(x.assumption), expectedEvolution: x.expectedEvolution, consequences: s(x.consequences), horizon: s(x.horizon), basis: x.basis } })}>editar</button>
            <button className="linkbtn" disabled={busy} onClick={async () => { await run(() => api(`/api/diagnosis-scenarios/${x.id}`, { method: "DELETE" }), "Cenário removido."); reload(); }}>remover</button></span>}
        </div>))}
      <FormModal title={st?.id ? "Editar cenário" : "Novo cenário"} fields={fields} state={st} okMsg="Cenário salvo." onClose={() => setSt(undefined)} onSaved={() => { setSt(undefined); reload(); }}
        submit={(v, id) => (id ? api(`/api/diagnosis-scenarios/${id}`, { method: "PUT", body: v }) : api(`/api/diagnoses/${diagnosisId}/scenarios`, { body: v }))} />
    </div>
  );
}

type H = { id: string; at: string; by: string | null; entity: string; target: string | null; action: string; changes: unknown };
const fmtVal = (v: unknown) => (v === null || v === undefined || v === "" ? "(vazio)" : typeof v === "object" ? JSON.stringify(v) : String(v));
/** RF-079/RF-086: histórico de alterações (campo e escritório) com valores anteriores e novos. */
export function HistoryPanel({ occurrenceId }: { occurrenceId: string }) {
  const [open, setOpen] = useState(false);
  const h = useFetch<H[]>(open ? `/api/occurrences/${occurrenceId}/history` : null);
  return (
    <section className="panel">
      <div className="sectionhead"><h2>Histórico de alterações (RF-079)</h2><button className="btn btn-sm" onClick={() => setOpen((x) => !x)}>{open ? "Ocultar" : "Mostrar"}</button></div>
      {open && (!h.data ? <p className="muted">Carregando…</p> : <ul className="rowlist">{h.data.map((r) => {
        const ch = (r.changes && typeof r.changes === "object" ? (r.changes as Record<string, unknown>).changes ?? r.changes : null) as Record<string, unknown> | null;
        const pairs = ch ? Object.entries(ch).filter(([, x]) => x && typeof x === "object" && "from" in (x as object)) as [string, { from: unknown; to: unknown }][] : [];
        return (
          <li key={r.id} style={{ display: "block" }}><b>{r.action}</b> <span className="muted">· {r.target ?? r.entity}</span> <span className="who">por {r.by ?? "—"} em {fdt(r.at)}</span>
            {pairs.map(([k, x]) => <div key={k} className="sub">{k}: <s>{fmtVal(x.from)}</s> → {fmtVal(x.to)}</div>)}</li>);
      })}</ul>)}
    </section>
  );
}
