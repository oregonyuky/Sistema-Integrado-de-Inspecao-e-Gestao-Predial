"use client";
import Link from "next/link";
import { useState } from "react";
import { qs } from "@/ui/api";
import { ErrorBox, Loading, SelectField, useFetch } from "@/ui/kit";
import { conditionLabels } from "@/lib/field";
import { CH, ChartCard, ChartGrid, Donut, PRIORITY_LABELS } from "@/components/charts";

type Bar = { key: string; label: string; value: number };
type D = {
  scope: { projects: number; campaigns: { id: string; code: string; title: string; projectId: string }[] };
  kpis: {
    "KPI-001": { components: number }; "KPI-002": { inScope: number; inspected: number; inspectedPct: number; ofRegistered: number };
    "KPI-003": { total: number; PENDING: number; INACCESSIBLE: number; NOT_APPLICABLE: number }; "KPI-004": { total: number }; "KPI-005": Bar[]; "KPI-006": Bar[];
    "KPI-007": { P1: number; P2: number; P3: number; NONE: number }; "KPI-008": Bar[]; "KPI-009": { pending: number; NONE: number; DRAFT: number; IN_REVIEW: number; RETURNED: number; APPROVED: number };
    "KPI-010": { pending: number; blocked: number }; "KPI-011": { overdue: number }; "KPI-012": { done: number; total: number; donePct: number };
    "KPI-013": { total: number; PENDING: number; REQUESTED: number; RECEIVED: number; UNAVAILABLE: number; mandatoryMissing: number };
    "KPI-014": { project: { id: string; code: string; name: string }; current: { code: string; occurrences: number; inspectedPct: number }; previous: { code: string; occurrences: number; inspectedPct: number } | null; persistent: number; new: number; notFoundAgain: number }[];
    "KPI-015": ({ key: string; label: string; total: number } & Record<"GOOD" | "FAIR" | "POOR" | "CRITICAL" | "NONE", number>)[];
  };
};
const COND_COLORS = { GOOD: "var(--ok, #2f7d4f)", FAIR: "#c99a2e", POOR: "#d46a2b", CRITICAL: "var(--bad, #b3382c)", NONE: "#9aa7b1" } as const;
const n = (x: number) => x.toLocaleString("pt-BR");

function Card({ id, title, value, sub, tone, wide }: { id: string; title: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "bad" | "warn" | "ok"; wide?: boolean }) {
  return (
    <div className={`panel kpi${wide ? " kpi-largo" : ""}`} data-tone={tone}>
      <div className="kt">{title}</div>
      <div className="kv">{value}</div>
      {sub && <div className="ks">{sub}</div>}
      <div className="kid">{id}</div>
    </div>
  );
}
function Bars({ id, title, items, empty = "Sem ocorrências." }: { id: string; title: string; items: Bar[]; empty?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <section className="panel">
      <h2 className="ptitulo">{title}</h2>
      <p className="psub">{id}</p>
      {!items.length ? <p className="muted">{empty}</p> : items.map((i, ix) => (
        <div key={i.key} className="pbar">
          <span title={i.label}>{i.label}</span>
          <span className="trilho"><span data-top={ix === 0 ? "" : undefined} style={{ width: `${(i.value / max) * 100}%`, minWidth: i.value ? 4 : 0 }} /></span>
          <b>{i.value}</b>
        </div>))}
    </section>
  );
}
const PAINEL_PRIORIDADE = { P1: "#B3382C", P2: "#F28C1E", P3: "#2F5D7C", NONE: "#9AA7B1" } as const;

