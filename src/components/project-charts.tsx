"use client";
import { useEffect, useState, type ReactNode } from "react";
import { qs } from "@/ui/api";
import { ErrorBox, Loading, SelectField, useFetch } from "@/ui/kit";
import { CH, ChartCard, ChartGrid, Donut, Gantt, HBars, Heatmap, LineChart, PRIORITY_COLORS, PRIORITY_LABELS, StackedBars, type GanttRow } from "./charts";

type Count = { label: string; value: number };
export type ProjectChartData = {
  structure: { byFloor: Count[] } | null;
  components: { bySystem: Count[]; byAge: Count[]; total: number } | null;
  occurrences: {
    campaign: { id: string; code: string; title: string } | null; total: number; byPriority: Record<"P1" | "P2" | "P3" | "NONE", number>;
    bySystem: { label: string; values: Record<string, number> }[]; risk: { label: string; values: Record<string, number> }[];
    heatmap: { rows: string[]; cols: string[]; values: number[][] };
  } | null;
  campaigns: { timeline: { code: string; date: string | null; total: number; persistent: number; p1: number }[]; progress: { date: string; done: number }[]; scope: number; campaign: { id: string; code: string } | null } | null;
};

/** Seção recolhível "Gráficos", lembrando a escolha no navegador. */
export function ChartSection({ id, title = "Gráficos", children, extra }: { id: string; title?: string; children: ReactNode; extra?: ReactNode }) {
  const key = `siigp.charts.${id}`;
  const [open, setOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem(key) === "0") setOpen(false); } catch { /* sem armazenamento */ } }, [key]);
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* sem armazenamento */ } };
  return (
    <section aria-label={title} style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-sm btn-quiet" aria-expanded={open} onClick={toggle}>{open ? "▾" : "▸"} {title}</button>
        {open && extra}
      </div>
      {open && children}
    </section>
  );
}

const fdm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const PKEYS = (["P1", "P2", "P3", "NONE"] as const).map((k) => ({ key: k, label: PRIORITY_LABELS[k], color: PRIORITY_COLORS[k] }));
const RKEYS = [{ key: "HIGH", label: "Alto", color: CH.bad }, { key: "MEDIUM", label: "Médio", color: CH.warn }, { key: "LOW", label: "Baixo", color: CH.sky }, { key: "NONE", label: "Sem impacto", color: CH.off }, { key: "UNSET", label: "Não avaliado", color: "#d5dbd8" }];

function useCharts(projectId: string, campaignId?: string) {
  return useFetch<ProjectChartData>(`/api/projects/${projectId}/charts${qs({ campaignId: campaignId || undefined })}`);
}

/** Estrutura física: componentes por pavimento (a árvore já está na página). */
export function StructureCharts({ projectId }: { projectId: string }) {
  const { data, error, reload } = useCharts(projectId);
  return (
    <ChartSection id="estrutura">
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : !data.structure ? null : (
        <ChartCard title="Componentes por bloco e pavimento" sub="Componentes ativos, pelo local cadastrado.">
          <HBars label="Componentes por pavimento" items={data.structure.byFloor} labelWidth="45%" empty="Nenhum componente cadastrado." />
        </ChartCard>)}
    </ChartSection>
  );
}

export function ComponentCharts({ projectId }: { projectId: string }) {
  const { data, error, reload } = useCharts(projectId);
  return (
    <ChartSection id="componentes">
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : !data.components ? null : (
        <ChartGrid>
          <ChartCard title="Componentes por sistema" sub={`${data.components.total} componente(s) ativo(s).`}><HBars label="Componentes por sistema" items={data.components.bySystem} empty="Nenhum componente cadastrado." /></ChartCard>
          <ChartCard title="Componentes por idade de instalação" sub="Pela data de instalação informada no cadastro."><HBars label="Componentes por idade" items={data.components.byAge} color={CH.sky} /></ChartCard>
        </ChartGrid>)}
    </ChartSection>
  );
}

