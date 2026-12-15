import { z } from "zod";
import { db } from "../db";
import type { Ctx } from "../context";
import { invalid } from "../errors";
import { day } from "../serializers";
import { uuid } from "../validation";
import { loadProject } from "./common";
import { loadGeometry } from "./field-geometry";

/**
 * MOD-12 — RF-169: dashboard técnico com os 15 indicadores, filtrados por empreendimento e campanha.
 * Os números vêm dos registros que o usuário pode ver (organização e empreendimentos liberados).
 * Sem campanha escolhida, a inspeção considerada de cada empreendimento é a campanha mais recente não cancelada.
 */

const COND = ["GOOD", "FAIR", "POOR", "CRITICAL", "NONE"] as const;
type Bar = { key: string; label: string; value: number };
const bars = (m: Map<string, { label: string; value: number }>): Bar[] => [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
const inc = (m: Map<string, { label: string; value: number }>, key: string, label: string, n = 1) => { const x = m.get(key) ?? { label, value: 0 }; x.value += n; m.set(key, x); };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export async function dashboard(ctx: Ctx, raw: unknown) {
  const q = z.object({ projectId: uuid.optional().catch(undefined), campaignId: uuid.optional().catch(undefined) }).parse(raw ?? {});
  const org = ctx.organizationId;
  if (q.campaignId && !q.projectId) throw invalid("Escolha o empreendimento para filtrar por campanha.", { campaignId: "Escolha o empreendimento." });
  if (q.projectId) await loadProject(db, ctx, q.projectId);
  const projects = await db.project.findMany({
    where: { organizationId: org, status: "ACTIVE", ...(q.projectId ? { id: q.projectId } : {}), ...(ctx.projectScope ? { id: { in: q.projectId ? ctx.projectScope.filter((p) => p === q.projectId) : ctx.projectScope } } : {}) },
    select: { id: true, code: true, name: true },
  });
  const pids = projects.map((p) => p.id);
  const campaigns = await db.inspectionCampaign.findMany({ where: { organizationId: org, projectId: { in: pids }, campaignStatus: { not: "CANCELLED" } }, select: { id: true, code: true, title: true, projectId: true, plannedStart: true }, orderBy: [{ plannedStart: "desc" }, { code: "desc" }] });
  if (q.campaignId && !campaigns.some((c) => c.id === q.campaignId)) throw invalid("Campanha de outro empreendimento.", { campaignId: "Campanha inválida." });
  // Inspeção considerada por empreendimento.
  const considered = new Map<string, (typeof campaigns)[number]>();
  for (const c of campaigns) if (q.campaignId ? c.id === q.campaignId : !considered.has(c.projectId)) considered.set(c.projectId, c);
  const cids = [...considered.values()].map((c) => c.id);

  const [components, records, occs, actions, reqs] = await Promise.all([
    db.component.count({ where: { organizationId: org, projectId: { in: pids }, status: "ACTIVE" } }),
    db.inspectionRecord.findMany({ where: { campaignId: { in: cids }, inScope: true }, select: { coverage: true, condition: true, campaignId: true, component: { select: { typeId: true, locationId: true, projectId: true } } } }),
    db.fieldOccurrence.findMany({
      where: { organizationId: org, status: "ACTIVE", record: { campaignId: { in: cids } } },
      select: {
        id: true, currentPriority: true, irregularityType: { select: { id: true, name: true } }, previousOccurrenceId: true,
        record: { select: { component: { select: { typeId: true, locationId: true, projectId: true } } } },
        diagnoses: { where: { diagnosisStatus: { not: "SUPERSEDED" } }, select: { diagnosisStatus: true } },
      },
    }),
    db.actionItem.findMany({ where: { organizationId: org, status: "ACTIVE", plan: { status: "ACTIVE", projectId: { in: pids } }, ...(q.campaignId ? { occurrence: { record: { campaignId: q.campaignId } } } : {}) }, select: { executionStatus: true, dueDate: true } }),
    db.documentRequirement.findMany({ where: { organizationId: org, projectId: { in: pids }, status: "ACTIVE" }, select: { requestStatus: true, mandatory: true } }),
  ]);
  const geos = new Map(await Promise.all(pids.map(async (p) => [p, await loadGeometry(ctx, p)] as const)));
  const path = (c: { typeId: string; locationId: string | null; projectId: string }) => geos.get(c.projectId)!.pathOf(c.locationId, c.typeId);

  // KPI-001 a 003
  const inScope = records.length;
  const inspected = records.filter((r) => r.coverage === "COMPLETE" || r.coverage === "PARTIAL").length;
  const notInspected = { PENDING: records.filter((r) => r.coverage === "PENDING").length, INACCESSIBLE: records.filter((r) => r.coverage === "INACCESSIBLE").length, NOT_APPLICABLE: records.filter((r) => r.coverage === "NOT_APPLICABLE").length };

  // KPI-004 a 009
  const bySystem = new Map<string, { label: string; value: number }>(); const byBlock = new Map<string, { label: string; value: number }>(); const byNature = new Map<string, { label: string; value: number }>();
  const byPriority = { P1: 0, P2: 0, P3: 0, NONE: 0 };
  const diag = { NONE: 0, DRAFT: 0, IN_REVIEW: 0, RETURNED: 0, APPROVED: 0 };
  for (const o of occs) {
    const p = path(o.record.component);
    inc(bySystem, p.system?.id ?? "-", p.system?.name ?? "Sem sistema");
    inc(byBlock, p.area?.id ?? "-", p.area ? p.area.name : "Sem local");
    inc(byNature, o.irregularityType?.id ?? "-", o.irregularityType?.name ?? "Não classificada");
    byPriority[(o.currentPriority ?? "NONE") as keyof typeof byPriority]++;
    const d = o.diagnoses.find((x) => x.diagnosisStatus === "APPROVED") ?? o.diagnoses[0];
    diag[(d?.diagnosisStatus ?? "NONE") as keyof typeof diag]++;
  }
  // KPI-010 a 012
  const t = new Date().toISOString().slice(0, 10);
  const open = actions.filter((a) => a.executionStatus !== "DONE");
  const act = { pending: open.length, overdue: open.filter((a) => day(a.dueDate)! < t).length, done: actions.length - open.length, blocked: open.filter((a) => a.executionStatus === "BLOCKED").length, total: actions.length };
  // KPI-013
  const doc = { total: reqs.length, PENDING: 0, REQUESTED: 0, RECEIVED: 0, UNAVAILABLE: 0, mandatoryMissing: 0 };
  for (const r of reqs) { doc[r.requestStatus as "PENDING"]++; if (r.mandatory && r.requestStatus !== "RECEIVED") doc.mandatoryMissing++; }

  // KPI-014: inspeção considerada × anterior do mesmo empreendimento.
  const comparison = [];
  for (const [pid, cur] of considered) {
    const list = campaigns.filter((c) => c.projectId === pid);
    const prev = list[list.findIndex((c) => c.id === cur.id) + 1];
    const p = projects.find((x) => x.id === pid)!;
    const [curOcc, prevOcc, curRec, prevRec] = await Promise.all([
      db.fieldOccurrence.findMany({ where: { status: "ACTIVE", record: { campaignId: cur.id } }, select: { previousOccurrenceId: true } }),
      prev ? db.fieldOccurrence.findMany({ where: { status: "ACTIVE", record: { campaignId: prev.id } }, select: { id: true } }) : Promise.resolve([]),
      db.inspectionRecord.findMany({ where: { campaignId: cur.id, inScope: true }, select: { coverage: true } }),
      prev ? db.inspectionRecord.findMany({ where: { campaignId: prev.id, inScope: true }, select: { coverage: true } }) : Promise.resolve([]),
    ]);
    const linked = new Set(curOcc.map((o) => o.previousOccurrenceId).filter(Boolean));
    const insp = (rs: { coverage: string }[]) => pct(rs.filter((r) => r.coverage === "COMPLETE" || r.coverage === "PARTIAL").length, rs.length);
    comparison.push({
      project: { id: p.id, code: p.code, name: p.name }, current: { id: cur.id, code: cur.code, occurrences: curOcc.length, inspectedPct: insp(curRec) },
      previous: prev ? { id: prev.id, code: prev.code, occurrences: prevOcc.length, inspectedPct: insp(prevRec) } : null,
      persistent: linked.size, new: curOcc.filter((o) => !o.previousOccurrenceId).length, notFoundAgain: prev ? prevOcc.filter((o) => !linked.has(o.id)).length : 0,
    });
  }

  // KPI-015: condição observada por sistema.
  const cond = new Map<string, { label: string; counts: Record<(typeof COND)[number], number> }>();
  for (const r of records) {
    if (r.coverage !== "COMPLETE" && r.coverage !== "PARTIAL") continue;
    const s = path(r.component).system;
    const k = s?.id ?? "-";
    const x = cond.get(k) ?? { label: s?.name ?? "Sem sistema", counts: { GOOD: 0, FAIR: 0, POOR: 0, CRITICAL: 0, NONE: 0 } };
    x.counts[(r.condition ?? "NONE") as (typeof COND)[number]]++;
    cond.set(k, x);
  }

  return {
    filters: { projectId: q.projectId ?? null, campaignId: q.campaignId ?? null },
    scope: { projects: projects.length, campaigns: [...considered.values()].map((c) => ({ id: c.id, code: c.code, title: c.title, projectId: c.projectId })) },
    kpis: {
      "KPI-001": { components },
      "KPI-002": { inScope, inspected, inspectedPct: pct(inspected, inScope), ofRegistered: pct(inspected, components) },
      "KPI-003": { total: notInspected.PENDING + notInspected.INACCESSIBLE, ...notInspected },
      "KPI-004": { total: occs.length },
      "KPI-005": bars(bySystem),
      "KPI-006": bars(byBlock),
      "KPI-007": byPriority,
      "KPI-008": bars(byNature),
      "KPI-009": { pending: occs.length - diag.APPROVED, ...diag },
      "KPI-010": { pending: act.pending, blocked: act.blocked },
      "KPI-011": { overdue: act.overdue },
      "KPI-012": { done: act.done, total: act.total, donePct: pct(act.done, act.total) },
      "KPI-013": doc,
      "KPI-014": comparison,
      "KPI-015": [...cond.entries()].map(([key, v]) => ({ key, label: v.label, ...v.counts, total: Object.values(v.counts).reduce((a, b) => a + b, 0) })).sort((a, b) => a.label.localeCompare(b.label)),
    },
  };
}
