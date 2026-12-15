import type { Report, ReportRevision, ReportTemplate } from "@prisma/client";
import { db } from "../db";
import type { Ctx } from "../context";
import { day } from "../serializers";
import { loadGeometry } from "../services/field-geometry";
import { getOccurrence } from "../services/occurrences";
import { REPORT_SECTIONS, type ReportContent, type ReportOccurrence, type TemplateSection } from "@/lib/report";
import { coverageLabels, intensityLabels, distributionLabels } from "@/lib/field";
import { analysisResultLabels, anamnesisCategoryLabels, evaluationKindLabels, evaluationRatingLabels, requestStatusLabels } from "@/lib/labels";
import { causeStatusLabels, diagnosisOutcomeLabels, evolutionLabels, mechanismStatusLabels, riskLevelLabels } from "@/lib/occurrence";

const br = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const brTs = (d: Date | null | undefined) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : null);
const kv = (pairs: [string, unknown][]): [string, string][] =>
  pairs.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "").map(([k, v]) => [k, String(v)]);
const end = (t: string) => (/[.!?…]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
const PRIO_TEXT = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3" } as const;
const KIND_TEXT = { CORRECTIVE: "Corretiva", PREVENTIVE: "Preventiva", INVESTIGATIVE: "Investigativa" } as const;

/** Seções do modelo na ordem fixa do laudo (títulos e textos introdutórios vêm do modelo). */
export function templateSections(t: Pick<ReportTemplate, "sections">): TemplateSection[] {
  const raw = (Array.isArray(t.sections) ? t.sections : []) as Partial<TemplateSection>[];
  return REPORT_SECTIONS.map((s) => {
    const x = raw.find((r) => r.key === s.key);
    return { key: s.key, title: x?.title?.trim() || s.title, intro: x?.intro?.trim() || null };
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
    basis: e.basis, occupation: e.occupation, unavailableInfo: e.unavailableInfo, limitations: e.limitations, conclusion: e.conclusion, recommendations: e.recommendations.map((r) => r.text),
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

  const lead = rev.technicalLeadId ? await db.user.findFirst({ where: { id: rev.technicalLeadId, organizationId: org }, select: { name: true, professionalRegistry: true, email: true } }) : null;
  return {
    meta: {
      reportCode: report.publicCode, title: report.title, revision: rev.revision, revisionReason: rev.revisionReason, template: { code: template.code, name: template.name, version: template.version },
      generatedAt: new Date().toISOString(), issuedAt: opts.issuedAt ? opts.issuedAt.toISOString() : null, draft: !opts.issuedAt,
    },
    sections: templateSections(template), identification, building, methodology, documentation, anamnesis, scope, occurrences, classification, recommendations, evaluations,
    conclusion: rev.conclusion, limitations: { text: rev.limitations, automatic },
    responsibility: { name: lead?.name ?? null, registry: lead?.professionalRegistry ?? null, kind: rev.responsibilityKind, number: rev.responsibilityNumber, email: lead?.email ?? null },
  };
}