/** Ocorrências, avaliação de risco e diagnóstico predial (mapa de calor) da inspeção escolhida. */
export function OccurrenceCharts({ projectId, campaigns }: { projectId: string; campaigns: { id: string; code: string; title: string }[] }) {
  const [cid, setCid] = useState("");
  const { data, error, reload } = useCharts(projectId, cid);
  const o = data?.occurrences;
  return (
    <ChartSection id="ocorrencias" extra={
      <div style={{ minWidth: 240 }}><SelectField label="Inspeção dos gráficos" name="chartCampaign" value={cid} onChange={setCid} placeholder="Mais recente" options={campaigns.map((c) => [c.id, `${c.code} ${c.title}`])} /></div>}>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : !o ? null : !o.campaign ? <p className="muted">Nenhuma campanha neste empreendimento.</p> : (
        <ChartGrid>
          <ChartCard title="Ocorrências por prioridade" sub={`${o.campaign.code} — prioridade validada.`}>
            <Donut label="Ocorrências por prioridade" centerSub="ocorrências" empty="Nenhuma ocorrência nesta inspeção." slices={PKEYS.map((k) => ({ label: k.label, value: o.byPriority[k.key], color: k.color }))} />
          </ChartCard>
          <ChartCard title="Ocorrências por sistema e prioridade"><StackedBars label="Ocorrências por sistema e prioridade" rows={o.bySystem} keys={PKEYS} empty="Nenhuma ocorrência nesta inspeção." /></ChartCard>
          <ChartCard title="Avaliação de risco" sub="Nível de risco de cada ocorrência, por dimensão. Cada barra soma todas as ocorrências.">
            {o.total ? <StackedBars label="Risco por dimensão" rows={o.risk} keys={RKEYS} normalize /> : <p className="muted" style={{ margin: 0 }}>Nenhuma ocorrência nesta inspeção.</p>}
          </ChartCard>
          <ChartCard title="Diagnóstico predial — onde se concentram as ocorrências" sub="Sistema × bloco ou área. Mais escuro = mais ocorrências." wide>
            <Heatmap label="Mapa de calor de ocorrências por sistema e local" {...o.heatmap} empty="Nenhuma ocorrência nesta inspeção." />
          </ChartCard>
        </ChartGrid>)}
    </ChartSection>
  );
}

export function CampaignCharts({ projectId }: { projectId: string }) {
  const { data, error, reload } = useCharts(projectId);
  const c = data?.campaigns;
  return (
    <ChartSection id="campanhas">
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : !c ? null : !c.timeline.length ? null : (
        <ChartGrid min={420}>
          <ChartCard title="Ocorrências por inspeção" sub="Persistentes = ligadas a uma ocorrência da inspeção anterior.">
            <LineChart label="Ocorrências por inspeção" xs={c.timeline.map((t) => t.code)} series={[
              { label: "Ocorrências", values: c.timeline.map((t) => t.total), color: CH.steel },
              { label: "Persistentes", values: c.timeline.map((t) => t.persistent), color: CH.warn },
              { label: "Prioridade 1", values: c.timeline.map((t) => t.p1), color: CH.bad }]} />
          </ChartCard>
          <ChartCard title={`Avanço da vistoria${c.campaign ? ` — ${c.campaign.code}` : ""}`} sub={`Itens vistoriados (acumulado) de ${c.scope} no escopo, pela data do último registro de cada item.`}>
            <LineChart label="Avanço da vistoria" xs={c.progress.map((p) => fdm(p.date))} empty="Nenhum item vistoriado ainda." series={[
              { label: "Vistoriados", values: c.progress.map((p) => p.done), color: CH.ok },
              { label: "Escopo", values: c.progress.map(() => c.scope), color: CH.off }]} />
          </ChartCard>
        </ChartGrid>)}
    </ChartSection>
  );
}

// ── Gráficos montados com dados que a própria página já tem ──

type Act = { id: string; publicCode: string; title: string; dueDate: string; createdAt?: string; startedAt: string | null; completedAt: string | null; executionStatus: string; overdue: boolean };
export function ActionsGantt({ actions }: { actions: Act[] }) {
  const t = new Date().toISOString().slice(0, 10);
  const color = (a: Act) => (a.executionStatus === "DONE" ? CH.ok : a.overdue ? CH.bad : a.executionStatus === "IN_PROGRESS" ? CH.steel : a.executionStatus === "BLOCKED" ? CH.warn : CH.sky);
  const sorted = [...actions].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 40);
  const start = (a: Act) => (a.startedAt ?? a.createdAt ?? a.dueDate).slice(0, 10);
  const end = (a: Act) => (a.completedAt ?? a.dueDate).slice(0, 10);
  const dates = sorted.flatMap((a) => [start(a), end(a), a.dueDate]).concat(t).sort();
  const rows: GanttRow[] = sorted.map((a) => ({
    label: `${a.publicCode} ${a.title}`,
    bars: [{ start: start(a), end: end(a), color: color(a), title: `${a.publicCode}: ${fdm(start(a))} → prazo ${fdm(a.dueDate)}` }],
    tag: a.executionStatus === "DONE" ? "concluída" : a.overdue ? `atrasada ${Math.round((Date.parse(t) - Date.parse(a.dueDate)) / 864e5)} dia(s)` : a.executionStatus === "BLOCKED" ? "bloqueada" : a.executionStatus === "IN_PROGRESS" ? "em andamento" : "pendente",
  }));
  return (
    <ChartSection id="acoes" title="Cronograma (Gantt)">
      <ChartCard title="Cronograma das ações" sub={`Do registro (ou início) até o prazo — ou até a conclusão.${actions.length > 40 ? " Mostrando as 40 de prazo mais próximo." : ""}`}>
        <Gantt label="Cronograma das ações" rows={rows} from={dates[0] ?? t} to={dates[dates.length - 1] ?? t} today={t} empty="Nenhuma ação com esse filtro."
          legend={[{ label: "Atrasada", color: CH.bad }, { label: "Em andamento", color: CH.steel }, { label: "Pendente", color: CH.sky }, { label: "Bloqueada", color: CH.warn }, { label: "Concluída", color: CH.ok }]} />
      </ChartCard>
    </ChartSection>
  );
}

