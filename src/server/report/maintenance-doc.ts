import { db } from "../db";
import type { Ctx } from "../context";
import { day, num } from "../serializers";
import { loadGeometry } from "../services/field-geometry";
import { getMaintenancePlan, maintenanceCalendar, publishedPlan } from "../services/maintenance";
import { publishedIds } from "../services/users";
import { notFound } from "../errors";
import { addDays, addMonths, revisionSourceLabels } from "@/lib/maintenance";
import { responsibleRoleLabels } from "@/lib/labels";
import * as M from "@/lib/maintenance-texts";
import type { Block } from "./blocks";

/**
 * Programa de Manutenção Predial (NBR 5674:2024) montado a partir do plano de manutenção:
 * capa, controle, 18 seções e anexos I a VI. Sai em PDF e DOCX pelo mesmo desenho de blocos do laudo.
 */

const br = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const brl = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1).replace(".", ",")}%` : "—");
const MONTHS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const ACTION_STATUS = { PENDING: "Aberta", IN_PROGRESS: "Em execução", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;

/**
 * Com `published`, o programa sai da versão publicada do plano (portal do cliente): atividades da cópia congelada,
 * e só ações e ocorrências publicadas ao cliente entram nas seções de corretivas e de reincidência.
 */
export async function maintenanceProgramBlocks(ctx: Ctx, planId: string, opts?: { published?: boolean }): Promise<{ blocks: Block[]; code: string; title: string; version: number; unpublished: boolean; author: string }> {
  const org = ctx.organizationId;
  const current = await getMaintenancePlan(ctx, planId);
  const pub = opts?.published ? await publishedPlan(ctx, planId) : null;
  if (opts?.published && !pub) throw notFound("Programa de manutenção publicado");
  const plan = pub
    ? { ...current, title: pub.title, description: pub.description, startDate: pub.startDate, horizonMonths: pub.horizonMonths, endDate: pub.endDate, unpublishedChanges: false,
        activities: pub.activities.map((a) => ({ ...a, updatedAt: pub.revision.at })) }
    : current;
  const calendar = (raw: unknown) => (pub ? pub.calendar(raw) : maintenanceCalendar(ctx, planId, raw));
  const pubActions = pub ? await publishedIds(org, plan.projectId, "ACTION") : null;
  const pubOccs = pub ? await publishedIds(org, plan.projectId, "OCCURRENCE") : null;
  const project = await db.project.findFirstOrThrow({ where: { id: plan.projectId, organizationId: org }, include: { client: true, characteristics: true, buildings: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" } } } });
  const geo = await loadGeometry(ctx, plan.projectId);
  const acts = plan.activities.filter((a) => a.status === "ACTIVE");
  const today = new Date().toISOString().slice(0, 10);
  const nowBr = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const monthYear = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", month: "long", year: "numeric" });

  // Responsáveis do empreendimento
  const assignments = await db.projectResponsibleAssignment.findMany({
    where: { projectId: plan.projectId, organizationId: org, OR: [{ endDate: null }, { endDate: { gte: new Date(today) } }] }, include: { responsible: true }, orderBy: [{ role: "asc" }, { startDate: "desc" }],
  });
  const roleName = (...roles: string[]) => { for (const r of roles) { const a = assignments.find((x) => x.role === r && x.responsible.status === "ACTIVE"); if (a) return `${a.responsible.name}${a.responsible.professionalRegistration ? ` — ${a.responsible.professionalRegistration}` : ""}`; } return null; };
  const legal = roleName("SYNDIC", "ADMINISTRATOR");
  const tech = roleName("TECHNICAL_MANAGER", "MAINTENANCE_MANAGER", "FACILITY_MANAGER");
  const version = plan.revisions[0]?.version ?? 0;
  const vText = String(version).padStart(2, "0");
  const statusText = !plan.revisions.length ? "Plano ainda sem versão publicada (conteúdo atual)" : plan.unpublishedChanges ? `Versão ${vText} publicada; há alterações ainda não publicadas (este documento mostra o conteúdo atual)` : `Versão ${vText} publicada e vigente`;

  // Sistemas do programa: os do empreendimento e os das atividades
  const sysRows = await db.projectSystem.findMany({ where: { projectId: plan.projectId, organizationId: org, status: "ACTIVE" }, include: { system: { select: { id: true, name: true, code: true } } } });
  const catalog = await db.catalogItem.findMany({ where: { organizationId: org, status: "ACTIVE" }, select: { id: true, name: true, parentId: true, kind: true } });
  const comps = await db.component.findMany({ where: { projectId: plan.projectId, organizationId: org, status: "ACTIVE" }, select: { id: true, publicCode: true, name: true, typeId: true, locationId: true, manufacturer: true, model: true, serialNumber: true, installedOn: true, tag: true } });
  const compById = new Map(comps.map((c) => [c.id, c]));
  const systemOfActivity = (a: (typeof acts)[number]) => {
    if (a.system) return a.system.name;
    const c = a.component ? compById.get(a.component.id) : undefined;
    return (c ? geo.pathOf(c.locationId, c.typeId).system?.name : null) ?? "Outros";
  };
  const sysNames = [...new Set([...sysRows.map((s) => s.system.name), ...acts.map(systemOfActivity)])].sort((a, b) => a.localeCompare(b));
  const sysCode = new Map(sysNames.map((n, i) => [n, `S${String(i + 1).padStart(2, "0")}`]));
  const inventory = sysNames.map((name) => {
    const sid = sysRows.find((s) => s.system.name === name)?.system.id;
    const children = sid ? catalog.filter((x) => x.parentId === sid).map((x) => x.name) : [];
    const usedTypes = [...new Set(comps.filter((c) => geo.pathOf(c.locationId, c.typeId).system?.name === name).map((c) => catalog.find((x) => x.id === c.typeId)?.name).filter((x): x is string => !!x))];
    const list = (usedTypes.length ? usedTypes : children).sort();
    return [sysCode.get(name)!, name, list.join(", ") || "Conforme atividades do programa"];
  });

  // Normas citadas nas atividades
  const normCodes = [...new Set(acts.flatMap((a) => a.norms.map((n) => n.label.split(" — ")[0])))].sort();

  // Calendário do horizonte do plano (cronograma, orçamento, controle) e do início do plano até hoje (indicadores)
  const start = plan.startDate!;
  const end12 = addMonths(start, 12);
  const year = await calendar({ from: start, to: end12 });
  const sinceStart = await calendar({ from: start, to: today < start ? start : today });
  const months: string[] = []; for (let i = 0; i < 12; i++) months.push(addMonths(start, i).slice(0, 7));
  const monthHead = months.map((m) => `${MONTHS[Number(m.slice(5, 7)) - 1]}${months[0].slice(0, 4) !== months[11].slice(0, 4) ? `/${m.slice(2, 4)}` : ""}`);

  // Execuções e evidências
  const execs = await db.maintenanceExecution.findMany({
    where: { organizationId: org, activityId: { in: acts.map((a) => a.id) }, status: "ACTIVE" }, include: { _count: { select: { evidences: true } } }, orderBy: { executedOn: "asc" },
  });
  const actById = new Map(acts.map((a) => [a.id, a]));
  const target = (a: (typeof acts)[number]) => (a.component ? `${a.component.publicCode} ${a.component.name}` : a.system?.name ?? "—");

  // Plano de ação (corretivas em aberto) e reincidência das ocorrências
  const openActions = await db.actionItem.findMany({
    where: { organizationId: org, status: "ACTIVE", plan: { projectId: plan.projectId }, executionStatus: { not: "DONE" }, ...(pubActions ? { id: { in: [...pubActions] } } : {}) },
    select: { publicCode: true, title: true, dueDate: true, executionStatus: true, responsible: { select: { name: true } }, occurrence: { select: { publicCode: true, currentPriority: true } } }, orderBy: { dueDate: "asc" },
  }).catch(() => []);
  const doneActions = await db.actionItem.findMany({ where: { organizationId: org, status: "ACTIVE", plan: { projectId: plan.projectId }, executionStatus: "DONE", completedAt: { not: null }, ...(pubActions ? { id: { in: [...pubActions] } } : {}) }, select: { createdAt: true, completedAt: true } }).catch(() => []);
  const occTotal = await db.fieldOccurrence.count({ where: { organizationId: org, status: "ACTIVE", record: { campaign: { projectId: plan.projectId } }, ...(pubOccs ? { id: { in: [...pubOccs] } } : {}) } }).catch(() => 0);
  const occRepeat = await db.fieldOccurrence.count({ where: { organizationId: org, status: "ACTIVE", record: { campaign: { projectId: plan.projectId } }, previousOccurrenceId: { not: null }, ...(pubOccs ? { id: { in: [...pubOccs] } } : {}) } }).catch(() => 0);
  const docs = await db.document.findMany({ where: { projectId: plan.projectId, organizationId: org, status: "ACTIVE" }, select: { title: true, createdAt: true, documentType: { select: { name: true } } }, orderBy: { createdAt: "desc" } });

  // ═════════════ Blocos ═════════════
  const b: Block[] = [];
  const toc: string[] = [];
  let n = 0;
  const section = (title: string, body: (k: number) => void) => { n++; toc.push(`${n}. ${title}`); b.push({ t: "h1", text: `${n}. ${title.toUpperCase()}` }); body(n); };
  const none = (text: string) => b.push({ t: "p", text, italic: true });

  b.push({
    t: "cover", title: project.name.toUpperCase(), kicker: M.PROGRAM_KICKER, subtitle: M.PROGRAM_SUBTITLE,
    rows: [
      ["Identificação", plan.publicCode], ["Revisão", vText], ["Emissão", monthYear], ["Empreendimento", `${project.name} (${project.code})`],
      ["Responsável legal", legal ?? "não cadastrado"], ["Responsável técnico", tech ?? "não cadastrado"], ["Situação", statusText],
    ],
    lines: [`${plan.title} — gerado pelo sistema em ${nowBr}`, "Referência: ABNT NBR 5674:2024 — Manutenção de edificações — Requisitos para o sistema de gestão de manutenção."],
  });

  b.push({ t: "h1", text: "CONTROLE DO DOCUMENTO" }, {
    t: "kv", head: ["Item", "Descrição"], rows: [
      ["Código", plan.publicCode], ["Título", `Programa de Manutenção Predial — ${plan.title}`], ["Empreendimento", project.name], ["Revisão vigente", vText],
      ["Data de emissão", nowBr], ["Vigência", `${br(plan.startDate)} a ${br(plan.endDate)} (${plan.horizonMonths} meses)`],
      ["Elaboração", plan.createdBy ?? "—"], ["Revisão técnica", tech ?? "A preencher"], ["Aprovação", legal ? `${legal} (síndico / representante legal)` : "Síndico / representante legal"],
    ],
  });
  b.push({ t: "h2", text: "Histórico de revisões" });
  plan.revisions.length
    ? b.push({ t: "table", head: ["Revisão", "Data", "Descrição", "Responsável"], widths: [12, 16, 50, 22], rows: [...plan.revisions].reverse().map((r) => [String(r.version).padStart(2, "0"), br(r.at.slice(0, 10)), `${revisionSourceLabels[r.source as keyof typeof revisionSourceLabels] ?? r.source}${r.campaign ? ` (${r.campaign.code})` : ""}${r.intervention ? ` (${r.intervention.name})` : ""}: ${r.reason}`, r.by ?? "—"]) })
    : none("Nenhuma versão publicada até a data de emissão.");
  b.push({ t: "h1", text: "SUMÁRIO" });
  const tocAt = b.length;
  b.push({ t: "pagebreak" });

  section("Apresentação", () => { for (const p of M.PRESENTATION(project.name)) b.push({ t: "p", text: p }); if (plan.description) b.push({ t: "p", text: plan.description }); });
  section("Objetivos", (k) => {
    b.push({ t: "h2", text: `${k}.1 Objetivo geral` }, { t: "p", text: M.GENERAL_OBJECTIVE });
    b.push({ t: "h2", text: `${k}.2 Objetivos específicos` }, { t: "list", items: M.SPECIFIC_OBJECTIVES });
  });
  section("Referências técnicas e documentais", () => {
    b.push({ t: "p", text: M.REFERENCES_INTRO }, { t: "list", items: M.DEFAULT_REFERENCES });
    if (normCodes.length) b.push({ t: "h2", text: "Normas indicadas nas atividades do programa" }, { t: "list", items: normCodes });
    b.push({ t: "p", text: M.REFERENCES_NOTE, italic: true });
  });
  section("Caracterização do empreendimento", (k) => {
    const ch = project.characteristics;
    b.push({ t: "h2", text: `${k}.1 Descrição geral` });
    if (project.description) b.push({ t: "p", text: project.description });
    b.push({
      t: "kv", head: ["Característica", "Descrição"], rows: ([
        ["Empreendimento", `${project.name} (${project.code})`], ["Endereço", [project.addressLine, project.addressNumber, project.district, `${project.city}/${project.state}`].filter(Boolean).join(", ")],
        ["Edificações / blocos", project.buildings.map((x) => x.name).join(", ") || null], ["Área construída (m²)", ch?.builtAreaM2?.toString().replace(".", ",") ?? null],
        ["Ano de construção", ch?.constructionYear ? String(ch.constructionYear) : null], ["Ocupação", ch?.occupancyType ?? null], ["Tipologia", ch?.constructionTypology ?? null],
      ] as [string, string | null][]).filter((r): r is [string, string] => !!r[1]),
    });
    b.push({ t: "h2", text: `${k}.2 Inventário dos sistemas` });
    inventory.length ? b.push({ t: "table", head: ["Código", "Sistema", "Abrangência"], widths: [12, 30, 58], rows: inventory }) : none("Nenhum sistema cadastrado.");
    b.push({ t: "p", text: M.INVENTORY_NOTE, italic: true });
  });
  section("Diretrizes para a gestão da manutenção", (k) => {
    b.push({ t: "h2", text: `${k}.1 Modalidades de manutenção` }, { t: "table", head: ["Modalidade", "Caracterização", "Exemplos"], widths: [18, 40, 42], rows: M.MODALITIES });
    b.push({ t: "h2", text: `${k}.2 Responsáveis pela execução` });
    const resp = new Map<string, { name: string; company: string | null; n: number }>();
    for (const a of acts) { const e = resp.get(a.responsible.id) ?? { name: a.responsible.name, company: a.responsible.companyName, n: 0 }; e.n++; resp.set(a.responsible.id, e); }
    resp.size ? b.push({ t: "table", head: ["Responsável", "Empresa", "Atividades do programa"], widths: [38, 38, 24], rows: [...resp.values()].map((r) => [r.name, r.company ?? "—", String(r.n)]) }) : none("Nenhuma atividade com responsável.");
    b.push({ t: "p", text: M.RESPONSIBLE_NOTE, italic: true });
    b.push({ t: "h2", text: `${k}.3 Critérios para definição das periodicidades` });
    for (const p of M.PERIODICITY_CRITERIA) b.push({ t: "p", text: p });
  });

  const prev = acts.filter((a) => a.maintenanceType === "PREVENTIVE" || a.maintenanceType === "PREDICTIVE");
  section("Programa de manutenção preventiva", (k) => {
    b.push({ t: "p", text: M.PREVENTIVE_INTRO });
    if (!prev.length) return none("Nenhuma atividade preventiva ou preditiva cadastrada.");
    const groups = [...new Set(prev.map(systemOfActivity))].sort((x, y) => (sysCode.get(x) ?? "").localeCompare(sysCode.get(y) ?? ""));
    groups.forEach((g, i) => {
      b.push({ t: "h2", text: `${k}.${i + 1} ${g}` });
      b.push({
        t: "table", small: true, head: ["Elemento / componente", "Atividade de manutenção", "Periodicidade", "Responsável", "Referência / evidência"], widths: [18, 34, 14, 14, 20],
        rows: prev.filter((a) => systemOfActivity(a) === g).map((a) => [
          a.component ? `${a.component.publicCode} ${a.component.name}` : "Sistema em geral",
          `${a.publicCode} ${a.title}${a.maintenanceType === "PREDICTIVE" ? " (preditiva)" : ""}. ${a.procedure}`,
          `${a.frequency}${a.periodicityBasis ? `\nBase: ${a.periodicityBasis}` : ""}`,
          a.responsible.name,
          [a.verification, a.referenceNotes, ...a.norms.map((x) => x.label.split(" — ")[0]), ...a.documents.map((d) => d.title)].filter(Boolean).join("; "),
        ]),
      });
    });
  });
  section("Programa de manutenção rotineira", () => {
    const rot = acts.filter((a) => a.maintenanceType === "ROUTINE");
    rot.length ? b.push({ t: "table", head: ["Atividade", "Frequência", "Responsável", "Evidência"], widths: [42, 16, 18, 24], rows: rot.map((a) => [`${a.publicCode} ${a.title} — ${target(a)}`, a.frequency, a.responsible.name, a.verification]) }) : none("Nenhuma atividade rotineira cadastrada.");
  });
  section("Planejamento anual da manutenção", (k) => {
    b.push({ t: "h2", text: `${k}.1 Diretrizes` }, { t: "list", items: M.ANNUAL_GUIDELINES });
    b.push({ t: "h2", text: `${k}.2 Cronograma anual (${br(start)} a ${br(addDays(end12, -1))})` });
    const marks = new Map<string, Set<string>>();
    for (const it of year.items) { if (it.dueDate >= end12) continue; const s = marks.get(it.activityId) ?? new Set(); s.add(it.dueDate.slice(0, 7)); marks.set(it.activityId, s); }
    const schedRows = acts.filter((a) => marks.has(a.id)).map((a) => [`${a.publicCode} ${a.title}`, ...months.map((m) => (marks.get(a.id)!.has(m) ? "X" : ""))]);
    schedRows.length ? b.push({ t: "table", small: true, head: ["Atividade", ...monthHead], widths: [28, ...months.map(() => 6)], rows: schedRows }) : none("Nenhuma atividade prevista nos próximos 12 meses.");
    b.push({ t: "p", text: M.SCHEDULE_NOTE, italic: true });
    b.push({ t: "h2", text: `${k}.3 Previsão orçamentária` });
    const budget = acts.map((a) => {
      const its = year.items.filter((x) => x.activityId === a.id && x.dueDate < end12);
      const firstDue = its[0]?.dueDate ?? null;
      const planned = (a.estimatedCost ?? 0) * its.length;
      const actual = its.reduce((s, x) => s + (x.execution?.actualCost ?? 0), 0);
      const done = its.filter((x) => x.execution).length;
      const situation = !its.length ? "Fora do período" : done === its.length ? "Executado" : its.some((x) => x.state === "OVERDUE") ? "Pendente (atrasado)" : done ? "Em execução" : "Planejado";
      return { a, n: its.length, firstDue, planned, actual, situation };
    }).filter((x) => x.n && (x.a.estimatedCost !== null || x.actual));
    if (budget.length) {
      const tp = budget.reduce((s, x) => s + x.planned, 0); const ta = budget.reduce((s, x) => s + x.actual, 0);
      b.push({
        t: "table", small: true, head: ["Código", "Sistema e serviço", "Qtd. no ano", "Mês previsto", "Responsável", "Valor previsto", "Realizado", "Situação"], widths: [12, 25, 7, 9, 13, 13, 11, 10],
        rows: [...budget.map((x) => [x.a.publicCode, `${systemOfActivity(x.a)} — ${x.a.title}`, String(x.n), x.firstDue ? `${MONTHS[Number(x.firstDue.slice(5, 7)) - 1]}/${x.firstDue.slice(2, 4)}` : "—", x.a.responsible.name, brl(x.planned), brl(x.actual), x.situation]),
          ["", "TOTAL", "", "", "", brl(tp), brl(ta), ""]],
      });
    } else none("Nenhuma atividade com custo estimado no período.");
    b.push({ t: "p", text: M.BUDGET_NOTE, italic: true });
  });
  section("Priorização das intervenções", () => {
    b.push({ t: "table", head: ["Prioridade", "Critério gerencial", "Tratamento"], widths: [16, 50, 34], rows: M.PRIORITIES });
    b.push({ t: "p", text: M.PRIORITIES_NOTE, italic: true });
  });
  section("Gestão das manutenções corretivas", (k) => {
    b.push({ t: "h2", text: `${k}.1 Fluxo de atendimento` }, { t: "list", numbered: true, items: M.CORRECTIVE_FLOW });
    b.push({ t: "h2", text: `${k}.2 Conteúdo mínimo do registro` }, { t: "list", items: M.CORRECTIVE_RECORD });
    const corr = acts.filter((a) => a.maintenanceType === "CORRECTIVE");
    if (corr.length) b.push({ t: "h2", text: `${k}.3 Corretivas programadas no plano` }, { t: "table", head: ["Atividade", "Alvo", "Previsão", "Responsável"], widths: [40, 28, 14, 18], rows: corr.map((a) => [`${a.publicCode} ${a.title}`, target(a), br(a.firstDueDate), a.responsible.name]) });
    b.push({ t: "h2", text: `${k}.${corr.length ? 4 : 3} Ações corretivas em aberto (plano de ação)` });
    openActions.length ? b.push({ t: "table", small: true, head: ["Ação", "Ocorrência", "Prior.", "Responsável", "Prazo", "Situação"], widths: [36, 15, 8, 17, 12, 12], rows: openActions.map((a) => [`${a.publicCode} ${a.title}`, a.occurrence?.publicCode ?? "—", a.occurrence?.currentPriority ?? "—", a.responsible.name, br(day(a.dueDate)), `${ACTION_STATUS[a.executionStatus as keyof typeof ACTION_STATUS]}${day(a.dueDate)! < today ? " (atrasada)" : ""}`]) }) : none("Nenhuma ação corretiva em aberto.");
  });
  section("Gestão das inspeções periódicas", (k) => {
    b.push({ t: "p", text: M.INSPECTIONS_INTRO });
    b.push({ t: "h2", text: `${k}.1 Conteúdo mínimo do relatório de inspeção` }, { t: "list", numbered: true, items: M.INSPECTION_REPORT });
    b.push({ t: "h2", text: `${k}.2 Comprovação das atividades` }, { t: "list", items: M.PROOF });
  });
  section("Controle de contratação e execução", (k) => {
    b.push({ t: "h2", text: `${k}.1 Requisitos para contratação` }, { t: "list", items: M.HIRING });
    b.push({ t: "h2", text: `${k}.2 Controles antes e durante a execução` }, { t: "list", items: M.EXECUTION_CONTROLS });
  });
  section("Gestão documental", (k) => {
    b.push({ t: "h2", text: `${k}.1 Estrutura documental mínima` }, { t: "table", head: ["Código", "Documento", "Finalidade"], widths: [14, 40, 46], rows: M.DOC_STRUCTURE });
    b.push({ t: "h2", text: `${k}.2 Documentos cadastrados no empreendimento` });
    const byType = new Map<string, { n: number; last: string }>();
    for (const d of docs) { const e = byType.get(d.documentType.name) ?? { n: 0, last: d.title }; e.n++; byType.set(d.documentType.name, e); }
    byType.size ? b.push({ t: "table", head: ["Tipo de documento", "Quantidade", "Mais recente"], widths: [36, 16, 48], rows: [...byType.entries()].sort().map(([t, e]) => [t, String(e.n), e.last]) }) : none("Nenhum documento cadastrado no empreendimento.");
    b.push({ t: "h2", text: `${k}.3 Organização do arquivo` }, { t: "p", text: M.ARCHIVE_NOTE });
  });
  section("Indicadores de desempenho", () => {
    const due = sinceStart.items.filter((x) => x.dueDate <= today);
    const done = due.filter((x) => x.execution);
    const prevDue = due.filter((x) => x.maintenanceType === "PREVENTIVE" || x.maintenanceType === "PREDICTIVE");
    const prevOnTime = prevDue.filter((x) => x.execution && x.execution.executedOn <= x.dueDate);
    const withCost = done.filter((x) => x.estimatedCost !== null && x.execution!.actualCost !== null);
    const est = withCost.reduce((s, x) => s + (x.estimatedCost ?? 0), 0); const act = withCost.reduce((s, x) => s + (x.execution!.actualCost ?? 0), 0);
    const withEv = done.filter((x) => x.execution!.evidences > 0);
    const avgDays = doneActions.length ? doneActions.reduce((s, a) => s + (a.completedAt!.getTime() - a.createdAt.getTime()) / 86400000, 0) / doneActions.length : null;
    b.push({ t: "p", text: `Valores calculados pelo sistema de ${br(start)} a ${br(today < start ? start : today)}.`, italic: true });
    b.push({
      t: "table", head: ["Indicador", "Método de cálculo", "Valor atual", "Finalidade"], widths: [20, 36, 18, 26], rows: [
        ["Cumprimento do programa", "Atividades executadas ÷ atividades previstas × 100", `${pct(done.length, due.length)} (${done.length}/${due.length})`, "Avaliar execução do planejamento."],
        ["Preventivas no prazo", "Preventivas realizadas no prazo ÷ preventivas previstas × 100", `${pct(prevOnTime.length, prevDue.length)} (${prevOnTime.length}/${prevDue.length})`, "Monitorar prevenção."],
        ["Corretivas pendentes", "Quantidade de ações corretivas abertas", String(openActions.length), "Avaliar passivo de manutenção."],
        ["Taxa de retrabalho", "Serviços com retrabalho ÷ serviços concluídos × 100", "Não registrado no sistema", "Avaliar qualidade."],
        ["Prazo médio de atendimento", "Soma dos tempos de atendimento ÷ ações concluídas", avgDays === null ? "—" : `${avgDays.toFixed(1).replace(".", ",")} dias`, "Avaliar resposta."],
        ["Desvio orçamentário", "(Custo realizado − previsto) ÷ previsto × 100", est ? pct(act - est, est) : "—", "Avaliar controle financeiro."],
        ["Reincidência", "Ocorrências repetidas ÷ ocorrências totais × 100", `${pct(occRepeat, occTotal)} (${occRepeat}/${occTotal})`, "Identificar falhas recorrentes."],
        ["Índice de documentação", "Serviços com evidência documental ÷ serviços concluídos × 100", `${pct(withEv.length, done.length)} (${withEv.length}/${done.length})`, "Avaliar rastreabilidade."],
      ],
    });
    b.push({ t: "p", text: M.INDICATORS_NOTE, italic: true });
  });
  section("Responsabilidades", () => {
    b.push({ t: "table", head: ["Agente", "Responsabilidades principais"], widths: [30, 70], rows: M.ROLES });
    if (assignments.length) b.push({ t: "h2", text: "Responsáveis cadastrados no empreendimento" }, { t: "table", head: ["Função", "Nome", "Empresa / registro", "Desde"], widths: [24, 30, 30, 16], rows: assignments.map((a) => [`${responsibleRoleLabels[a.role as keyof typeof responsibleRoleLabels]}${a.roleDetail ? ` (${a.roleDetail})` : ""}`, a.responsible.name, [a.responsible.companyName, a.responsible.professionalRegistration].filter(Boolean).join(" — ") || "—", br(day(a.startDate))]) });
  });
  section("Atualização e revisão do programa", () => {
    b.push({ t: "p", text: "O programa deve ser atualizado periodicamente e sempre que houver mudanças relevantes. A revisão deve considerar:" }, { t: "list", items: M.REVIEW_TRIGGERS }, { t: "p", text: M.REVIEW_NOTE });
  });
  section("Disposições finais", () => { for (const p of M.FINAL_PROVISIONS) b.push({ t: "p", text: p }); });
  section("Aprovação do documento", () => {
    b.push({ t: "table", head: ["Responsabilidade", "Identificação", "Assinatura"], widths: [24, 46, 30], rows: [["Elaborado por", tech ?? plan.createdBy ?? "", ""], ["Revisado por", "Gestor da manutenção", ""], ["Aprovado por", legal ?? "Síndico / representante legal", ""]] });
  });

  // ── Anexos
  b.push({ t: "pagebreak" }, { t: "h1", text: "ANEXO I — CHECKLIST DE MANUTENÇÃO PREVENTIVA" });
  b.push({ t: "kv", head: ["Campo", "Preenchimento"], rows: [["Empreendimento", project.name], ["Sistema / subsistema", ""], ["Elemento / equipamento", ""], ["Localização / bloco", project.buildings.map((x) => x.name).join(" / ") || ""], ["Data da verificação", ""], ["Responsável", ""], ["Periodicidade", ""]] });
  b.push({ t: "table", head: ["Nº", "Item de verificação", "Conforme", "Não conforme", "N/A"], widths: [8, 50, 14, 16, 12], rows: M.CHECKLIST_ITEMS.map((x, i) => [String(i + 1).padStart(2, "0"), x, "", "", ""]) });
  b.push({ t: "h2", text: "Registro de não conformidades" }, { t: "table", head: ["Nº", "Descrição", "Localização", "Prioridade", "Ação recomendada"], widths: [8, 32, 22, 14, 24], rows: [["01", "", "", "", ""], ["02", "", "", "", ""], ["03", "", "", "", ""]] });
  b.push({ t: "p", text: "Encaminhamento: (  ) Sem intervenção   (  ) Programar corretiva   (  ) Solicitar avaliação especializada   (  ) Isolar/restringir área, quando necessário." });
  b.push({ t: "sign", lines: ["Responsável pela verificação", "Data: ____/____/______   Próxima verificação: ____/____/______"] });

  b.push({ t: "h1", text: "ANEXO II — MODELO DE ORDEM DE SERVIÇO" }, { t: "kv", head: ["Campo", "Informação"], rows: M.WORK_ORDER_FIELDS.map((x) => [x, ""] as [string, string]) });
  b.push({ t: "p", text: "Validação: (  ) Concluído   (  ) Parcialmente concluído   (  ) Necessita complementação   (  ) Nova avaliação técnica" });

  b.push({ t: "h1", text: "ANEXO III — LIVRO DE REGISTRO DE MANUTENÇÃO" });
  const nextDue = new Map<string, string>();
  for (const it of year.items) if (!it.execution && it.dueDate >= today && !nextDue.has(it.activityId)) nextDue.set(it.activityId, it.dueDate);
  execs.length ? b.push({
    t: "table", small: true, head: ["Sistema / alvo", "Atividade", "Data", "Responsável", "Próximo prazo", "Custo", "Evid."], widths: [19, 27, 10, 14, 10, 12, 8],
    rows: execs.map((e) => { const a = actById.get(e.activityId)!; return [`${systemOfActivity(a)} — ${target(a)}`, `${a.publicCode} ${a.title}`, br(day(e.executedOn)), e.executedBy, br(nextDue.get(a.id)), brl(num(e.actualCost)), String(e._count.evidences)]; }),
  }) : none("Nenhuma execução registrada até a data de emissão.");

  b.push({ t: "h1", text: "ANEXO IV — CADASTRO DE EQUIPAMENTOS" });
  const actComp = new Set(acts.map((a) => a.component?.id).filter(Boolean));
  const eq = comps.filter((c) => actComp.has(c.id) || c.manufacturer || c.model || c.serialNumber).sort((x, y) => x.publicCode.localeCompare(y.publicCode)).slice(0, 300);
  eq.length ? b.push({
    t: "table", small: true, head: ["Código", "Equipamento", "Localização", "Fabricante", "Modelo", "Nº de série", "Instalação"], widths: [12, 20, 22, 13, 12, 11, 10],
    rows: eq.map((c) => { const p = geo.pathOf(c.locationId, c.typeId); return [c.tag ? `${c.publicCode}\n${c.tag}` : c.publicCode, c.name, [p.area?.name, p.floor?.name, p.room?.name].filter(Boolean).join(" › ") || "—", c.manufacturer ?? "", c.model ?? "", c.serialNumber ?? "", c.installedOn ? br(day(c.installedOn)) : ""]; }),
  }) : none("Nenhum equipamento com dados de fabricação cadastrado.");
  b.push({ t: "p", text: "O cadastro deve ser ampliado após levantamento de campo e identificação de todos os equipamentos efetivamente existentes.", italic: true });

  b.push({ t: "h1", text: "ANEXO V — MATRIZ DE CONTROLE DA MANUTENÇÃO" });
  const allItems = [...sinceStart.items, ...year.items];
  acts.length ? b.push({
    t: "table", small: true, head: ["Sistema", "Atividade", "Frequência", "Última execução", "Próxima execução", "Situação", "Evidência"], widths: [15, 26, 11, 11, 11, 12, 14],
    rows: acts.map((a) => {
      const ex = execs.filter((e) => e.activityId === a.id); const last = ex[ex.length - 1];
      const overdue = allItems.some((x) => x.activityId === a.id && x.state === "OVERDUE");
      return [systemOfActivity(a), `${a.publicCode} ${a.title}`, a.frequency, last ? br(day(last.executedOn)) : "—", br(nextDue.get(a.id)), overdue ? "Atrasado" : ex.length ? "Em dia" : "Programado", ex.length ? (ex.reduce((s, e) => s + e._count.evidences, 0) ? `${ex.reduce((s, e) => s + e._count.evidences, 0)} arquivo(s)` : "Sem evidência") : "—"];
    }),
  }) : none("Nenhuma atividade no plano.");
  b.push({ t: "p", text: "Situação: Programado | Em dia | Atrasado. A situação considera as datas previstas desde o início do plano.", italic: true });

  b.push({ t: "h1", text: "ANEXO VI — MATRIZ DE RASTREABILIDADE DOCUMENTAL" }, {
    t: "table", head: ["Atividade / sistema", "Registro esperado", "Local de arquivamento", "Responsável pelo registro"], widths: [22, 34, 24, 20],
    rows: M.TRACEABILITY.map(([a, r]) => [a, r, `Sistema — ${project.code}`, ""]),
  });
  b.push({ t: "h1", text: "REFERÊNCIA DE ESTRUTURAÇÃO" }, { t: "p", text: M.STRUCTURE_REFERENCE });

  b.splice(tocAt, 0, { t: "list", items: [...toc, "Anexo I — Checklist de manutenção preventiva", "Anexo II — Modelo de ordem de serviço", "Anexo III — Livro de registro de manutenção", "Anexo IV — Cadastro de equipamentos", "Anexo V — Matriz de controle da manutenção", "Anexo VI — Matriz de rastreabilidade documental"] });
  return { blocks: b, code: plan.publicCode, title: plan.title, version, unpublished: !plan.revisions.length || plan.unpublishedChanges, author: tech ?? plan.createdBy ?? "SIIGP" };
}
