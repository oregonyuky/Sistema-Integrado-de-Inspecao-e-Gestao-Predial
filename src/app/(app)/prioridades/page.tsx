"use client";
import { useState } from "react";
import { api } from "@/ui/api";
import { FormModal, type FormState } from "@/components/FormModal";
import { ErrorBox, Loading, StatusBadge, opts, useAction, useCan, useFetch } from "@/ui/kit";
import { priorityLabels } from "@/components/PriorityPanels";

type Crit = { id: string; level: "P1" | "P2" | "P3"; title: string; description: string; normReference: string | null; normSectionId: string | null; normSection: string | null; builtin: boolean; status: "ACTIVE" | "INACTIVE" };
type Method = { id: string; code: string; name: string; description: string | null; probabilityLabel: string; consequenceLabel: string; probabilityLevels: string[]; consequenceLevels: string[]; bands: { max: number; label: string }[]; builtin: boolean; status: "ACTIVE" | "INACTIVE" };
type Norm = { code: string; editions: { edition: string; sections: { id: string; ref: string; title: string }[] }[] };

/** RF-069/RF-075: critérios normativos de prioridade e metodologias auxiliares de risco (configuração da organização). */
export default function PrioritiesConfigPage() {
  const can = useCan(); const { busy, run } = useAction();
  const crit = useFetch<Crit[]>("/api/priority-criteria?status=ALL");
  const meth = useFetch<Method[]>("/api/risk-methodologies?status=ALL");
  const norms = useFetch<Norm[]>("/api/norms?status=ACTIVE");
  const [c, setC] = useState<FormState>(undefined);
  const [m, setM] = useState<FormState>(undefined);
  const sections = (norms.data ?? []).flatMap((n) => n.editions.flatMap((e) => e.sections.map((x) => [x.id, `${n.code}:${e.edition} — ${x.ref} ${x.title}`] as [string, string])));
  const toggle = async (kind: "priority-criteria" | "risk-methodologies", id: string, active: boolean, reload: () => void) => { await run(() => api(`/api/${kind}/${id}/${active ? "deactivate" : "reactivate"}`, { method: "POST" }), "Atualizado."); reload(); };
  return (
    <>
      <div className="pagehead"><div><h1>Prioridade e risco</h1><p className="meta">Critérios consultados ao atribuir P1, P2 ou P3 e metodologias auxiliares de probabilidade × consequência. A matriz auxiliar nunca substitui a prioridade normativa.</p></div></div>
      <section className="panel">
        <div className="sectionhead"><h2>Critérios de prioridade (RF-069)</h2>{can.admin && <button className="btn btn-sm btn-primary" onClick={() => setC({ values: { level: "", title: "", description: "", normSectionId: "", normReference: "" } })}>Novo critério</button>}</div>
        <div className="alert alert-info" style={{ marginBottom: 10 }}>Os textos padrão foram redigidos para o sistema e <b>não reproduzem a ABNT NBR 16747</b>. A equipe técnica deve conferi-los com a norma, ajustar a redação e indicar a seção correspondente da biblioteca de normas.</div>
        {crit.error ? <ErrorBox error={crit.error} onRetry={crit.reload} /> : !crit.data ? <Loading /> : <ul className="rowlist">{crit.data.map((k) => (
          <li key={k.id} style={{ display: "block", opacity: k.status === "ACTIVE" ? 1 : 0.6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><span><span className="badge badge-plain">{k.level}</span> <b>{k.title}</b>{k.builtin && <span className="sub"> · padrão</span>} <StatusBadge status={k.status} /></span>
              {can.admin && <span className="actions"><button className="btn btn-sm btn-quiet" onClick={() => setC({ id: k.id, values: { level: k.level, title: k.title, description: k.description, normSectionId: k.normSectionId ?? "", normReference: k.normReference ?? "" } })}>Editar</button>
                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => toggle("priority-criteria", k.id, k.status === "ACTIVE", crit.reload)}>{k.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></span>}</div>
            <div className="prewrap">{k.description}</div>{(k.normSection || k.normReference) && <div className="sub">{[k.normSection, k.normReference].filter(Boolean).join(" · ")}</div>}
          </li>))}</ul>}
      </section>
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="sectionhead"><h2>Metodologias auxiliares de risco (RF-071/RF-075)</h2>{can.admin && <button className="btn btn-sm btn-primary" onClick={() => setM({ values: { code: "", name: "", description: "", probabilityLabel: "Probabilidade", consequenceLabel: "Consequência", probabilityLevels: "Baixa\nMédia\nAlta", consequenceLevels: "Leve\nModerada\nGrave", bands: "2: Risco baixo\n4: Risco moderado\n9: Risco alto" } })}>Nova metodologia</button>}</div>
        {!meth.data ? <Loading /> : meth.data.map((x) => (
          <article key={x.id} className="panel" style={{ marginTop: 10, opacity: x.status === "ACTIVE" ? 1 : 0.6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><span><b>{x.name}</b> <span className="mono sub">{x.code}</span> <StatusBadge status={x.status} /></span>
              {can.admin && <span className="actions"><button className="btn btn-sm btn-quiet" onClick={() => setM({ id: x.id, values: { code: x.code, name: x.name, description: x.description ?? "", probabilityLabel: x.probabilityLabel, consequenceLabel: x.consequenceLabel, probabilityLevels: x.probabilityLevels.join("\n"), consequenceLevels: x.consequenceLevels.join("\n"), bands: x.bands.map((b) => `${b.max}: ${b.label}`).join("\n") } })}>Editar</button>
                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => toggle("risk-methodologies", x.id, x.status === "ACTIVE", meth.reload)}>{x.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></span>}</div>
            {x.description && <p className="muted" style={{ margin: "4px 0" }}>{x.description}</p>}
            <div className="tablewrap"><table className="t" style={{ maxWidth: 640 }}><thead><tr><th>{x.probabilityLabel} \\ {x.consequenceLabel}</th>{x.consequenceLevels.map((l, j) => <th key={j}>{j + 1}. {l}</th>)}</tr></thead>
              <tbody>{x.probabilityLevels.map((pl, i) => <tr key={i}><th>{i + 1}. {pl}</th>{x.consequenceLevels.map((_, j) => { const sc = (i + 1) * (j + 1); const b = x.bands.find((bb) => sc <= bb.max); return <td key={j}>{sc} <span className="sub">{b?.label}</span></td>; })}</tr>)}</tbody></table></div>
          </article>))}
        <p className="hint">Mudar uma metodologia não altera as avaliações já feitas: cada uma guarda o resultado calculado na época.</p>
      </section>
      <FormModal title={c?.id ? "Editar critério" : "Novo critério de prioridade"} state={c} okMsg="Critério salvo." wide
        fields={[{ name: "level", label: "Prioridade", kind: "select", required: true, options: opts(priorityLabels), span: 6 }, { name: "title", label: "Título", required: true, maxLength: 200, span: 6 },
          { name: "description", label: "Critério", kind: "area", required: true, maxLength: 4000 }, { name: "normSectionId", label: "Seção normativa", kind: "select", options: sections }, { name: "normReference", label: "Referência (texto)", maxLength: 500 }]}
        onClose={() => setC(undefined)} onSaved={() => { setC(undefined); crit.reload(); }}
        submit={(v, id) => (id ? api(`/api/priority-criteria/${id}`, { method: "PUT", body: v }) : api("/api/priority-criteria", { body: v }))} />
      <FormModal title={m?.id ? "Editar metodologia" : "Nova metodologia auxiliar"} state={m} okMsg="Metodologia salva." wide
        fields={[{ name: "code", label: "Código", required: true, maxLength: 40, span: 4 }, { name: "name", label: "Nome", required: true, maxLength: 200, span: 8 }, { name: "description", label: "Descrição", kind: "area", maxLength: 2000 },
          { name: "probabilityLabel", label: "Nome do 1º eixo", required: true, maxLength: 60, span: 6 }, { name: "consequenceLabel", label: "Nome do 2º eixo", required: true, maxLength: 60, span: 6 },
          { name: "probabilityLevels", label: "Níveis do 1º eixo (um por linha, do menor ao maior)", kind: "area", required: true, span: 6 }, { name: "consequenceLevels", label: "Níveis do 2º eixo (um por linha)", kind: "area", required: true, span: 6 },
          { name: "bands", label: "Faixas do resultado (\"até: rótulo\", uma por linha)", kind: "area", required: true, hint: "O resultado é o produto dos níveis. Ex.: 2: Risco baixo" }]}
        onClose={() => setM(undefined)} onSaved={() => { setM(undefined); meth.reload(); }}
        submit={(v, id) => {
          const lines = (x: unknown) => String(x ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
          const body = { ...v, probabilityLevels: lines(v.probabilityLevels), consequenceLevels: lines(v.consequenceLevels), bands: lines(v.bands).map((l) => { const [mx, ...rest] = l.split(":"); return { max: Number(mx), label: rest.join(":").trim() }; }) };
          return id ? api(`/api/risk-methodologies/${id}`, { method: "PUT", body }) : api("/api/risk-methodologies", { body });
        }} />
    </>
  );
}