type CalItem = { activityId: string; activityCode: string; title: string; dueDate: string; state: "PLANNED" | "PENDING" | "OVERDUE" | "DONE" };
const CAL_COLORS = { DONE: CH.ok, OVERDUE: CH.bad, PENDING: CH.warn, PLANNED: CH.steel } as const;
export function MaintenanceCharts({ summary, items }: { summary: { from: string; to: string; PLANNED: number; PENDING: number; OVERDUE: number; DONE: number }; items: CalItem[] }) {
  const byAct = new Map<string, GanttRow>();
  for (const i of items) {
    const r = byAct.get(i.activityId) ?? { label: `${i.activityCode} ${i.title}`, marks: [] };
    r.marks!.push({ date: i.dueDate, color: CAL_COLORS[i.state], title: `${fdm(i.dueDate)}/${i.dueDate.slice(0, 4)}` });
    byAct.set(i.activityId, r);
  }
  const t = new Date().toISOString().slice(0, 10);
  const legend = [{ label: "Realizada", color: CH.ok }, { label: "Atrasada", color: CH.bad }, { label: "Pendente (30 dias)", color: CH.warn }, { label: "Prevista", color: CH.steel }];
  return (
    <ChartSection id="manutencao">
      <ChartGrid min={300}>
        <ChartCard title="Situação no período">
          <Donut label="Situação das manutenções" centerSub="previstas" slices={[
            { label: "Realizadas", value: summary.DONE, color: CH.ok }, { label: "Atrasadas", value: summary.OVERDUE, color: CH.bad },
            { label: "Pendentes (30 dias)", value: summary.PENDING, color: CH.warn }, { label: "Previstas", value: summary.PLANNED, color: CH.steel }]} />
        </ChartCard>
        <ChartCard title="Calendário (Gantt)" sub="Cada ponto é uma data prevista da atividade, na cor da situação." wide>
          <Gantt label="Calendário de manutenções" rows={[...byAct.values()]} from={summary.from} to={summary.to} today={t} legend={legend} empty="Nenhuma atividade no período." />
        </ChartCard>
      </ChartGrid>
    </ChartSection>
  );
}

export function DocumentCharts({ req, validity }: { req: { PENDING: number; REQUESTED: number; RECEIVED: number; UNAVAILABLE: number }; validity: Record<"VALID" | "EXPIRING" | "EXPIRED" | "MISSING" | "NONE", number> }) {
  return (
    <ChartSection id="documentos">
      <ChartGrid>
        <ChartCard title="Checklist por situação" sub="Documentos exigidos para o empreendimento.">
          <Donut label="Checklist documental" centerSub="exigidos" empty="Checklist vazio." slices={[
            { label: "Recebidos", value: req.RECEIVED, color: CH.ok }, { label: "Solicitados", value: req.REQUESTED, color: CH.steel },
            { label: "Pendentes", value: req.PENDING, color: CH.warn }, { label: "Indisponíveis", value: req.UNAVAILABLE, color: CH.off }]} />
        </ChartCard>
        <ChartCard title="Validade dos documentos" sub="Documentos ativos.">
          <Donut label="Validade dos documentos" centerSub="documentos" empty="Nenhum documento." slices={[
            { label: "Vigentes", value: validity.VALID, color: CH.ok }, { label: "Vencem em breve", value: validity.EXPIRING, color: CH.warn },
            { label: "Vencidos", value: validity.EXPIRED, color: CH.bad }, { label: "Sem data de validade", value: validity.MISSING, color: CH.sky },
            { label: "Não vencem", value: validity.NONE, color: CH.off }]} />
        </ChartCard>
      </ChartGrid>
    </ChartSection>
  );
}
