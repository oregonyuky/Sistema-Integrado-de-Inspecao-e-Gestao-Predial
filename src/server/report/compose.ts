import type { Report, ReportRevision, ReportTemplate } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { day } from "../serializers";
import { loadGeometry } from "../services/field-geometry";
import { getOccurrence } from "../services/occurrences";
import { LEGACY_SECTION_TITLES, REPORT_SECTIONS, type ReportAnnexPhoto, type ReportContent, type ReportOccurrence, type TemplateSection } from "@/lib/report";
import { ANAMNESIS_THEMES, DEFAULT_REFERENCES } from "@/lib/report-texts";
import { coverageLabels, intensityLabels, distributionLabels, weatherLabels } from "@/lib/field";
import { analysisResultLabels, anamnesisCategoryLabels, anamnesisSourceLabels, evaluationKindLabels, evaluationRatingLabels, requestStatusLabels, responsibleRoleLabels } from "@/lib/labels";
import { causeStatusLabels, diagnosisOutcomeLabels, evolutionLabels, mechanismStatusLabels, riskLevelLabels } from "@/lib/occurrence";

const br = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const brTs = (d: Date | null | undefined) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : null);
const kv = (pairs: [string, unknown][]): [string, string][] =>
  pairs.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "").map(([k, v]) => [k, String(v)]);
