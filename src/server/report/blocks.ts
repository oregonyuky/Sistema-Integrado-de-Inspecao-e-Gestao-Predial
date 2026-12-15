import type { ReportContent } from "@/lib/report";

/** Representação intermediária do laudo: o PDF e o DOCX são desenhados a partir da mesma lista de blocos. */
export type Block =
  | { t: "cover"; title: string; lines: string[] }
  | { t: "h1"; text: string }
  | { t: "h2"; text: string }
  | { t: "p"; text: string; italic?: boolean; bold?: boolean }
  | { t: "kv"; rows: [string, string][] }
  | { t: "list"; items: string[] }
  | { t: "table"; head: string[]; rows: string[][]; widths: number[] }
  | { t: "photos"; items: { storageKey: string; mimeType: string; caption: string }[] };

const fmtTs = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "");

export function toBlocks(c: ReportContent): Block[] {
  const b: Block[] = [];
  const title = (key: string) => c.sections.find((s) => s.key === key)!;
  let n = 0;
  const section = (key: string, body: () => void) => {
    const s = title(key); n++;
    b.push({ t: "h1", text: `${n}. ${s.title}` });
    if (s.intro) b.push({ t: "p", text: s.intro, italic: true });
    body();
  };
  const none = (text: string) => b.push({ t: "p", text, italic: true });

  b.push({
    t: "cover", title: c.meta.title,
    lines: [
      `${c.meta.reportCode} — Revisão ${c.meta.revision}`,
      c.identification.project[0]?.[1] ?? "",
      c.meta.draft ? "MINUTA EM ELABORAÇÃO — SEM VALIDADE TÉCNICA" : `Emitido em ${fmtTs(c.meta.issuedAt)}`,
      `Modelo: ${c.meta.template.name} (v${c.meta.template.version})`,
      ...(c.meta.revisionReason ? [`Motivo da revisão: ${c.meta.revisionReason}`] : []),
    ],
  });

  section("identificacao", () => {
    b.push({ t: "h2", text: "Contratante" }, { t: "kv", rows: c.identification.client });
    b.push({ t: "h2", text: "Empreendimento" }, { t: "kv", rows: c.identification.project });
  });
  section("caracterizacao", () => {
    if (c.building.description) b.push({ t: "p", text: c.building.description });
    if (c.building.characteristics.length) b.push({ t: "kv", rows: c.building.characteristics });
    if (c.building.buildings.length) b.push({ t: "h2", text: "Edificações" }, { t: "list", items: c.building.buildings });
    if (c.building.systems.length) b.push({ t: "h2", text: "Sistemas construtivos cadastrados" }, { t: "p", text: c.building.systems.join("; ") + "." });
    if (!c.building.description && !c.building.characteristics.length) none("Caracterização técnica não informada.");
  });
  section("metodologia", () => {
    if (c.methodology.text) b.push({ t: "p", text: c.methodology.text });
    b.push({ t: "kv", rows: c.methodology.campaign });
    if (c.methodology.procedures) b.push({ t: "h2", text: "Procedimentos adotados" }, { t: "p", text: c.methodology.procedures });
    if (c.methodology.team.length) b.push({ t: "h2", text: "Equipe" }, { t: "list", items: c.methodology.team });
    if (c.methodology.instruments.length) b.push({ t: "h2", text: "Instrumentos utilizados" }, { t: "list", items: c.methodology.instruments });
  });
  section("documentacao", () => {
    b.push({ t: "kv", rows: c.documentation.summary });
    if (c.documentation.requirements.length) b.push({ t: "table", head: ["Documento", "Tipo", "Situação", "Observação"], widths: [34, 20, 14, 32], rows: c.documentation.requirements.map((r) => [r.title, r.type, r.status, r.detail ?? ""]) });
    if (c.documentation.analyzed.length) b.push({ t: "h2", text: "Documentos analisados" }, { t: "table", head: ["Documento", "Tipo", "Resultado", "Análise"], widths: [28, 18, 18, 36], rows: c.documentation.analyzed.map((d) => [d.title, d.type, d.result, d.summary ?? ""]) });
  });
  section("anamnese", () => {
    if (!c.anamnesis.length) return none("Nenhuma informação de anamnese selecionada.");
    for (const a of c.anamnesis) {
      b.push({ t: "p", text: `${a.category} — ${a.title}${a.when ? ` (${a.when})` : ""}`, bold: true }, { t: "p", text: a.description });
      if (a.informant) b.push({ t: "p", text: `Informante: ${a.informant}`, italic: true });
    }
  });
  section("escopo", () => {
    b.push({ t: "kv", rows: c.scope.coverage });
    if (c.scope.systems.length) b.push({ t: "table", head: ["Sistema", "Itens", "Inspecionados", "Não inspecionados"], widths: [46, 18, 18, 18], rows: c.scope.systems.map((s) => [s.name, String(s.total), String(s.inspected), String(s.notInspected)]) });
    if (c.scope.notInspected.length) b.push({ t: "h2", text: "Itens e sistemas não inspecionados" }, { t: "table", head: ["Item", "Local", "Motivo"], widths: [32, 28, 40], rows: c.scope.notInspected.map((x) => [x.item, x.where, x.reason]) });
    if (c.scope.partial.length) b.push({ t: "h2", text: "Itens inspecionados em parte" }, { t: "table", head: ["Item", "Local", "Detalhe"], widths: [32, 28, 40], rows: c.scope.partial.map((x) => [x.item, x.where, x.detail]) });
  });
  section("ocorrencias", () => {
    if (!c.occurrences.length) return none("Nenhuma irregularidade selecionada para o laudo.");
    for (const o of c.occurrences) {
      b.push({ t: "h2", text: `${o.publicCode} — ${o.title}` });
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
  section("classificacao", () => {
    b.push({ t: "kv", rows: c.classification.byPriority });
    if (c.classification.immediateRisks.length) b.push({ t: "h2", text: "Situações de risco imediato" }, { t: "list", items: c.classification.immediateRisks });
    if (c.classification.withoutValidatedPriority.length) b.push({ t: "p", text: `Sem prioridade validada (não classificadas neste laudo): ${c.classification.withoutValidatedPriority.join("; ")}.`, italic: true });
  });
  section("recomendacoes", () => {
    if (!c.recommendations.length) return none("Nenhuma recomendação técnica registrada para as ocorrências do laudo.");
    b.push({ t: "table", head: ["Prioridade", "Ocorrência", "Recomendação", "Tipo", "Prazo sugerido"], widths: [15, 14, 41, 15, 15], rows: c.recommendations.map((r) => [r.priority, r.occurrence, `${r.publicCode} ${r.title}`, r.kind, r.suggestedDeadline ?? "—"]) });
  });
  section("avaliacoes", () => {
    if (!c.evaluations.length) return none("Nenhuma avaliação de manutenção ou de uso finalizada foi incluída.");
    for (const e of c.evaluations) {
      b.push({ t: "h2", text: `${e.kind} — ${e.title}` }, { t: "kv", rows: [["Data", e.evaluatedOn], ["Resultado", e.rating], ...(e.occupation ? [["Ocupação", e.occupation] as [string, string]] : [])] });
      if (e.basis) b.push({ t: "p", text: `Fundamentação: ${e.basis}` });
      if (e.conclusion) b.push({ t: "p", text: `Conclusão: ${e.conclusion}` });
      if (e.recommendations.length) b.push({ t: "list", items: e.recommendations });
      if (e.limitations) b.push({ t: "p", text: `Ressalvas: ${e.limitations}`, italic: true });
      if (e.unavailableInfo) b.push({ t: "p", text: `Informações indisponíveis: ${e.unavailableInfo}`, italic: true });
    }
  });
  section("conclusao", () => { c.conclusion ? b.push({ t: "p", text: c.conclusion }) : none("Conclusão não redigida."); });
  section("limitacoes", () => {
    if (c.limitations.text) b.push({ t: "p", text: c.limitations.text });
    if (c.limitations.automatic.length) b.push({ t: "h2", text: "Ressalvas registradas no sistema" }, { t: "list", items: c.limitations.automatic });
    if (!c.limitations.text && !c.limitations.automatic.length) none("Sem limitações registradas.");
  });
  section("responsabilidade", () => {
    const r = c.responsibility;
    b.push({ t: "kv", rows: [["Responsável técnico", r.name ?? "não definido"], ["Registro profissional", r.registry ?? "—"], ["Documento de responsabilidade", r.kind && r.number ? `${r.kind} nº ${r.number}` : "não informado"], ...(r.email ? [["E-mail", r.email] as [string, string]] : [])] });
    b.push({ t: "p", text: c.meta.draft ? "Minuta sem validade técnica: o laudo só vale depois de emitido pelo responsável técnico." : `Emitido eletronicamente por ${r.name} em ${fmtTs(c.meta.issuedAt)}.`, italic: true });
  });
  return b;
}
