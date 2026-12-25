import { REPORT_SECTIONS, type ReportContent } from "@/lib/report";
import * as T from "@/lib/report-texts";

/** Representação intermediária dos documentos: o PDF e o DOCX são desenhados a partir da mesma lista de blocos. */
export type Block =
  | { t: "cover"; title: string; lines: string[]; kicker?: string; subtitle?: string; rows?: [string, string][]; note?: { title: string; text: string } }
  | { t: "h1"; text: string }
  | { t: "h2"; text: string }
  | { t: "p"; text: string; italic?: boolean; bold?: boolean; align?: "center" }
  | { t: "kv"; rows: [string, string][]; head?: [string, string] }
  | { t: "list"; items: string[]; numbered?: boolean }
  | { t: "table"; head: string[]; rows: string[][]; widths: number[]; small?: boolean }
  | { t: "note"; title: string; text: string; tone?: "info" | "warn" }
  | { t: "sign"; lines: string[]; place?: string }
  | { t: "pagebreak" }
  | { t: "photos"; items: { storageKey: string; mimeType: string; caption: string }[]; single?: boolean };

const fmtTs = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "");
const fmtLongDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric", month: "long", year: "numeric" }) : "");
const X = (b: boolean) => (b ? "X" : "");

/**
 * Laudo de inspeção predial no modelo completo (NBR 16747): capa, controle do documento, sumário, 14 seções e anexos A a E.
 * Revisões emitidas antes deste modelo (sem os campos novos) continuam saindo com o conteúdo que tinham.
 */