const end = (t: string) => (/[.!?…]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
const PRIO_TEXT = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3" } as const;
const ACTION_STATUS = { PENDING: "Aberta", IN_PROGRESS: "Em execução", BLOCKED: "Bloqueada", DONE: "Concluída" } as const;
const KIND_TEXT = { CORRECTIVE: "Corretiva", PREVENTIVE: "Preventiva", INVESTIGATIVE: "Investigativa" } as const;

/** Seções do modelo na ordem fixa do laudo (títulos e textos introdutórios vêm do modelo). */
export function templateSections(t: Pick<ReportTemplate, "sections">): TemplateSection[] {
  const raw = (Array.isArray(t.sections) ? t.sections : []) as Partial<TemplateSection>[];
  return REPORT_SECTIONS.map((s) => {
    const x = raw.find((r) => r.key === s.key);
    const stored = x?.title?.trim();
    return { key: s.key, title: stored && stored !== LEGACY_SECTION_TITLES[s.key] ? stored : s.title, intro: x?.intro?.trim() || null };
  });
}

/**
 * Monta o conteúdo do laudo a partir dos registros atuais do sistema e dos campos da revisão.
 * Só entram classificações e prioridades VALIDADAS e diagnósticos APROVADOS (RF-096); o resto vira ressalva.
 */
export async function composeReport(ctx: Ctx, report: Report, rev: ReportRevision, template: ReportTemplate, opts: { issuedAt?: Date } = {}): Promise<ReportContent> {
  const org = ctx.organizationId;
  const [project, campaign, geo] = await Promise.all([
    db.project.findFirstOrThrow({ where: { id: report.projectId, organizationId: org }, include: { client: true, characteristics: true, buildings: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" } } } }),
    db.inspectionCampaign.findFirstOrThrow({ where: { id: report.campaignId, organizationId: org }, include: { members: { include: { user: { select: { name: true, professionalRegistry: true } } } }, scopeSystems: { include: { system: true } } } }),
    loadGeometry(ctx, report.projectId),
  ]);
  const c = project.client; const ch = project.characteristics;

  // ── Identificação e caracterização
  const identification = {
    client: kv([["Contratante", c.name], ["Nome fantasia", c.tradeName], ["CPF/CNPJ", c.document], ["Contato", c.contactName], ["E-mail", c.email], ["Telefone", c.phone],
      ["Endereço", [c.addressLine, c.addressNumber, c.complement, c.district, c.city && `${c.city}/${c.state ?? ""}`].filter(Boolean).join(", ")]]),
    project: kv([["Empreendimento", `${project.name} (${project.code})`], ["Endereço", [project.addressLine, project.addressNumber, project.complement, project.district, `${project.city}/${project.state}`, project.zipCode].filter(Boolean).join(", ")]]),
  };
  const systems = await db.projectSystem.findMany({ where: { projectId: report.projectId, organizationId: org, status: "ACTIVE" }, include: { system: { select: { name: true } } } }).catch(() => []);
  const building = {
    description: rev.buildingDescription ?? project.description,
    characteristics: ch ? kv([
      ["Área do terreno (m²)", ch.landAreaM2?.toString().replace(".", ",")], ["Área construída (m²)", ch.builtAreaM2?.toString().replace(".", ",")], ["Ano de construção", ch.constructionYear],
      ["Idade estimada (anos)", ch.estimatedAgeYears], ["Ocupação", ch.occupancyType], ["Tipologia construtiva", ch.constructionTypology], ["Sistema construtivo predominante", ch.predominantSystem],
      ["Estrutura", ch.structureInfo], ["Ampliações", ch.expansionsInfo], ["Reformas", ch.renovationsInfo], ["Observações técnicas", ch.technicalNotes],
    ]) : [],
    buildings: project.buildings.map((b) => `${b.code} — ${b.name}${b.description ? `: ${b.description}` : ""}`),
    systems: systems.map((s) => (s as unknown as { system: { name: string } }).system.name).sort(),
  };

  // ── Metodologia (RF-091)
  const instruments = await db.fieldMeasurement.findMany({ where: { organizationId: org, status: "ACTIVE", record: { campaignId: campaign.id }, instrumentId: { not: null } }, select: { instrument: { select: { name: true, serialNumber: true, calibrationDueOn: true } } }, distinct: ["instrumentId"] }).catch(() => []);
  const methodology = {
    text: rev.methodology, procedures: rev.procedures,
    campaign: kv([["Campanha", `${campaign.code} — ${campaign.title}`], ["Período previsto", `${br(day(campaign.plannedStart))} a ${br(day(campaign.plannedEnd))}`],
      ["Início da vistoria", brTs(campaign.startedAt)], ["Término da vistoria", brTs(campaign.finishedAt)], ["Escopo", campaign.scopeDescription]]),
    team: campaign.members.map((m) => `${m.user.name}${m.user.professionalRegistry ? ` (${m.user.professionalRegistry})` : ""} — ${m.role === "LEAD" ? "coordenação" : m.role === "INSPECTOR" ? "inspeção" : "apoio"}`),
    instruments: instruments.map((i) => {
      const x = (i as unknown as { instrument: { name: string; serialNumber: string | null; calibrationDueOn: Date | null } | null }).instrument;
      return x ? `${x.name}${x.serialNumber ? ` nº ${x.serialNumber}` : ""}${x.calibrationDueOn ? `, calibração válida até ${br(day(x.calibrationDueOn))}` : ""}` : "";
    }).filter(Boolean),
  };

  // ── Documentação (RF-092)
  const [reqs, docs] = await Promise.all([
    db.documentRequirement.findMany({ where: { projectId: report.projectId, organizationId: org, status: "ACTIVE" }, include: { documentType: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    db.document.findMany({ where: { projectId: report.projectId, organizationId: org, status: "ACTIVE" }, include: { documentType: true, analyses: { where: { status: "ACTIVE" }, orderBy: { analyzedOn: "desc" }, take: 1 } }, orderBy: { createdAt: "asc" } }),
  ]);
  const count = (s: string) => reqs.filter((r) => r.requestStatus === s).length;
  const documentation = {
    summary: kv([["Itens do checklist", reqs.length], ["Solicitados (aguardando)", count("REQUESTED")], ["Recebidos", count("RECEIVED")], ["Indisponíveis", count("UNAVAILABLE")], ["Não solicitados", count("PENDING")],
      ["Documentos analisados", docs.filter((d) => d.analyses.length).length]]),
    requirements: reqs.map((r) => ({
      title: r.title, type: r.documentType.name, status: requestStatusLabels[r.requestStatus as keyof typeof requestStatusLabels] ?? r.requestStatus,
      detail: r.requestStatus === "RECEIVED" ? (r.receivedAt ? `recebido em ${br(day(r.receivedAt))}` : null) : r.requestStatus === "UNAVAILABLE" ? r.unavailableReason : r.requestStatus === "REQUESTED" && r.requestedAt ? `solicitado em ${br(day(r.requestedAt))}${r.requestedFrom ? ` a ${r.requestedFrom}` : ""}` : null,
    })),
    analyzed: docs.filter((d) => d.analyses.length).map((d) => ({
      title: `${d.title}${d.documentNumber ? ` nº ${d.documentNumber}` : ""}`, type: d.documentType.name,
      result: analysisResultLabels[d.analyses[0].result as keyof typeof analysisResultLabels] ?? d.analyses[0].result, summary: [d.analyses[0].summary, d.analyses[0].reservations && `Ressalvas: ${d.analyses[0].reservations}`].filter(Boolean).join(" ") || null,
    })),
  };

  // ── Anamnese (RF-093)
  const an = rev.anamnesisIds.length ? await db.anamnesisEntry.findMany({ where: { id: { in: rev.anamnesisIds }, organizationId: org, projectId: report.projectId }, orderBy: [{ occurredOn: "asc" }, { recordedOn: "asc" }] }) : [];
  const anamnesis = an.map((a) => ({
    category: anamnesisCategoryLabels[a.category as keyof typeof anamnesisCategoryLabels] ?? a.category, title: a.title, description: a.description,
    when: a.occurredOn ? br(day(a.occurredOn)) : a.periodText, informant: [a.informantName, a.informantRole].filter(Boolean).join(", ") || null,
    source: anamnesisSourceLabels[a.source as keyof typeof anamnesisSourceLabels] ?? a.source,
  }));

  // ── Escopo (RF-094)
  const records = await db.inspectionRecord.findMany({ where: { campaignId: campaign.id, organizationId: org }, include: { component: { select: { publicCode: true, name: true, typeId: true, locationId: true } } } });
  const inScope = records.filter((r) => r.inScope);
  const bySys = new Map<string, { name: string; total: number; inspected: number; notInspected: number }>();
  const notInspected: ReportContent["scope"]["notInspected"] = []; const partial: ReportContent["scope"]["partial"] = [];
  for (const r of inScope) {
    const p = geo.pathOf(r.component.locationId, r.component.typeId);
    const sys = p.system?.name ?? "Sem sistema";
    const e = bySys.get(sys) ?? { name: sys, total: 0, inspected: 0, notInspected: 0 }; bySys.set(sys, e);
    e.total++;
    const where = [p.area?.name, p.floor?.name, p.room?.name].filter(Boolean).join(" › ") || "Sem local";
    const item = `${r.component.publicCode} ${r.component.name}`;
    if (r.coverage === "COMPLETE" || r.coverage === "PARTIAL") e.inspected++;
    else { e.notInspected++; notInspected.push({ item, where, reason: `${coverageLabels[r.coverage]}${r.coverageJustification ? `: ${r.coverageJustification}` : ""}` }); }
    if (r.coverage === "PARTIAL") partial.push({ item, where, detail: [r.evaluatedParts && `Avaliado: ${r.evaluatedParts}`, r.coverageLimitations && `Limitações: ${r.coverageLimitations}`].filter(Boolean).join(". ") });
  }
  const scopeSysNames = new Set(campaign.scopeSystems.map((s) => s.system.name));
  for (const name of building.systems) if (!scopeSysNames.has(name) && !bySys.has(name)) notInspected.push({ item: name, where: "Sistema do empreendimento", reason: "Fora do escopo desta campanha" });
  const covCount = (k: keyof typeof coverageLabels) => inScope.filter((r) => r.coverage === k).length;
  const accessLimits = await db.accessLimitation.findMany({ where: { campaignId: campaign.id, status: "ACTIVE" } });
  const scope = {
    coverage: kv([["Itens no escopo", inScope.length], ["Inspecionados por completo", covCount("COMPLETE")], ["Inspecionados em parte", covCount("PARTIAL")], ["Sem acesso", covCount("INACCESSIBLE")],
      ["Não se aplica", covCount("NOT_APPLICABLE")], ["Não vistoriados (pendentes)", covCount("PENDING")]]),
    systems: [...bySys.values()].sort((a, b) => a.name.localeCompare(b.name)), notInspected, partial,
  };

  // ── Ocorrências (RF-095/096/097)
  const photoSet = new Set(rev.photoIds);
  const occurrences: ReportOccurrence[] = [];
  for (const id of rev.occurrenceIds) {
    const o = await getOccurrence(ctx, id).catch(() => null);
    if (!o || o.status !== "ACTIVE") continue;
    const f = o.fields;
    const validated = o.priorities.find((x) => x.assessmentStatus === "VALIDATED");
    const diag = o.diagnoses.find((d) => d.diagnosisStatus === "APPROVED");
    const photos = await db.fieldPhoto.findMany({ where: { id: { in: o.evidence.photos.filter((p) => p.linked && photoSet.has(p.id)).map((p) => p.id) }, organizationId: org, status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
    occurrences.push({
      id: o.id, publicCode: o.publicCode, title: f.title, system: o.path.system, where: [o.path.area, o.path.floor, o.path.room].filter(Boolean).join(" › ") || "Sem local",
      component: `${o.component.publicCode} ${o.component.name}`, campaign: o.campaign.code, description: f.description,
      details: kv([["Manifestação", o.manifestation ? o.manifestation.name : f.manifestationText], ["Tipo de irregularidade", o.irregularityType?.name], ["Local exato", f.locationDetail],
        ["Extensão", f.extentValue !== null ? `${String(f.extentValue).replace(".", ",")} ${f.extentUnit ?? ""}`.trim() : f.extentDescription],
        ["Intensidade", f.intensity && intensityLabels[f.intensity as keyof typeof intensityLabels]], ["Distribuição", f.distribution && distributionLabels[f.distribution as keyof typeof distributionLabels]],
        ["Evolução", f.evolution && evolutionLabels[f.evolution as keyof typeof evolutionLabels]], ["Referência normativa", f.normReference]]),
      cause: f.causeStatus ? `${causeStatusLabels[f.causeStatus as keyof typeof causeStatusLabels]}${f.causeDescription ? `: ${f.causeDescription}` : ""}${f.causeBasis ? ` (fundamentação: ${f.causeBasis})` : ""}` : null,
      mechanism: f.mechanismStatus ? `${mechanismStatusLabels[f.mechanismStatus as keyof typeof mechanismStatusLabels]}${f.mechanismDescription ? `: ${f.mechanismDescription}` : ""}` : null,
      risks: kv([["Segurança", f.riskSafety && riskLevelLabels[f.riskSafety as keyof typeof riskLevelLabels]], ["Habitabilidade", f.riskHabitability && riskLevelLabels[f.riskHabitability as keyof typeof riskLevelLabels]],
        ["Funcionalidade", f.riskFunctionality && riskLevelLabels[f.riskFunctionality as keyof typeof riskLevelLabels]], ["Efeitos observados", f.observedEffects], ["Efeitos potenciais", f.potentialEffects]]),
      priority: validated ? {
        level: PRIO_TEXT[validated.priority as keyof typeof PRIO_TEXT], deadline: br(validated.treatmentDeadline), justification: validated.justification ?? "",
        criterion: validated.criterion ? validated.criterion.title : null, validatedBy: validated.validatedBy, immediateRisk: validated.immediateRisk, immediateMeasures: validated.immediateMeasures,
      } : null,
      diagnosis: diag ? {
        revision: diag.revision, outcome: diagnosisOutcomeLabels[diag.outcome as keyof typeof diagnosisOutcomeLabels] ?? diag.outcome, conclusion: diag.conclusion ?? diag.inconclusiveReason, basis: diag.basis,
        prognosis: [diag.prognosisEvolution, diag.prognosisConsequences].filter(Boolean).join(" ") || null, limitations: diag.limitations, approvedBy: diag.approvedBy, registry: diag.approverRegistry, approvedAt: diag.approvedAt ? brTs(new Date(diag.approvedAt)) : null,
      } : null,
      recommendations: o.recommendations.filter((r) => r.status === "ACTIVE").map((r) => ({ publicCode: r.publicCode, kind: KIND_TEXT[r.kind as keyof typeof KIND_TEXT], title: r.title, description: r.description, suggestedDeadline: br(r.suggestedDeadline) })),
      photos: photos.map((p) => ({ id: p.id, caption: p.caption, storageKey: p.storageKey, mimeType: p.mimeType, occurrenceCode: o.publicCode })),
    });
  }
  const PR = ["Prioridade 1", "Prioridade 2", "Prioridade 3"];
  occurrences.sort((a, b) => (a.priority ? PR.indexOf(a.priority.level) : 9) - (b.priority ? PR.indexOf(b.priority.level) : 9) || a.publicCode.localeCompare(b.publicCode));
  const classification = {
    byPriority: kv([...PR.map((p) => [p, occurrences.filter((o) => o.priority?.level === p).length] as [string, number]), ["Sem prioridade validada", occurrences.filter((o) => !o.priority).length]]),
    withoutValidatedPriority: occurrences.filter((o) => !o.priority).map((o) => `${o.publicCode} ${o.title}`),
    immediateRisks: occurrences.filter((o) => o.priority?.immediateRisk).map((o) => `${o.publicCode} ${o.title}${o.priority?.immediateMeasures ? ` — medidas: ${o.priority.immediateMeasures}` : ""}`),
  };
  const recommendations = occurrences.flatMap((o) => o.recommendations.map((r) => ({ priority: o.priority?.level ?? "Sem prioridade validada", occurrence: o.publicCode, publicCode: r.publicCode, kind: r.kind, title: r.title, suggestedDeadline: r.suggestedDeadline })));

  // ── Avaliações de manutenção e uso (RF-172)
  const evs = rev.evaluationIds.length ? await db.technicalEvaluation.findMany({ where: { id: { in: rev.evaluationIds }, organizationId: org, projectId: report.projectId }, include: { recommendations: { orderBy: { sortOrder: "asc" } } }, orderBy: [{ kind: "asc" }, { evaluatedOn: "asc" }] }) : [];
  const evaluations = evs.map((e) => ({
    kind: evaluationKindLabels[e.kind], title: e.title, evaluatedOn: br(day(e.evaluatedOn))!, rating: e.rating ? evaluationRatingLabels[e.rating] : "Não classificada",
    basis: e.basis, occupation: e.occupation, unavailableInfo: e.unavailableInfo, limitations: e.limitations, conclusion: e.conclusion, recommendations: e.recommendations.map((r) => r.text), kindCode: e.kind,
  }));

  // ── Limitações (RF-099): o texto do responsável e as ressalvas que o sistema encontra nos registros.
  const automatic = [
    ...(covCount("INACCESSIBLE") ? [`${covCount("INACCESSIBLE")} item(ns) sem acesso durante a vistoria.`] : []),
    ...accessLimits.map((l) => end(`Limitação de acesso em ${geo.areaName({ buildingId: l.buildingId, locationId: l.locationId })}: ${l.justification}`)),
    ...(partial.length ? [`${partial.length} item(ns) inspecionado(s) só em parte.`] : []),
    ...(covCount("PENDING") ? [`${covCount("PENDING")} item(ns) do roteiro não vistoriado(s).`] : []),
    ...(classification.withoutValidatedPriority.length ? [`${classification.withoutValidatedPriority.length} ocorrência(s) sem prioridade validada: ${classification.withoutValidatedPriority.join("; ")}.`] : []),
    ...occurrences.filter((o) => !o.diagnosis).map((o) => `${o.publicCode}: sem diagnóstico aprovado.`),
    ...occurrences.filter((o) => o.diagnosis?.limitations).map((o) => end(`${o.publicCode} (diagnóstico): ${o.diagnosis!.limitations}`)),
    ...reqs.filter((r) => r.requestStatus === "UNAVAILABLE").map((r) => end(`Documento indisponível — ${r.title}${r.unavailableReason ? `: ${r.unavailableReason}` : ""}`)),
    ...reqs.filter((r) => r.requestStatus === "REQUESTED").map((r) => `Documento solicitado e não recebido — ${r.title}.`),
    ...evs.filter((e) => e.limitations).map((e) => end(`${evaluationKindLabels[e.kind]} (${e.title}): ${e.limitations}`)),
    ...evs.filter((e) => e.unavailableInfo).map((e) => end(`${evaluationKindLabels[e.kind]} (${e.title}) — informações indisponíveis: ${e.unavailableInfo}`)),
  ];

  // ═════════════ Partes do modelo completo de laudo (NBR 16747) ═════════════
  const tz = "America/Sao_Paulo";
  const dLocal = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: tz });
  const hLocal = (d: Date) => d.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const todayIso = new Date().toISOString().slice(0, 10);
  const assignments = await db.projectResponsibleAssignment.findMany({
    where: { projectId: report.projectId, organizationId: org, OR: [{ endDate: null }, { endDate: { gte: new Date(todayIso) } }] },
    include: { responsible: true }, orderBy: { startDate: "desc" },
  });
  const byRole = (r: string) => assignments.find((a) => a.role === r && a.responsible.status === "ACTIVE")?.responsible ?? null;
  const syndic = byRole("SYNDIC") ?? byRole("ADMINISTRATOR") ?? byRole("FACILITY_MANAGER");
  const syndicRole = syndic ? assignments.find((a) => a.responsibleId === syndic.id)!.role : null;
  const legal = syndic ? `${syndic.name}${syndic.companyName ? ` (${syndic.companyName})` : ""} — ${responsibleRoleLabels[syndicRole as keyof typeof responsibleRoleLabels]}` : null;
  const leadUser = rev.technicalLeadId ? await db.user.findFirst({ where: { id: rev.technicalLeadId, organizationId: org }, select: { name: true, professionalRegistry: true } }) : null;
  const leadText = leadUser ? `${leadUser.name}${leadUser.professionalRegistry ? ` — ${leadUser.professionalRegistry}` : ""}` : "não definido";
  const projAddress = [project.addressLine, project.addressNumber, project.complement, project.district, `${project.city}/${project.state}`].filter(Boolean).join(", ");
  const visitStart = campaign.startedAt ?? campaign.plannedStart; const visitEnd = campaign.finishedAt ?? campaign.plannedEnd;
  const visitText = visitStart ? `${dLocal(visitStart)}${visitEnd && dLocal(visitEnd) !== dLocal(visitStart) ? ` a ${dLocal(visitEnd)}` : ""}` : "não informada";
  const cover = kv([
    ["Código do documento", `${report.publicCode} — Revisão ${String(rev.revision).padStart(2, "0")}`], ["Contratante / solicitante", c.name], ["Responsável legal", legal],
    ["Endereço", projAddress], ["Data-base da vistoria", visitText], ["Data de emissão", opts.issuedAt ? dLocal(opts.issuedAt) : "Minuta em elaboração"],
    ["Responsável técnico", leadText], [rev.responsibilityKind ?? "ART/RRT", rev.responsibilityNumber ? `nº ${rev.responsibilityNumber}` : "não informado"],
  ]);
  const allRevs = await db.reportRevision.findMany({ where: { reportId: report.id, organizationId: org }, orderBy: { revision: "asc" }, select: { id: true, revision: true, state: true, issuedAt: true, revisionReason: true, technicalLeadId: true } });
  const revLeads = await db.user.findMany({ where: { id: { in: allRevs.map((x) => x.technicalLeadId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const control = {
    rows: kv([
      ["Título", `${report.title} — ${project.name}`], ["Identificação", `${report.publicCode} — Rev. ${String(rev.revision).padStart(2, "0")}`],
      ["Finalidade", "Avaliação global das condições técnicas, de uso, operação e manutenção da edificação (inspeção predial)"],
      ["Abrangência", campaign.scopeDescription ?? (campaign.scopeSystems.length ? `Sistemas do escopo da campanha ${campaign.code}: ${campaign.scopeSystems.map((x) => x.system.name).sort().join(", ")}` : `Escopo da campanha ${campaign.code}`)],
      ["Referência normativa", "ABNT NBR 16747:2020, considerada como referência principal"], ["Elaboração", leadText],
      ["Aprovação", opts.issuedAt ? `Emitido pelo responsável técnico em ${dLocal(opts.issuedAt)}` : "Em elaboração (minuta sem validade técnica)"],
    ]),
    history: allRevs.filter((x) => x.state !== "DRAFT" || x.id === rev.id).map((x) => ({
      revision: String(x.revision).padStart(2, "0"),
      date: x.id === rev.id ? (opts.issuedAt ? dLocal(opts.issuedAt) : "em elaboração") : x.issuedAt ? dLocal(x.issuedAt) : "—",
      description: x.revisionReason ?? (x.revision === 0 || x === allRevs[0] ? "Emissão inicial" : "Revisão"),
      responsible: revLeads.find((u) => u.id === x.technicalLeadId)?.name ?? "—",
    })),
  };
  const requester = kv([
    ["Solicitante / contratante", c.name], ["CPF/CNPJ", c.document], ["Responsável legal", legal],
    ["Contato", [syndic?.phone ?? c.phone, syndic?.email ?? c.email].filter(Boolean).join(" / ")],
    ["Endereço", [c.addressLine, c.addressNumber, c.complement, c.district, c.city && `${c.city}/${c.state ?? ""}`].filter(Boolean).join(", ")],
    ["Representante durante a vistoria", rev.siteRepresentative],
  ]);

  // Setores: blocos/edificações do empreendimento e os ambientes de primeiro nível de cada um.
  const topLocs = await db.location.findMany({ where: { projectId: report.projectId, organizationId: org, status: "ACTIVE", parentLocationId: null }, select: { name: true, buildingId: true }, orderBy: { name: "asc" } }).catch(() => []);
  const sectors: [string, string][] = project.buildings.map((bd) => [bd.name, [bd.description, topLocs.filter((l) => l.buildingId === bd.id).map((l) => l.name).join("; ")].filter(Boolean).join(" — ") || "—"]);

  // Referências: normas da biblioteca ligadas aos sistemas e tipos do empreendimento e às ocorrências do laudo.
  const catalog = await db.catalogItem.findMany({ where: { organizationId: org }, select: { id: true, parentId: true } });
  const parent = new Map(catalog.map((x) => [x.id, x.parentId]));
  const comps = await db.component.findMany({ where: { projectId: report.projectId, organizationId: org, status: "ACTIVE" }, select: { typeId: true } });
  const ids = new Set<string>([...systems.map((x) => (x as unknown as { systemId: string }).systemId)]);
  for (const t of new Set(comps.map((x) => x.typeId))) { let cur: string | null | undefined = t; while (cur && !ids.has(cur)) { ids.add(cur); cur = parent.get(cur); } }
  const links = await db.catalogItemNormSection.findMany({ where: { organizationId: org, catalogItemId: { in: [...ids] } }, select: { section: { select: { edition: { select: { edition: true, isCurrent: true, norm: { select: { code: true, title: true, description: true, status: true } } } } } } } });
  const occNorms = rev.occurrenceIds.length ? await db.occurrenceNormSection.findMany({ where: { organizationId: org, occurrenceId: { in: rev.occurrenceIds } }, select: { section: { select: { edition: { select: { edition: true, isCurrent: true, norm: { select: { code: true, title: true, description: true, status: true } } } } } } } }).catch(() => []) : [];
  const normMap = new Map<string, [string, string]>();
  const base16747 = await db.norm.findFirst({ where: { organizationId: org, code: "ABNT NBR 16747", status: "ACTIVE" }, include: { editions: { where: { isCurrent: true } } } });
  if (base16747) normMap.set(base16747.code, [`${base16747.code}${base16747.editions[0] ? `:${base16747.editions[0].edition}` : ""}`, base16747.description ?? base16747.title]);
  for (const l of [...links, ...occNorms]) {
    const e = l.section.edition; if (e.norm.status !== "ACTIVE" || normMap.has(e.norm.code)) continue;
    normMap.set(e.norm.code, [/^\d/.test(e.edition) ? `${e.norm.code}:${e.edition}` : e.norm.code, e.norm.description ?? e.norm.title]);
  }
  const references = normMap.size > 1 || (normMap.size === 1 && links.length) ? { norms: [...normMap.values()], fromLibrary: true } : { norms: DEFAULT_REFERENCES, fromLibrary: false };

  // Datas e condições da vistoria: registros de campo e leituras ambientais agrupados por dia.
  const readings = await db.environmentReading.findMany({ where: { campaignId: campaign.id, organizationId: org, status: "ACTIVE" }, orderBy: { observedAt: "asc" } });
  const dayMap = new Map<string, { times: Date[]; sectors: Set<string>; weather: Set<string> }>();
  const slot = (d: Date) => { const k = d.toLocaleDateString("sv-SE", { timeZone: tz }); const e = dayMap.get(k) ?? { times: [], sectors: new Set(), weather: new Set() }; dayMap.set(k, e); return e; };
  for (const r of inScope.filter((x) => x.coverage !== "PENDING")) {
    const at = r.deviceUpdatedAt ?? r.updatedAt; const e = slot(at); e.times.push(at);
    const pth = geo.pathOf(r.component.locationId, r.component.typeId); const sec = pth.area?.name; if (sec) e.sectors.add(sec);
  }
  for (const r of readings) {
    const e = slot(r.observedAt); e.times.push(r.observedAt);
    e.weather.add(`${weatherLabels[r.weather as keyof typeof weatherLabels]}${r.temperatureC !== null ? `, ${String(r.temperatureC).replace(".", ",")} °C` : ""}${r.recentRain ? ", chuva recente" : ""}`);
  }
  const days = [...dayMap.entries()].sort(([a], [b2]) => a.localeCompare(b2)).map(([k, e]) => {
    const t = e.times.sort((a, b2) => a.getTime() - b2.getTime());
    return { date: br(k)!, period: t.length > 1 ? `${hLocal(t[0])}–${hLocal(t[t.length - 1])}` : hLocal(t[0]), sectors: [...e.sectors].sort().join("; ") || "—", weather: [...e.weather].join("; ") || "Não registrada" };
  });

  // Matriz documental (solicitado × disponibilizado).
  const docsByReq = new Map<string, typeof docs>();
  for (const d of docs) { const rid = (d as unknown as { requirementId: string | null }).requirementId; if (rid) docsByReq.set(rid, [...(docsByReq.get(rid) ?? []), d]); }
  const matrix = reqs.map((r) => {
    const ds = docsByReq.get(r.id) ?? []; const an0 = ds.find((d) => d.analyses.length)?.analyses[0];
    const provided = r.requestStatus === "RECEIVED" ? (an0 && an0.result !== "CONFORMING" ? "Parcial" : "Sim") : r.requestStatus === "UNAVAILABLE" ? "Não" : !r.mandatory && r.requestStatus === "PENDING" ? "Não aplicável / a confirmar" : "Não";
    const note = [an0 ? `${analysisResultLabels[an0.result as keyof typeof analysisResultLabels]}${an0.summary ? `: ${an0.summary}` : ""}` : null,
      r.requestStatus === "UNAVAILABLE" ? r.unavailableReason : null, r.requestStatus === "REQUESTED" ? `Aguardando${r.requestedAt ? ` desde ${br(day(r.requestedAt))}` : ""}` : null, r.notes].filter(Boolean).join(" ");
    return { title: r.title, requested: r.requestStatus === "PENDING" ? (r.mandatory ? "Não" : "A confirmar") : "Sim", provided, note: note || "—" };
  });
  const pendingPriority = reqs.filter((r) => r.mandatory && r.requestStatus !== "RECEIVED").map((r) => `${r.title}${r.description ? ` — ${r.description}` : ""}`);

  // Abrangência: elementos considerados por sistema e limitações.
  const typeNames = new Map((await db.catalogItem.findMany({ where: { organizationId: org, id: { in: [...new Set(inScope.map((r) => r.component.typeId))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
  const elems = new Map<string, Set<string>>();
  for (const r of inScope.filter((x) => x.coverage === "COMPLETE" || x.coverage === "PARTIAL")) {
    const pth = geo.pathOf(r.component.locationId, r.component.typeId); const sys = pth.system?.name ?? "Sem sistema";
    elems.set(sys, (elems.get(sys) ?? new Set()).add(typeNames.get(r.component.typeId) ?? r.component.name));
  }
  const contemplated: [string, string][] = [...elems.entries()].sort(([a], [b2]) => a.localeCompare(b2)).map(([k, v]) => [k, [...v].sort().join("; ")]);
  const limited: [string, string][] = [
    ...notInspected.map((x) => [`${x.item}${x.where && x.where !== "Sistema do empreendimento" ? ` (${x.where})` : ""}`, x.reason] as [string, string]),
    ...partial.map((x) => [`${x.item} (${x.where})`, `Avaliação parcial. ${x.detail}`.trim()] as [string, string]),
    ...accessLimits.map((l) => [geo.areaName({ buildingId: l.buildingId, locationId: l.locationId }), `Sem acesso: ${l.justification}`] as [string, string]),
  ];

  // Constatações: classificação técnica e referência às fotos do Anexo A.
  const occFull = rev.occurrenceIds.length ? await db.fieldOccurrence.findMany({ where: { id: { in: rev.occurrenceIds }, organizationId: org }, select: { id: true, record: { select: { createdById: true, updatedAt: true } }, classifications: { select: { classification: { select: { name: true } } } } } }) : [];
  const inspectorIds = [...new Set(occFull.map((x) => x.record.createdById))];
  const inspectors = new Map((await db.user.findMany({ where: { id: { in: inspectorIds } }, select: { id: true, name: true, professionalRegistry: true } })).map((u) => [u.id, u]));
  const annexPhotos: ReportAnnexPhoto[] = [];
  const photoRows = await db.fieldPhoto.findMany({ where: { id: { in: occurrences.flatMap((o) => o.photos.map((p) => p.id)) } }, select: { id: true, deviceCreatedAt: true, createdAt: true } });
  const photoAt = new Map(photoRows.map((p) => [p.id, p.deviceCreatedAt ?? p.createdAt]));
  const fullOcc = occurrences.map((o) => {
    const fo = occFull.find((x) => x.id === o.id);
    const cls = fo?.classifications.map((x) => x.classification.name) ?? [];
    const irr = o.details.find(([k]) => k === "Tipo de irregularidade")?.[1];
    const classification = cls.length ? cls.join("; ") : irr ?? "Origem não determinada nesta inspeção";
    const refs = o.photos.map((p) => {
      const code = `A-${String(annexPhotos.length + 1).padStart(2, "0")}`;
      const at = photoAt.get(p.id);
      annexPhotos.push({ code, title: o.title, where: o.where, takenAt: at ? brTs(at) : null, description: p.caption ?? o.description ?? o.title, occurrence: o.publicCode, storageKey: p.storageKey, mimeType: p.mimeType });
      return code;
    });
    return { ...o, classification, photoRefs: refs };
  });
  const classificationTable = fullOcc.map((o) => ({ code: o.publicCode, title: o.title, classification: o.classification, priority: o.priority ? o.priority.level.replace("Prioridade ", "") : "Sem prioridade validada" }));

  // Plano consolidado: ações do plano de ação ligadas às recomendações.
  const actions = rev.occurrenceIds.length ? await db.actionItem.findMany({
    where: { organizationId: org, status: "ACTIVE", occurrenceId: { in: occurrences.map((o) => o.id) } },
    select: { publicCode: true, title: true, dueDate: true, executionStatus: true, occurrenceId: true, responsible: { select: { name: true, companyName: true } }, recommendation: { select: { publicCode: true } }, _count: { select: { evidences: true } } },
    orderBy: { seq: "asc" },
  }) : [];
  type Act = (typeof actions)[number];
  const actionOf = new Map<string, Act>();
  for (const a of actions) if (a.recommendation && !actionOf.has(a.recommendation.publicCode)) actionOf.set(a.recommendation.publicCode, a);
  // Ação sem recomendação ligada: vale para a recomendação da ocorrência quando ela tem só uma.
  for (const o of occurrences) if (o.recommendations.length === 1 && !actionOf.has(o.recommendations[0].publicCode)) {
    const a = actions.find((x) => x.occurrenceId === o.id && !x.recommendation); if (a) actionOf.set(o.recommendations[0].publicCode, a);
  }
  const respText = (a: Act) => `${a.responsible.name}${a.responsible.companyName ? ` (${a.responsible.companyName})` : ""}`;
  const actState = (a: Act) => ({ code: a.publicCode, status: ACTION_STATUS[a.executionStatus as keyof typeof ACTION_STATUS], dueDate: br(day(a.dueDate)), evidences: a._count.evidences });
  const recsFull = recommendations.map((r) => { const a = actionOf.get(r.publicCode); return { ...r, responsible: a ? respText(a) : null, action: a ? actState(a) : null }; });

  // Anexos B a E.
  const fieldSheets = fullOcc.map((o) => {
    const fo = occFull.find((x) => x.id === o.id); const insp = fo ? inspectors.get(fo.record.createdById) : undefined;
    const ev = [o.photos.length ? `${o.photos.length} foto(s): ${o.photoRefs.join(", ")}` : null].filter(Boolean).join("; ");
    return {
      code: o.publicCode,
      rows: kv([
        ["Empreendimento", project.name], ["Bloco / setor", o.where.split(" › ")[0]], ["Pavimento / ambiente", o.where.split(" › ").slice(1).join(" › ") || "—"],
        ["Sistema", o.system ?? "—"], ["Elemento / componente", o.component], ["Condição observada", o.description ?? o.title], ["Evidência", ev || "Registro de campo"],
        ["Classificação preliminar", o.classification], ["Prioridade", o.priority ? `${o.priority.level}${o.priority.justification ? ` — ${o.priority.justification}` : ""}` : "Sem prioridade validada"],
        ["Recomendação", o.recommendations.map((r) => r.title).join("; ") || "—"],
        ["Inspetor / data", insp ? `${insp.name}${insp.professionalRegistry ? ` (${insp.professionalRegistry})` : ""} — ${fo ? dLocal(fo.record.updatedAt) : ""}` : "—"],
      ]),
    };
  });
  const docChecklist = reqs.map((r) => ({
    title: r.title, received: r.requestStatus === "RECEIVED", pending: r.requestStatus === "REQUESTED" || (r.mandatory && r.requestStatus === "PENDING") || r.requestStatus === "UNAVAILABLE",
    notApplicable: !r.mandatory && r.requestStatus === "PENDING", note: r.requestStatus === "UNAVAILABLE" ? `Indisponível${r.unavailableReason ? `: ${r.unavailableReason}` : ""}` : r.notes ?? "",
  }));
  const allAn = await db.anamnesisEntry.findMany({ where: { projectId: report.projectId, organizationId: org, status: "ACTIVE", ...(rev.anamnesisIds.length ? { id: { in: rev.anamnesisIds } } : {}) }, orderBy: [{ occurredOn: "asc" }, { recordedOn: "asc" }] });
  const anText = (cat: string[], words: RegExp | null = null) => allAn.filter((a) => cat.includes(a.category) && (!words || words.test(`${a.title} ${a.description}`))).map((a) => `${a.title}${a.occurredOn ? ` (${br(day(a.occurredOn))})` : a.periodText ? ` (${a.periodText})` : ""}: ${a.description}`).join(" ") || "Não informado.";
  const anamnesisForm = ANAMNESIS_THEMES.map((theme): [string, string] => {
    switch (theme) {
      case "Ano de construção e início de ocupação": return [theme, [ch?.constructionYear ? `Construção: ${ch.constructionYear}` : null, ch?.estimatedAgeYears ? `idade estimada: ${ch.estimatedAgeYears} anos` : null, ch?.occupancyType ? `ocupação: ${ch.occupancyType}` : null].filter(Boolean).join("; ") || "Não informado (cadastro do empreendimento)."];
      case "Histórico de reformas e intervenções": return [theme, anText(["RENOVATION"])];
      case "Histórico de manutenção": return [theme, anText(["MAINTENANCE"])];
      case "Alterações de uso": return [theme, anText(["USE"])];
      case "Ocorrências recorrentes": return [theme, anText(["RESPONSIBLE_ACCOUNT", "OTHER"], /recorr|infiltra|vazament|trinca|fissur|entup|falha/i)];
      case "Acidentes ou incidentes": return [theme, anText(["RESPONSIBLE_ACCOUNT", "OTHER", "USE"], /acident|incident|queda|incêndio|choque/i)];
      case "Reclamações dos usuários": return [theme, anText(["RESPONSIBLE_ACCOUNT", "OTHER", "USE"], /reclama|queixa|usuári|morador/i)];
      case "Restrições de acesso": return [theme, accessLimits.map((l) => end(`${geo.areaName({ buildingId: l.buildingId, locationId: l.locationId })}: ${l.justification}`)).join(" ") || "Nenhuma restrição registrada na vistoria."];
    }
    return [theme, "Não informado."];
  });
  const used = new Set<string>();
  const matrixRow = (o: (typeof fullOcc)[number], action: string, a: Act | undefined, fallbackDue: string | null) => {
    if (a) used.add(a.publicCode);
    return { code: o.publicCode, priority: o.priority ? o.priority.level.replace("Prioridade ", "") : "—", action, responsible: a ? a.responsible.name : "A definir",
      dueDate: a ? br(day(a.dueDate))! : fallbackDue ?? "—", status: a ? ACTION_STATUS[a.executionStatus as keyof typeof ACTION_STATUS] : "Sem ação no plano",
      evidence: a ? (a._count.evidences ? `${a._count.evidences} evidência(s) — ${a.publicCode}` : `${a.publicCode} — sem evidência`) : "—" };
  };
  const controlMatrix = fullOcc.flatMap((o) => [
    ...o.recommendations.map((r) => matrixRow(o, `${r.publicCode} ${r.title}`, actionOf.get(r.publicCode), r.suggestedDeadline)),
    ...actions.filter((a) => a.occurrenceId === o.id && !used.has(a.publicCode)).map((a) => matrixRow(o, `${a.publicCode} ${a.title}`, a, null)),
  ]);

  const lead = rev.technicalLeadId ? await db.user.findFirst({ where: { id: rev.technicalLeadId, organizationId: org }, select: { name: true, professionalRegistry: true, email: true } }) : null;
  return {
    meta: {
      reportCode: report.publicCode, title: report.title, revision: rev.revision, revisionReason: rev.revisionReason, template: { code: template.code, name: template.name, version: template.version },
      generatedAt: new Date().toISOString(), issuedAt: opts.issuedAt ? opts.issuedAt.toISOString() : null, draft: !opts.issuedAt,
    },
    sections: templateSections(template), cover, control,
    identification: { ...identification, requester }, objective: { text: rev.objective },
    building: { ...building, sectors }, references, methodology: { ...methodology, days },
    documentation: { ...documentation, matrix, analysisText: rev.documentAnalysis, pendingPriority }, anamnesis,
    scope: { ...scope, contemplated, limited }, occurrences: fullOcc, classification: { ...classification, table: classificationTable }, recommendations: recsFull, evaluations,
    conclusion: rev.conclusion, overallOpinion: rev.overallOpinion, limitations: { text: rev.limitations, automatic },
    responsibility: { name: lead?.name ?? null, registry: lead?.professionalRegistry ?? null, kind: rev.responsibilityKind, number: rev.responsibilityNumber, email: lead?.email ?? null },
    closing: { place: `${project.city}/${project.state}`, client: c.name },
    annexes: { photos: annexPhotos, fieldSheets, docChecklist, anamnesisForm, controlMatrix },
  };
}

