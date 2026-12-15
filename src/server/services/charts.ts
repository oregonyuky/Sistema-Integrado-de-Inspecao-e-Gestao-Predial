import { z } from "zod";
import { db } from "../db";
import type { Ctx } from "../context";
import { invalid, notFound } from "../errors";
import { assertProjectAccess } from "../access";
import { uuid } from "../validation";
import { day } from "../serializers";
import { allows } from "@/lib/permissions";
import { ensureUuid } from "./common";
import { loadGeometry } from "./field-geometry";

/**
 * Dados dos gráficos por módulo. Só conta o que o usuário pode ver (escopo de empreendimentos e módulos do perfil):
 * uma seção sem permissão volta como null.
 */

const can = (ctx: Ctx, m: Parameters<typeof allows>[1]) => allows(ctx.permissions, m, "VIEW");
const today = () => new Date().toISOString().slice(0, 10);
type Count = { label: string; value: number };
const counts = (m: Map<string, number>, sortBy: "value" | "none" = "value"): Count[] => {
  const out = [...m.entries()].map(([label, value]) => ({ label, value }));
  return sortBy === "value" ? out.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)) : out;
};
const inc = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

/** Empreendimentos (carteira): ocorrências da inspeção mais recente, ações atrasadas e componentes. */
export async function portfolioCharts(ctx: Ctx) {
  const org = ctx.organizationId;
  const projects = await db.project.findMany({ where: { organizationId: org, status: "ACTIVE", ...(ctx.projectScope ? { id: { in: ctx.projectScope } } : {}) }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } });
  const pids = projects.map((p) => p.id);
  const camps = await db.inspectionCampaign.findMany({ where: { projectId: { in: pids }, campaignStatus: { not: "CANCELLED" } }, select: { id: true, projectId: true }, orderBy: [{ plannedStart: "desc" }, { code: "desc" }] });
  const latest = new Map<string, string>();
  for (const c of camps) if (!latest.has(c.projectId)) latest.set(c.projectId, c.id);
  const [occ, acts, comps] = await Promise.all([
    can(ctx, "ANALISE") ? db.fieldOccurrence.findMany({ where: { organizationId: org, status: "ACTIVE", record: { campaignId: { in: [...latest.values()] } } }, select: { record: { select: { campaign: { select: { projectId: true } } } } } }) : null,
    can(ctx, "ACOES") ? db.actionItem.findMany({ where: { organizationId: org, status: "ACTIVE", executionStatus: { not: "DONE" }, dueDate: { lt: new Date(`${today()}T00:00:00Z`) }, plan: { status: "ACTIVE", projectId: { in: pids } } }, select: { plan: { select: { projectId: true } } } }) : null,
    can(ctx, "CADASTROS") ? db.component.groupBy({ by: ["projectId"], where: { organizationId: org, projectId: { in: pids }, status: "ACTIVE" }, _count: true }) : null,
  ]);
  const by = <T,>(rows: T[] | null, pid: (r: T) => string) => { if (!rows) return null; const m = new Map<string, number>(); for (const r of rows) inc(m, pid(r)); return m; };
  const oc = by(occ, (r) => r.record.campaign.projectId); const ac = by(acts, (r) => r.plan.projectId);
  const cc = comps ? new Map(comps.map((c) => [c.projectId, c._count])) : null;
  const series = (m: Map<string, number> | null) => (m ? projects.map((p) => ({ id: p.id, label: p.name, value: m.get(p.id) ?? 0 })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)) : null);
  return { occurrences: series(oc), overdueActions: series(ac), components: series(cc) };
}

const RISK = ["HIGH", "MEDIUM", "LOW", "NONE"] as const;