/** MOD-12 — RF-169: dashboard técnico com os 15 indicadores, filtrado por empreendimento e campanha. */
export default function DashboardPage() {
  const [f, setF] = useState({ projectId: "", campaignId: "" });
  const projects = useFetch<{ items: { id: string; code: string; name: string }[] }>("/api/projects?pageSize=100");
  const camps = useFetch<{ id: string; code: string; title: string; campaignStatus: string }[]>(f.projectId ? `/api/projects/${f.projectId}/campaigns` : null);
  const { data, error, loading, reload } = useFetch<D>(`/api/dashboard${qs({ projectId: f.projectId || undefined, campaignId: f.campaignId || undefined })}`);
  const k = data?.kpis;
  return (
    <div className="painel">
      <header className="painel-hero">
        <svg className="onda" aria-hidden="true" viewBox="0 0 1200 90" preserveAspectRatio="none">
          <path d="M0 50 C 300 10, 700 90, 1200 30 L1200 90 L0 90 Z" fill="#F28C1E" />
          <path d="M0 66 C 320 30, 720 104, 1200 52 L1200 90 L0 90 Z" fill="var(--paper)" />
        </svg>
        <div>
          <div>
            <p className="kicker">Inspeção e gestão predial</p>
            <h1>Painel técnico</h1>
            <p className="desc">Indicadores calculados a partir dos registros que você pode ver. Sem campanha escolhida, cada empreendimento entra com a sua campanha mais recente (não cancelada); ações e documentos são do empreendimento inteiro.</p>
          </div>
          {data && <div className="chips">
            <span>{data.scope.projects} empreendimento(s)</span>
            <span>Inspeção considerada: {data.scope.campaigns.map((c) => c.code).join(", ") || "nenhuma campanha"}</span>
          </div>}
        </div>
      </header>
      <div className="painel-corpo">
      <section className="panel painel-filtros" aria-label="Filtros">
        <SelectField label="Empreendimento" name="projectId" value={f.projectId} onChange={(v) => setF({ projectId: v, campaignId: "" })} placeholder="Todos" options={(projects.data?.items ?? []).map((p) => [p.id, `${p.code} — ${p.name}`] as [string, string])} />
        <SelectField label="Campanha" name="campaignId" value={f.campaignId} onChange={(v) => setF((o) => ({ ...o, campaignId: v }))} placeholder={f.projectId ? "Mais recente" : "Escolha o empreendimento"} disabled={!f.projectId}
          options={(camps.data ?? []).filter((c) => c.campaignStatus !== "CANCELLED").map((c) => [c.id, `${c.code} ${c.title}`] as [string, string])} />
      </section>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !k || !data ? null : (<>
        <div className="kpis">
          <Card id="KPI-001" title="Componentes cadastrados" value={n(k["KPI-001"].components)} />
          <Card id="KPI-002" title="Componentes inspecionados" value={`${n(k["KPI-002"].inspected)} · ${String(k["KPI-002"].inspectedPct).replace(".", ",")}%`} sub={`de ${n(k["KPI-002"].inScope)} no escopo da inspeção`} tone="ok" />
          <Card id="KPI-003" title="Itens não vistoriados" value={n(k["KPI-003"].total)} sub={`${k["KPI-003"].PENDING} pendente(s) · ${k["KPI-003"].INACCESSIBLE} sem acesso · ${k["KPI-003"].NOT_APPLICABLE} não se aplica`} tone={k["KPI-003"].total ? "warn" : undefined} />
          <Card id="KPI-004" title="Ocorrências" value={n(k["KPI-004"].total)} />
          <Card id="KPI-009" title="Diagnósticos pendentes" value={n(k["KPI-009"].pending)} sub={`${k["KPI-009"].NONE} sem diagnóstico · ${k["KPI-009"].DRAFT + k["KPI-009"].RETURNED} em elaboração · ${k["KPI-009"].IN_REVIEW} em validação · ${k["KPI-009"].APPROVED} aprovado(s)`} tone={k["KPI-009"].pending ? "warn" : undefined} />
          <Card id="KPI-010" title="Ações pendentes" value={n(k["KPI-010"].pending)} sub={`${k["KPI-010"].blocked} bloqueada(s)`} />
          <Card id="KPI-011" title="Ações atrasadas" value={n(k["KPI-011"].overdue)} tone={k["KPI-011"].overdue ? "bad" : undefined} />
          <Card id="KPI-012" title="Ações concluídas" value={n(k["KPI-012"].done)} sub={`${String(k["KPI-012"].donePct).replace(".", ",")}% de ${k["KPI-012"].total}`} tone="ok" />
          <Card id="KPI-013" wide title="Documentos" value={`${k["KPI-013"].RECEIVED} recebido(s)`} sub={`${k["KPI-013"].PENDING + k["KPI-013"].REQUESTED} pendente(s) (${k["KPI-013"].REQUESTED} solicitado(s)) · ${k["KPI-013"].UNAVAILABLE} indisponível(is) · ${k["KPI-013"].mandatoryMissing} obrigatório(s) faltando`} tone={k["KPI-013"].mandatoryMissing ? "warn" : undefined} />
        </div>
        <ChartGrid min={300}>
          <ChartCard title="Ocorrências por prioridade" sub="KPI-007 · prioridade validada">
            <Donut label="Ocorrências por prioridade" centerSub="ocorrências" empty="Sem ocorrências." slices={(["P1", "P2", "P3", "NONE"] as const).map((p) => ({ label: PRIORITY_LABELS[p], value: k["KPI-007"][p], color: PAINEL_PRIORIDADE[p] }))} />
          </ChartCard>
          <ChartCard title="Situação das ações" sub="KPI-010 a KPI-012">
            <Donut label="Situação das ações" centerSub="ações" empty="Sem ações." slices={[
              { label: "Concluídas", value: k["KPI-012"].done, color: CH.ok },
              { label: "Em aberto no prazo", value: Math.max(0, k["KPI-010"].pending - k["KPI-011"].overdue), color: "#0F2A4A" },
              { label: "Atrasadas", value: k["KPI-011"].overdue, color: CH.bad }]} />
          </ChartCard>
          <ChartCard title="Cobertura da inspeção" sub="KPI-002 e KPI-003 · itens do escopo">
            <Donut label="Cobertura da inspeção" center={`${String(k["KPI-002"].inspectedPct).replace(".", ",")}%`} centerSub="inspecionado" empty="Nenhum item no escopo." slices={[
              { label: "Inspecionados", value: k["KPI-002"].inspected, color: CH.ok },
              { label: "Pendentes", value: k["KPI-003"].PENDING, color: CH.off },
              { label: "Sem acesso", value: k["KPI-003"].INACCESSIBLE, color: CH.bad },
              { label: "Não se aplica", value: k["KPI-003"].NOT_APPLICABLE, color: CH.sky }]} />
          </ChartCard>
        </ChartGrid>
        <div className="painel-barras">
          <Bars id="KPI-005" title="Ocorrências por sistema" items={k["KPI-005"]} />
          <Bars id="KPI-006" title="Ocorrências por bloco" items={k["KPI-006"]} />
          <Bars id="KPI-008" title="Ocorrências por natureza" items={k["KPI-008"]} />
        </div>
        <section className="panel">
          <h2 className="ptitulo">Comparação entre inspeções</h2>
          <p className="psub">KPI-014 · inspeção considerada × anterior (entre parênteses)</p>
          {!k["KPI-014"].length ? <p className="muted">Nenhuma campanha.</p> : <div className="tablewrap"><table className="t stack">
            <thead><tr><th>Empreendimento</th><th>Inspeção</th><th>Ocorrências</th><th>Inspecionados</th><th>Persistentes</th><th>Novas</th><th>Não reencontradas</th></tr></thead>
            <tbody>{k["KPI-014"].map((c) => (
              <tr key={c.project.id}>
                <td className="first"><Link href={`/empreendimentos/${c.project.id}/ocorrencias`}>{c.project.code}</Link></td>
                <td data-label="Inspeção">{c.current.code}{c.previous && <span className="sub"> × {c.previous.code}</span>}</td>
                <td data-label="Ocorrências">{c.current.occurrences}{c.previous && <span className="sub"> ({c.previous.occurrences})</span>}</td>
                <td data-label="Inspecionados">{String(c.current.inspectedPct).replace(".", ",")}%{c.previous && <span className="sub"> ({String(c.previous.inspectedPct).replace(".", ",")}%)</span>}</td>
                <td data-label="Persistentes">{c.previous ? c.persistent : "—"}</td><td data-label="Novas">{c.previous ? c.new : "—"}</td><td data-label="Não reencontradas">{c.previous ? c.notFoundAgain : "—"}</td>
              </tr>))}</tbody></table></div>}
        </section>
        <section className="panel">
          <h2 className="ptitulo">Condição observada por sistema</h2>
          <p className="psub">KPI-015 · componentes inspecionados</p>
          {!k["KPI-015"].length ? <p className="muted">Nenhum componente inspecionado.</p> : k["KPI-015"].map((s) => (
            <div key={s.key} style={{ display: "grid", gridTemplateColumns: "minmax(90px, 30%) 1fr 36px", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 14 }}>{s.label}</span>
              <span className="covbar" title={(["GOOD", "FAIR", "POOR", "CRITICAL", "NONE"] as const).map((c) => `${c === "NONE" ? "Sem condição" : conditionLabels[c]}: ${s[c]}`).join(" · ")}>
                {(["GOOD", "FAIR", "POOR", "CRITICAL", "NONE"] as const).map((c) => s[c] ? <span key={c} style={{ width: `${(s[c] / s.total) * 100}%`, background: COND_COLORS[c] }} /> : null)}</span>
              <b style={{ textAlign: "right" }}>{s.total}</b>
            </div>))}
          <div className="sub" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6 }}>{(["GOOD", "FAIR", "POOR", "CRITICAL", "NONE"] as const).map((c) => <span key={c}><span style={{ display: "inline-block", width: 10, height: 10, background: COND_COLORS[c], borderRadius: 2, marginRight: 4 }} />{c === "NONE" ? "Sem condição" : conditionLabels[c]}</span>)}</div>
        </section>
      </>)}
      </div>
    </div>
  );
}