export function toBlocks(c: ReportContent): Block[] {
  const b: Block[] = [];
  const titleOf = (key: string) => c.sections.find((s) => s.key === key) ?? { key, title: REPORT_SECTIONS.find((s) => s.key === key)?.title ?? key, intro: null };
  let n = 0;
  const numbered: { n: number; title: string }[] = [];
  const section = (key: string, body: (num: number) => void) => {
    const s = titleOf(key); n++;
    numbered.push({ n, title: s.title });
    b.push({ t: "h1", text: `${n}. ${s.title.toUpperCase()}` });
    if (s.intro) b.push({ t: "p", text: s.intro });
    body(n);
  };
  const none = (text: string) => b.push({ t: "p", text, italic: true });
  const full = !!c.annexes; // conteúdo no modelo completo
  const projectName = c.identification.project[0]?.[1]?.replace(/\s*\([^)]*\)$/, "") ?? "";

  // ── Capa
  b.push({
    t: "cover", title: projectName.toUpperCase() || c.meta.title, kicker: T.COVER_KICKER, subtitle: T.COVER_SUBTITLE,
    rows: c.cover,
    lines: c.cover ? [
      ...(c.meta.draft ? ["MINUTA EM ELABORAÇÃO — SEM VALIDADE TÉCNICA"] : []),
      ...(c.meta.revisionReason ? [`Motivo da revisão: ${c.meta.revisionReason}`] : []),
      T.MAIN_REFERENCE_LINE,
    ] : [
      `${c.meta.reportCode} — Revisão ${c.meta.revision}`,
      c.identification.project[0]?.[1] ?? "",
      c.meta.draft ? "MINUTA EM ELABORAÇÃO — SEM VALIDADE TÉCNICA" : `Emitido em ${fmtTs(c.meta.issuedAt)}`,
      `Modelo: ${c.meta.template.name} (v${c.meta.template.version})`,
      ...(c.meta.revisionReason ? [`Motivo da revisão: ${c.meta.revisionReason}`] : []),
    ],
  });

  // ── Controle do documento e sumário (preenchido no fim, quando os títulos são conhecidos)
  let tocIndex = -1;
  if (c.control) {
    b.push({ t: "h1", text: "CONTROLE DO DOCUMENTO" }, { t: "kv", head: ["Campo", "Descrição"], rows: c.control.rows });
    b.push({ t: "h2", text: "Histórico de revisões" }, { t: "table", head: ["Revisão", "Data", "Descrição", "Responsável"], widths: [12, 18, 45, 25], rows: c.control.history.map((h) => [h.revision, h.date, h.description, h.responsible]) });
    b.push({ t: "h1", text: "SUMÁRIO" });
    tocIndex = b.length;
    b.push({ t: "pagebreak" });
  }

  // 1. Identificação
  section("identificacao", () => {
    if (c.identification.requester) b.push({ t: "kv", head: ["Informação", "Identificação"], rows: c.identification.requester });
    else b.push({ t: "h2", text: "Contratante" }, { t: "kv", rows: c.identification.client });
    b.push({ t: "h2", text: "Empreendimento" }, { t: "kv", rows: c.identification.project });
  });

  // 2. Objetivo e finalidade
  if (full) section("objetivo", (k) => {
    const txt = c.objective?.text?.trim();
    for (const p of txt ? txt.split(/\n{2,}/) : T.OBJECTIVE_TEXT(projectName)) b.push({ t: "p", text: p });
    b.push({ t: "note", title: "LIMITAÇÃO DE FINALIDADE", text: T.PURPOSE_LIMITATION });
    b.push({ t: "h2", text: `${k}.1 Objetivos específicos` }, { t: "list", items: T.SPECIFIC_OBJECTIVES });
  });

  // 3. Caracterização
  section("caracterizacao", (k) => {
    if (c.building.characteristics.length) b.push({ t: "kv", head: ["Característica", "Descrição"], rows: [["Empreendimento", projectName], ...c.building.characteristics] });
    if (c.building.systems.length) b.push({ t: "kv", rows: [["Sistemas construtivos cadastrados", c.building.systems.join("; ")]] });
    if (c.building.description || full) {
      b.push({ t: "h2", text: full ? `${k}.1 Implantação e organização funcional` : "Descrição" });
      if (c.building.description) for (const p of c.building.description.split(/\n{2,}/)) b.push({ t: "p", text: p });
      if (full) b.push({ t: "p", text: T.BUILDING_NOTE, italic: true });
    }
    if (c.building.sectors?.length) b.push({ t: "h2", text: `${k}.2 Setores e edificações` }, { t: "kv", head: ["Setor", "Elementos considerados"], rows: c.building.sectors });
    else if (c.building.buildings.length) b.push({ t: "h2", text: "Edificações" }, { t: "list", items: c.building.buildings });
    if (!c.building.description && !c.building.characteristics.length && !full) none("Caracterização técnica não informada.");
  });

  // 4. Referências técnicas
  if (c.references) section("referencias", (k) => {
    b.push({ t: "p", text: T.REFERENCES_INTRO });
    b.push({ t: "table", head: ["Referência", "Aplicação no contexto da inspeção"], widths: [35, 65], rows: c.references!.norms });
    b.push({ t: "note", title: "CRITÉRIO DE APLICAÇÃO", text: T.APPLICATION_CRITERION });
    b.push({ t: "h2", text: `${k}.1 Requisitos dos usuários considerados` }, { t: "table", head: ["Grupo", "Requisitos / aspectos observados"], widths: [30, 70], rows: T.USER_REQUIREMENTS });
    b.push({ t: "h2", text: `${k}.2 Terminologia utilizada` }, { t: "table", head: ["Termo", "Critério adotado"], widths: [35, 65], rows: T.TERMINOLOGY });
    b.push({ t: "p", text: T.ORIGIN_NOTE });
  });

  // 5. Metodologia
  section("metodologia", (k) => {
    if (c.methodology.text) for (const p of c.methodology.text.split(/\n{2,}/)) b.push({ t: "p", text: p });
    if (full) b.push({ t: "table", head: ["Etapa", "Procedimento", "Registro esperado"], widths: [24, 46, 30], rows: T.METHOD_STAGES });
    if (c.methodology.procedures) b.push({ t: "h2", text: "Procedimentos adotados" }, { t: "p", text: c.methodology.procedures });
    if (full) b.push({ t: "h2", text: `${k}.1 Característica da vistoria` }, { t: "p", text: T.INSPECTION_CHARACTER });
    b.push({ t: "h2", text: full ? `${k}.2 Datas e condições de vistoria` : "Campanha" }, { t: "kv", rows: c.methodology.campaign });
    if (c.methodology.days?.length) b.push({ t: "table", head: ["Data", "Período", "Setores vistoriados", "Condição climática"], widths: [14, 16, 40, 30], rows: c.methodology.days.map((d) => [d.date, d.period, d.sectors, d.weather]) });
    if (full) b.push({ t: "p", text: T.CLIMATE_NOTE, italic: true });
    if (c.methodology.team.length) b.push({ t: "h2", text: "Equipe" }, { t: "list", items: c.methodology.team });
    if (!full && c.methodology.instruments.length) b.push({ t: "h2", text: "Instrumentos utilizados" }, { t: "list", items: c.methodology.instruments });
  });

  // 6. Documentação
  section("documentacao", (k) => {
    const d = c.documentation;
    if (full) b.push({ t: "p", text: T.DOCS_INTRO });
    if (d.matrix?.length) b.push({ t: "table", head: ["Documento", "Solicitado", "Disponibilizado", "Observação / análise"], widths: [32, 14, 18, 36], rows: d.matrix.map((m) => [m.title, m.requested, m.provided, m.note]) });
    else if (d.requirements.length) b.push({ t: "table", head: ["Documento", "Tipo", "Situação", "Observação"], widths: [34, 20, 14, 32], rows: d.requirements.map((r) => [r.title, r.type, r.status, r.detail ?? ""]) });
    else none("Nenhum documento no checklist do empreendimento.");
    b.push({ t: "kv", rows: d.summary });
    if (full) {
      b.push({ t: "h2", text: `${k}.1 Análise documental` });
      if (d.analysisText) for (const p of d.analysisText.split(/\n{2,}/)) b.push({ t: "p", text: p });
      b.push({ t: "p", text: T.DOCS_ABSENCE_NOTE });
      if (d.analyzed.length) b.push({ t: "table", head: ["Documento analisado", "Tipo", "Resultado", "Análise"], widths: [28, 18, 18, 36], rows: d.analyzed.map((x) => [x.title, x.type, x.result, x.summary ?? ""]) });
      b.push({ t: "h2", text: `${k}.2 Documentos pendentes prioritários` });
      d.pendingPriority?.length ? b.push({ t: "list", items: d.pendingPriority }) : none("Nenhum documento obrigatório pendente.");
    } else if (d.analyzed.length) b.push({ t: "h2", text: "Documentos analisados" }, { t: "table", head: ["Documento", "Tipo", "Resultado", "Análise"], widths: [28, 18, 18, 36], rows: d.analyzed.map((x) => [x.title, x.type, x.result, x.summary ?? ""]) });
  });

  // 7. Anamnese
  section("anamnese", (k) => {
    if (full) b.push({ t: "p", text: T.ANAMNESIS_INTRO });
    if (!c.anamnesis.length) none("Nenhuma informação de anamnese selecionada.");
    else if (full) b.push({ t: "table", head: ["Tema", "Informação histórica", "Fonte / informante"], widths: [24, 52, 24], rows: c.anamnesis.map((a) => [`${a.category} — ${a.title}`, `${a.description}${a.when ? ` (${a.when})` : ""}`, [a.source, a.informant].filter(Boolean).join(" — ") || "—"]) });
    else for (const a of c.anamnesis) {
      b.push({ t: "p", text: `${a.category} — ${a.title}${a.when ? ` (${a.when})` : ""}`, bold: true }, { t: "p", text: a.description });
      if (a.informant) b.push({ t: "p", text: `Informante: ${a.informant}`, italic: true });
    }
    if (full) b.push({ t: "h2", text: `${k}.1 Observações sobre a anamnese` }, { t: "p", text: T.ANAMNESIS_NOTE });
  });

  // 8. Abrangência
  section("escopo", (k) => {
    const s = c.scope;
    if (full) {
      b.push({ t: "h2", text: `${k}.1 Sistemas, elementos e componentes contemplados` });
      s.contemplated?.length ? b.push({ t: "table", head: ["Sistema / setor", "Elementos considerados na vistoria sensorial"], widths: [32, 68], rows: s.contemplated }) : none("Nenhum item inspecionado registrado.");
    }
    b.push({ t: "kv", rows: s.coverage });
    if (s.systems.length) b.push({ t: "table", head: ["Sistema", "Itens", "Inspecionados", "Não inspecionados"], widths: [46, 18, 18, 18], rows: s.systems.map((x) => [x.name, String(x.total), String(x.inspected), String(x.notInspected)]) });
    if (full) {
      b.push({ t: "h2", text: `${k}.2 Sistemas e elementos não inspecionados ou com avaliação limitada` });
      s.limited?.length ? b.push({ t: "table", head: ["Sistema / elemento", "Limitação registrada"], widths: [40, 60], rows: s.limited }) : none("Todos os itens do escopo foram inspecionados por completo.");
      b.push({ t: "note", title: "RESTRIÇÃO DE ACESSO", text: T.ACCESS_RESTRICTION, tone: "warn" });
      b.push({ t: "h2", text: `${k}.3 Instrumentos e recursos` });
      c.methodology.instruments.length ? b.push({ t: "list", items: c.methodology.instruments }) : none("Inspeção visual, sem instrumentos registrados nas medições.");
    } else {
      if (s.notInspected.length) b.push({ t: "h2", text: "Itens e sistemas não inspecionados" }, { t: "table", head: ["Item", "Local", "Motivo"], widths: [32, 28, 40], rows: s.notInspected.map((x) => [x.item, x.where, x.reason]) });
      if (s.partial.length) b.push({ t: "h2", text: "Itens inspecionados em parte" }, { t: "table", head: ["Item", "Local", "Detalhe"], widths: [32, 28, 40], rows: s.partial.map((x) => [x.item, x.where, x.detail]) });
    }
  });

  // 9. Constatações
  section("ocorrencias", () => {
    if (full) b.push({ t: "p", text: T.FINDINGS_INTRO });
    if (!c.occurrences.length) return none("Nenhuma irregularidade selecionada para o laudo.");
    for (const o of c.occurrences) {
      b.push({ t: "h2", text: `${o.publicCode} — ${o.title}` });
      if (full) {
        const prio = o.priority ? `${o.priority.level}${o.priority.deadline ? `, tratar até ${o.priority.deadline}` : ""}${o.priority.justification ? `. ${o.priority.justification}` : ""}${o.priority.validatedBy ? ` (validada por ${o.priority.validatedBy})` : ""}` : "Sem prioridade validada";
        const lim = [o.diagnosis?.limitations, o.diagnosis ? null : "Diagnóstico não aprovado até a data do laudo."].filter(Boolean).join(" ");
        b.push({
          t: "kv", head: ["Campo", "Registro técnico"], rows: [
            ["Localização", `${o.where}${o.system ? ` — ${o.system}` : ""} — ${o.component}`],
            ["Constatação / evidência", `${o.description ?? o.title}${o.photoRefs?.length ? ` (fotos ${o.photoRefs.join(", ")}, Anexo A)` : ""}`],
            ...o.details.filter(([k, v]) => !(k === "Tipo de irregularidade" && v === o.classification)),
            ["Classificação", o.classification ?? "Origem não determinada nesta inspeção"],
            ...(o.cause ? [["Causa", o.cause] as [string, string]] : []), ...(o.mechanism ? [["Mecanismo", o.mechanism] as [string, string]] : []),
            ...o.risks,
            ["Patamar de prioridade", prio],
            ...(o.diagnosis ? [["Diagnóstico", `Rev. ${o.diagnosis.revision}, ${o.diagnosis.outcome}: ${o.diagnosis.conclusion ?? ""}${o.diagnosis.basis ? ` Fundamentação: ${o.diagnosis.basis}` : ""}${o.diagnosis.prognosis ? ` Prognóstico: ${o.diagnosis.prognosis}` : ""} — aprovado por ${o.diagnosis.approvedBy ?? "—"}${o.diagnosis.registry ? ` (${o.diagnosis.registry})` : ""}.`] as [string, string]] : []),
            ["Recomendação técnica", o.recommendations.map((r) => `${r.publicCode} (${r.kind}) ${r.title}: ${r.description}${r.suggestedDeadline ? ` Prazo sugerido: ${r.suggestedDeadline}.` : ""}`).join(" ") || "—"],
            ["Limitação / investigação", lim || "—"],
          ],
        });
        if (o.priority?.immediateRisk) b.push({ t: "note", title: "RISCO IMEDIATO À SEGURANÇA", text: `Medidas: ${o.priority.immediateMeasures ?? "—"}`, tone: "warn" });
        continue;
      }
      b.push({ t: "kv", rows: [["Sistema", o.system ?? "—"], ["Local", o.where], ["Componente", o.component], ["Campanha", o.campaign], ...o.details] });
      if (o.description) b.push({ t: "p", text: o.description });
      if (o.cause) b.push({ t: "p", text: `Causa provável: ${o.cause}` });
      if (o.mechanism) b.push({ t: "p", text: `Mecanismo: ${o.mechanism}` });
      if (o.risks.length) b.push({ t: "kv", rows: o.risks });
      b.push({ t: "p", text: o.priority ? `Prioridade validada: ${o.priority.level}${o.priority.deadline ? `, tratar até ${o.priority.deadline}` : ""}. ${o.priority.justification}${o.priority.criterion ? ` (critério: ${o.priority.criterion})` : ""}${o.priority.validatedBy ? ` — validada por ${o.priority.validatedBy}.` : ""}` : "Prioridade: sem classificação validada.", bold: !!o.priority?.immediateRisk });
      if (o.priority?.immediateRisk) b.push({ t: "p", text: `RISCO IMEDIATO À SEGURANÇA. Medidas: ${o.priority.immediateMeasures ?? "—"}`, bold: true });
      if (o.diagnosis) b.push({ t: "p", text: `Diagnóstico (rev. ${o.diagnosis.revision}, ${o.diagnosis.outcome}): ${o.diagnosis.conclusion ?? ""}${o.diagnosis.basis ? ` Fundamentação: ${o.diagnosis.basis}` : ""}${o.diagnosis.prognosis ? ` Prognóstico: ${o.diagnosis.prognosis}` : ""} — aprovado por ${o.diagnosis.approvedBy ?? "—"}${o.diagnosis.registry ? ` (${o.diagnosis.registry})` : ""}.` });
      else b.push({ t: "p", text: "Diagnóstico: não aprovado até a data do laudo.", italic: true });
      if (o.recommendations.length) b.push({ t: "list", items: o.recommendations.map((r) => `${r.publicCode} (${r.kind}) ${r.title}: ${r.description}${r.suggestedDeadline ? ` Prazo sugerido: ${r.suggestedDeadline}.` : ""}`) });
      if (o.photos.length) b.push({ t: "photos", items: o.photos.map((p, i) => ({ storageKey: p.storageKey, mimeType: p.mimeType, caption: `Foto ${i + 1} — ${o.publicCode}${p.caption ? `: ${p.caption}` : ""}` })) });
    }
  });

  // 10. Classificação e prioridades
  section("classificacao", (k) => {
    const cl = c.classification;
    if (full) {
      b.push({ t: "p", text: T.CLASSIFICATION_INTRO });
      b.push({ t: "h2", text: `${k}.1 Patamares de prioridade` }, { t: "table", head: ["Patamar", "Critério normativo resumido", "Diretriz de tratamento"], widths: [16, 46, 38], rows: T.PRIORITY_LEVELS });
      b.push({ t: "note", title: "IMPORTANTE", text: T.PRIORITY_IMPORTANT });
      b.push({ t: "h2", text: `${k}.2 Quadro consolidado das ocorrências` });
      cl.table?.length ? b.push({ t: "table", head: ["Código", "Constatação resumida", "Classificação", "Prioridade"], widths: [16, 38, 30, 16], rows: cl.table.map((r) => [r.code, r.title, r.classification, r.priority]) }) : none("Nenhuma ocorrência no laudo.");
    }
    b.push({ t: "kv", rows: cl.byPriority });
    if (cl.immediateRisks.length) b.push({ t: "h2", text: "Situações de risco imediato" }, { t: "list", items: cl.immediateRisks });
    if (cl.withoutValidatedPriority.length) b.push({ t: "p", text: `Sem prioridade validada (não classificadas neste laudo): ${cl.withoutValidatedPriority.join("; ")}.`, italic: true });
    if (full) b.push({ t: "h2", text: `${k}.3 Diretrizes para situações de prioridade 1` }, { t: "list", items: T.P1_GUIDELINES });
  });

  // 11. Avaliação da manutenção e do uso (no modelo completo vem antes do plano de recomendações)
  const evaluationsSection = () => section("avaliacoes", (k) => {
    if (!c.evaluations.length) { if (full) b.push({ t: "p", text: T.MAINTENANCE_EVAL_INTRO }); return none("Nenhuma avaliação de manutenção ou de uso finalizada foi incluída."); }
    if (full) {
      const maint = c.evaluations.filter((e) => e.kindCode === "MAINTENANCE"); const use = c.evaluations.filter((e) => e.kindCode === "USE");
      b.push({ t: "h2", text: `${k}.1 Avaliação do sistema de manutenção` }, { t: "p", text: T.MAINTENANCE_EVAL_INTRO });
      maint.length ? b.push({ t: "table", head: ["Aspecto avaliado", "Resultado", "Fundamentação"], widths: [28, 18, 54], rows: maint.map((e) => [`${e.title} (${e.evaluatedOn})`, e.rating, [e.basis, e.unavailableInfo && `Informações indisponíveis: ${e.unavailableInfo}`].filter(Boolean).join(" ") || "—"]) }) : none("Sem avaliação da manutenção finalizada.");
      b.push({ t: "h2", text: `${k}.2 Avaliação das condições de uso` });
      use.length ? b.push({ t: "table", head: ["Sistema / área", "Condição de uso observada", "Avaliação"], widths: [26, 44, 30], rows: use.map((e) => [e.title, [e.occupation, e.basis].filter(Boolean).join(" ") || "—", e.rating]) }) : none("Sem avaliação do uso finalizada.");
      b.push({ t: "h2", text: `${k}.3 Síntese da avaliação` });
      for (const e of c.evaluations) {
        if (e.conclusion) b.push({ t: "p", text: `${e.kind} — ${e.title}: ${e.conclusion}` });
        if (e.recommendations.length) b.push({ t: "list", items: e.recommendations });
        if (e.limitations) b.push({ t: "p", text: `Ressalvas: ${e.limitations}`, italic: true });
      }
      b.push({ t: "note", title: "RESSALVA", text: T.EVALUATION_RESSALVA });
      return;
    }
    for (const e of c.evaluations) {
      b.push({ t: "h2", text: `${e.kind} — ${e.title}` }, { t: "kv", rows: [["Data", e.evaluatedOn], ["Resultado", e.rating], ...(e.occupation ? [["Ocupação", e.occupation] as [string, string]] : [])] });
      if (e.basis) b.push({ t: "p", text: `Fundamentação: ${e.basis}` });
      if (e.conclusion) b.push({ t: "p", text: `Conclusão: ${e.conclusion}` });
      if (e.recommendations.length) b.push({ t: "list", items: e.recommendations });
      if (e.limitations) b.push({ t: "p", text: `Ressalvas: ${e.limitations}`, italic: true });
      if (e.unavailableInfo) b.push({ t: "p", text: `Informações indisponíveis: ${e.unavailableInfo}`, italic: true });
    }
  });
  const recommendationsSection = () => section("recomendacoes", (k) => {
    if (full) b.push({ t: "p", text: T.RECOMMENDATIONS_INTRO });
    if (!c.recommendations.length) none("Nenhuma recomendação técnica registrada para as ocorrências do laudo.");
    else if (full) b.push({ t: "table", head: ["Código", "Ação recomendada", "Prioridade", "Prazo sugerido", "Responsável"], widths: [13, 40, 13, 14, 20], rows: c.recommendations.map((r) => [r.occurrence, `${r.publicCode} ${r.title} (${r.kind})`, r.priority.replace("Prioridade ", ""), r.action?.dueDate ?? r.suggestedDeadline ?? "—", r.responsible ?? "A definir"]) });
    else b.push({ t: "table", head: ["Prioridade", "Ocorrência", "Recomendação", "Tipo", "Prazo sugerido"], widths: [15, 14, 41, 15, 15], rows: c.recommendations.map((r) => [r.priority, r.occurrence, `${r.publicCode} ${r.title}`, r.kind, r.suggestedDeadline ?? "—"]) });
    if (full) {
      b.push({ t: "h2", text: `${k}.1 Diretrizes de gestão e acompanhamento` }, { t: "list", items: T.MANAGEMENT_GUIDELINES });
      b.push({ t: "h2", text: `${k}.2 Modelo de registro de encerramento de ação` }, { t: "kv", head: ["Campo", "Preenchimento pelo responsável / executor"], rows: T.CLOSURE_MODEL });
    }
  });
  if (full) { evaluationsSection(); recommendationsSection(); } else { recommendationsSection(); evaluationsSection(); }

  // 13. Conclusões (+ limitações)
  section("conclusao", (k) => {
    c.conclusion ? c.conclusion.split(/\n{2,}/).forEach((p) => b.push({ t: "p", text: p })) : none("Conclusão não redigida.");
    if (full) {
      b.push({ t: "h2", text: `${k}.1 Parecer global` });
      c.overallOpinion ? b.push({ t: "note", title: "PARECER GLOBAL", text: `${c.overallOpinion.toUpperCase()}. ${T.OVERALL_OPINION_NOTE}` }) : none("Parecer global não informado.");
      b.push({ t: "h2", text: `${k}.2 ${titleOf("limitacoes").title}` });
      b.push({ t: "list", items: [...T.STANDARD_LIMITATIONS, ...(c.limitations.text ? c.limitations.text.split(/\n+/).filter((x) => x.trim()) : []), ...c.limitations.automatic] });
    }
  });
  if (!full) section("limitacoes", () => {
    if (c.limitations.text) b.push({ t: "p", text: c.limitations.text });
    if (c.limitations.automatic.length) b.push({ t: "h2", text: "Ressalvas registradas no sistema" }, { t: "list", items: c.limitations.automatic });
    if (!c.limitations.text && !c.limitations.automatic.length) none("Sem limitações registradas.");
  });

  // 14. Encerramento e responsabilidade técnica
  section("responsabilidade", (k) => {
    const r = c.responsibility;
    if (full && c.closing) {
      b.push({ t: "p", text: T.CLOSING_TEXT(c.closing.client) });
      b.push({ t: "sign", place: `${c.closing.place}, ${c.meta.issuedAt ? fmtLongDate(c.meta.issuedAt) : "data de emissão a definir"}.`, lines: [r.name ?? "Responsável técnico não definido", r.registry ?? "Registro profissional não informado", r.kind && r.number ? `${r.kind} nº ${r.number}` : "ART/RRT não informada"] });
    }
    b.push({ t: "kv", rows: [["Responsável técnico", r.name ?? "não definido"], ["Registro profissional", r.registry ?? "—"], ["Documento de responsabilidade", r.kind && r.number ? `${r.kind} nº ${r.number}` : "não informado"], ...(r.email ? [["E-mail", r.email] as [string, string]] : [])] });
    b.push({ t: "p", text: c.meta.draft ? "Minuta sem validade técnica: o laudo só vale depois de emitido pelo responsável técnico." : `Emitido eletronicamente por ${r.name} em ${fmtTs(c.meta.issuedAt)}.`, italic: true });
    if (full) {
      b.push({ t: "note", title: "ALERTA DE VALIDADE", text: T.VALIDITY_ALERT, tone: "warn" });
      b.push({ t: "h2", text: `${k}.1 Relação de anexos` }, { t: "table", head: ["Anexo", "Conteúdo"], widths: [20, 80], rows: T.ANNEX_LIST });
    }
  });

  // ── Anexos
  const a = c.annexes;
  if (a) {
    b.push({ t: "pagebreak" }, { t: "h1", text: "ANEXO A — REGISTRO FOTOGRÁFICO" });
    if (!a.photos.length) none("Nenhuma fotografia selecionada para o laudo.");
    for (const p of a.photos) {
      b.push({ t: "h2", text: `Foto ${p.code} — ${p.title}` });
      b.push({ t: "kv", head: ["Identificação", "Registro"], rows: [["Localização", p.where], ["Data e horário", p.takenAt ?? "—"], ["Descrição", p.description], ["Código relacionado", p.occurrence]] });
      b.push({ t: "photos", single: true, items: [{ storageKey: p.storageKey, mimeType: p.mimeType, caption: `Foto ${p.code} — ${p.occurrence}` }] });
    }
    b.push({ t: "pagebreak" }, { t: "h1", text: "ANEXO B — FICHAS DE VISTORIA DE CAMPO" });
    if (!a.fieldSheets.length) none("Nenhuma ocorrência no laudo.");
    for (const f of a.fieldSheets) b.push({ t: "h2", text: `Ficha ${f.code}` }, { t: "kv", head: ["Campo", "Registro"], rows: f.rows });
    b.push({ t: "pagebreak" }, { t: "h1", text: "ANEXO C — CHECKLIST DE DOCUMENTAÇÃO" });
    a.docChecklist.length ? b.push({ t: "table", head: ["Documento", "Recebido", "Pendente", "Não aplicável", "Observações"], widths: [36, 11, 11, 12, 30], rows: a.docChecklist.map((d) => [d.title, X(d.received), X(d.pending), X(d.notApplicable), d.note]) }) : none("Checklist de documentos não cadastrado.");
    b.push({ t: "h1", text: "ANEXO D — FICHA DE ANAMNESE" }, { t: "kv", head: ["Pergunta / tema", "Informação registrada"], rows: a.anamnesisForm });
    b.push({ t: "h1", text: "ANEXO E — MATRIZ DE CONTROLE DAS RECOMENDAÇÕES" });
    a.controlMatrix.length ? b.push({ t: "table", small: true, head: ["Código", "Prior.", "Ação", "Responsável", "Prazo", "Status", "Evidência de conclusão"], widths: [14, 7, 27, 15, 11, 11, 15], rows: a.controlMatrix.map((m) => [m.code, m.priority, m.action, m.responsible, m.dueDate, m.status, m.evidence]) }) : none("Nenhuma recomendação a controlar.");
    b.push({ t: "h1", text: "REFERÊNCIA NORMATIVA PRINCIPAL" }, { t: "p", text: T.MAIN_REFERENCE }, { t: "p", text: T.MAIN_REFERENCE_NOTE, italic: true });
  }

  if (tocIndex >= 0) {
    b.splice(tocIndex, 0, { t: "list", numbered: false, items: [...numbered.map((x) => `${x.n}. ${x.title}`), ...(a ? ["Anexo A — Registro fotográfico", "Anexo B — Fichas de vistoria de campo", "Anexo C — Checklist de documentação", "Anexo D — Ficha de anamnese", "Anexo E — Matriz de controle das recomendações"] : [])] });
  }
  return b;
}