/** Gráficos de um empreendimento: estrutura, componentes, ocorrências, riscos, mapa de calor e campanhas. */
export async function projectCharts(ctx: Ctx, projectId: string, raw: unknown) {
  ensureUuid(projectId, "Empreendimento");
  const p = await db.project.findFirst({ where: { id: projectId, organizationId: ctx.organizationId }, select: { id: true } });
  if (!p) throw notFound("Empreendimento");
  assertProjectAccess(ctx, p.id);
  const q = z.object({ campaignId: uuid.optional().catch(undefined) }).parse(raw ?? {});
  const geo = await loadGeometry(ctx, p.id);
  const camps = await db.inspectionCampaign.findMany({ where: { projectId: p.id, campaignStatus: { not: "CANCELLED" } }, select: { id: true, code: true, title: true, plannedStart: true }, orderBy: [{ plannedStart: "asc" }, { code: "asc" }] });
  if (q.campaignId && !camps.some((c) => c.id === q.campaignId)) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
  const considered = q.campaignId ? camps.find((c) => c.id === q.campaignId)! : camps[camps.length - 1] ?? null;

  // ── Estrutura e componentes ──
  let structure: { byFloor: Count[] } | null = null;
  let components: { bySystem: Count[]; byAge: Count[]; total: number } | null = null;
  if (can(ctx, "CADASTROS")) {
    const comps = await db.component.findMany({ where: { projectId: p.id, status: "ACTIVE" }, select: { typeId: true, locationId: true, installedOn: true } });
    const floor = new Map<string, number>(); const sys = new Map<string, number>();
    const AGES = ["Até 5 anos", "5 a 10 anos", "10 a 20 anos", "Mais de 20 anos", "Sem data"];
    const age = new Map<string, number>(AGES.map((a) => [a, 0]));
    const now = Date.now();
    const order = new Map<string, string>();
    for (const c of comps) {
      const path = geo.pathOf(c.locationId, c.typeId);
      const key = !path.area ? "Sem local" : path.floor ? `${path.area.name} › ${path.floor.name}` : path.area.name;
      inc(floor, key);
      order.set(key, `${String(path.area?.sort ?? 9999).padStart(5, "0")}|${path.area?.name ?? "~"}|${String(1000 + (geo.lMap.get(path.floor?.id ?? "")?.floorOrder ?? 900)).padStart(5, "0")}`);
      inc(sys, path.system?.name ?? "Sem sistema");
      const y = c.installedOn ? (now - c.installedOn.getTime()) / (365.25 * 864e5) : null;
      inc(age, y === null ? "Sem data" : y <= 5 ? "Até 5 anos" : y <= 10 ? "5 a 10 anos" : y <= 20 ? "10 a 20 anos" : "Mais de 20 anos");
    }
    structure = { byFloor: counts(floor, "none").sort((a, b) => (order.get(a.label) ?? "").localeCompare(order.get(b.label) ?? "")) };
    components = { bySystem: counts(sys), byAge: AGES.map((a) => ({ label: a, value: age.get(a)! })), total: comps.length };
  }

  // ── Ocorrências, riscos e mapa de calor (inspeção considerada) ──
  let occurrences = null;
  let campaigns = null;
  if (can(ctx, "ANALISE")) {
    const occ = considered ? await db.fieldOccurrence.findMany({
      where: { status: "ACTIVE", record: { campaignId: considered.id } },
      select: { currentPriority: true, riskSafety: true, riskHabitability: true, riskFunctionality: true, record: { select: { component: { select: { typeId: true, locationId: true } } } } },
    }) : [];
    const byPriority = { P1: 0, P2: 0, P3: 0, NONE: 0 };
    const bySys = new Map<string, Record<string, number>>();
    const risk = { safety: { HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0, UNSET: 0 }, habitability: { HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0, UNSET: 0 }, functionality: { HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0, UNSET: 0 } };
    const heat = new Map<string, Map<string, number>>(); const areas = new Map<string, number>();
    for (const o of occ) {
      const pr = (o.currentPriority ?? "NONE") as keyof typeof byPriority;
      byPriority[pr]++;
      const path = geo.pathOf(o.record.component.locationId, o.record.component.typeId);
      const s = path.system?.name ?? "Sem sistema";
      const row = bySys.get(s) ?? { P1: 0, P2: 0, P3: 0, NONE: 0 }; row[pr]++; bySys.set(s, row);
      risk.safety[(o.riskSafety ?? "UNSET") as keyof typeof risk.safety]++;
      risk.habitability[(o.riskHabitability ?? "UNSET") as keyof typeof risk.safety]++;
      risk.functionality[(o.riskFunctionality ?? "UNSET") as keyof typeof risk.safety]++;
      const a = path.area?.name ?? "Sem local";
      areas.set(a, path.area?.sort ?? 9999);
      const h = heat.get(s) ?? new Map<string, number>(); inc(h, a); heat.set(s, h);
    }
    const sysRows = [...bySys.entries()].map(([label, values]) => ({ label, values })).sort((x, y) => Object.values(y.values).reduce((a, b) => a + b, 0) - Object.values(x.values).reduce((a, b) => a + b, 0));
    const cols = [...areas.entries()].sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0])).map(([n]) => n);
    const rows = sysRows.map((r) => r.label);
    occurrences = {
      campaign: considered ? { id: considered.id, code: considered.code, title: considered.title } : null,
      total: occ.length, byPriority, bySystem: sysRows,
      risk: [["Segurança", risk.safety], ["Habitabilidade", risk.habitability], ["Funcionalidade", risk.functionality]].map(([label, values]) => ({ label: label as string, values: values as Record<string, number> })),
      heatmap: { rows, cols, values: rows.map((r) => cols.map((c) => heat.get(r)?.get(c) ?? 0)) },
    };

    // ── Campanhas: evolução entre inspeções e avanço da considerada ──
    const all = await db.fieldOccurrence.findMany({ where: { status: "ACTIVE", record: { campaignId: { in: camps.map((c) => c.id) } } }, select: { currentPriority: true, previousOccurrenceId: true, record: { select: { campaignId: true } } } });
    const timeline = camps.map((c) => {
      const os = all.filter((o) => o.record.campaignId === c.id);
      return { code: c.code, date: day(c.plannedStart), total: os.length, persistent: os.filter((o) => o.previousOccurrenceId).length, p1: os.filter((o) => o.currentPriority === "P1").length };
    });
    let progress: { date: string; done: number }[] = []; let scope = 0;
    if (considered) {
      const recs = await db.inspectionRecord.findMany({ where: { campaignId: considered.id, inScope: true }, select: { coverage: true, updatedAt: true } });
      scope = recs.length;
      const byDay = new Map<string, number>();
      for (const r of recs) if (r.coverage !== "PENDING") inc(byDay, r.updatedAt.toISOString().slice(0, 10));
      let acc = 0;
      progress = [...byDay.entries()].sort().map(([date, n]) => ({ date, done: (acc += n) }));
    }
    campaigns = { timeline, progress, scope, campaign: considered ? { id: considered.id, code: considered.code } : null };
  }
  return { structure, components, occurrences, campaigns, riskLevels: RISK };
}
