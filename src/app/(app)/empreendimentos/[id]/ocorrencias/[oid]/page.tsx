"use client";
import Link from "next/link";
import { use, useState } from "react";
import { api } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { FormModal, type Field, type FormState } from "@/components/FormModal";
import { fdt } from "@/components/field-ui";
import { fdate } from "@/components/doc-ui";
import { OccurrenceActions } from "@/components/action-ui";
import { PublicationControl } from "@/components/PublicationControl";
import { CommentsPanel } from "@/components/CommentsPanel";
import { HistoryPanel, PriorityBadge, PrioritySection, RecommendationsSection, ScenarioList, type Assessment, type Prio } from "@/components/PriorityPanels";
import { ErrorBox, Loading, opts, useAction, useCan, useConfirm, useFetch, useSession } from "@/ui/kit";
import { distributionLabels, intensityLabels, transcriptLabels } from "@/lib/field";
import {
  causeStatusLabels, diagnosisOutcomeLabels, diagnosisStatusBadge, diagnosisStatusLabels, evolutionLabels, investigationBadge, investigationStatusLabels,
  mechanismStatusLabels, riskBadge, riskLevelLabels,
} from "@/lib/occurrence";

type W = { by: string | null; at: string; deviceAt?: string | null };
type Diag = {
  id: string; revision: number; limitations: string | null; causeSnapshot: Record<string, string | null> | null;
  evidenceSnapshot: { photos: { id: string; label: string }[]; measurements: { id: string; label: string }[]; documents: { id: string; label: string }[] } | null;
  scenarios: { id: string; title: string; assumption: string | null; expectedEvolution: string; consequences: string | null; horizon: string | null; basis: string }[]; outcome: keyof typeof diagnosisOutcomeLabels | null; conclusion: string | null; basis: string | null; inconclusiveReason: string | null;
  prognosisEvolution: string | null; prognosisConsequences: string | null; prognosisBasis: string | null; diagnosisStatus: keyof typeof diagnosisStatusLabels;
  author: string | null; submittedBy: string | null; submittedById: string | null; submittedAt: string | null; approvedBy: string | null; approvedAt: string | null; approverRegistry: string | null;
  createdAt: string; updatedBy: string | null; updatedAt: string;
  reviews: { id: string; decision: "APPROVED" | "RETURNED"; comments: string | null; reviewer: string | null; registry: string | null; at: string }[];
};
type Inv = { id: string; kind: string; specialty: string | null; justification: string; referredTo: string | null; investigationStatus: keyof typeof investigationStatusLabels; requestedOn: string | null; dueOn: string | null; completedOn: string | null; resultSummary: string | null; document: { id: string; title: string } | null; createdBy: string | null; createdAt: string; updatedBy: string | null; updatedAt: string };
type Occ = {
  id: string; publicCode: string; status: string; recordId: string; projectId: string;
  currentPriority: Prio | null; priorityDeadline: string | null; immediateRisk: boolean; priorities: Assessment[];
  communications: { id: string; communicatedAt: string; communicatedTo: string; channel: string; message: string; measuresTaken: string | null; createdBy: string | null }[];
  recommendations: { id: string; publicCode: string; kind: "CORRECTIVE" | "PREVENTIVE" | "INVESTIGATIVE"; title: string; description: string; suggestedDeadline: string | null; status: string; createdBy: string | null; createdAt: string; updatedBy: string | null; updatedAt: string }[];
  campaign: { id: string; code: string; title: string; status: string }; component: { id: string; publicCode: string; name: string; tag: string | null };
  path: { area: string | null; floor: string | null; room: string | null; system: string | null; type: string | null };
  fields: Record<string, string | number | null>;
  manifestation: { id: string; name: string } | null; irregularityType: { id: string; name: string } | null; pointLocation: { id: string; name: string } | null;
  latitude: number | null; longitude: number | null; gpsAccuracyM: number | null;
  classifications: { id: string; code: string; name: string; kind: string; level: number | null }[]; normSections: { id: string; label: string }[];
  previousOccurrence: { id: string; publicCode: string; title: string; record: { campaign: { code: string } } } | null;
  laterOccurrences: { id: string; publicCode: string; title: string; record: { campaign: { code: string } } }[];
  previousCandidates: { id: string; publicCode: string; title: string; record: { campaign: { code: string; title: string } } }[];
  maxRisk: keyof typeof riskLevelLabels | null; created: W; updated: W; analysisUpdated: W | null;
  evidence: {
    photos: { id: string; linked: boolean; otherOccurrence: boolean; caption: string | null; url: string; annotationUrl: string | null; by: string | null; at: string }[];
    measurements: { id: string; linked: boolean; otherOccurrence: boolean; quantity: string; value: number; unit: string; method: string; locationDetail: string; instrument: { code: string; name: string } | null; measuredAt: string; by: string | null }[];
    audios: { id: string; linked: boolean; otherOccurrence: boolean; transcript: string | null; transcriptStatus: keyof typeof transcriptLabels; url: string }[];
    documents: { linkId: string; id: string; title: string; type: string; note: string | null; by: string | null; at: string }[];
  };
  investigations: Inv[]; diagnoses: Diag[];
};
type Cls = { id: string; code: string; name: string; kind: string; status: string };
type Norm = { code: string; editions: { edition: string; sections: { id: string; ref: string; title: string }[] }[] };
const kindLabel: Record<string, string> = { SEVERITY: "Gravidade", ORIGIN: "Origem", RISK: "Risco", URGENCY: "Urgência", OTHER: "Outra" };
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const show = (v: unknown) => (v === null || v === undefined || v === "" ? <span className="muted">Não informado</span> : <span className="prewrap">{String(v)}</span>);

/** MOD-05 — ficha da ocorrência: RF-054 a RF-068. */
export default function OccurrencePage({ params }: { params: Promise<{ oid: string }> }) {
  const { oid } = use(params); const { project } = useProject(); const can = useCan(); const me = useSession(); const confirm = useConfirm(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Occ>(`/api/occurrences/${oid}`);
  const mans = useFetch<{ id: string; name: string; status: string }[]>("/api/manifestations?status=ACTIVE");
  const types = useFetch<{ id: string; name: string; builtin: boolean }[]>("/api/options?list=IRREGULARITY_TYPE&status=ACTIVE");
  const cls = useFetch<Cls[]>("/api/classifications?status=ACTIVE");
  const norms = useFetch<Norm[]>("/api/norms?status=ACTIVE");
  const tree = useFetch<{ locations: { id: string; name: string; status: string }[] }>(`/api/projects/${project.id}/tree`);
  const docs = useFetch<{ items: { id: string; title: string }[] }>(`/api/projects/${project.id}/documents`);
  const [modal, setModal] = useState<{ title: string; fields: Field[]; state: FormState; submit: (v: Record<string, string | boolean | string[]>, id?: string) => Promise<unknown>; ok: string } | null>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const f = data.fields;
  const w = can.write && data.status === "ACTIVE";
  const put = (v: Record<string, unknown>) => api(`/api/occurrences/${oid}`, { method: "PUT", body: v });
  const open = (title: string, fields: Field[], values: Record<string, string | boolean | string[]>, submit: (v: Record<string, string | boolean | string[]>, id?: string) => Promise<unknown>, ok = "Salvo.", id?: string) =>
    setModal({ title, fields, state: { id, values }, submit, ok });
  const vals = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, str(f[k])]));
  const sections = (norms.data ?? []).flatMap((n) => n.editions.flatMap((e) => e.sections.map((x) => [x.id, `${n.code}:${e.edition} — ${x.ref} ${x.title}`] as [string, string])));
  const open3 = data.diagnoses.find((d) => ["DRAFT", "IN_REVIEW", "RETURNED"].includes(d.diagnosisStatus));
  const approved = data.diagnoses.find((d) => d.diagnosisStatus === "APPROVED");

  async function newType() {
    const name = window.prompt("Nome do novo tipo de irregularidade:")?.trim();
    if (!name) return;
    await run(() => api("/api/options", { body: { list: "IRREGULARITY_TYPE", name } }), "Tipo criado. Escolha-o em Editar classificação.");
    types.reload();
  }
  const diagFields: Field[] = [
    { name: "outcome", label: "Resultado", kind: "select", options: opts(diagnosisOutcomeLabels), span: 6 },
    { name: "limitations", label: "Limitações do diagnóstico", kind: "area", maxLength: 4000, hint: "O que não pôde ser verificado e como isso afeta a conclusão." },
    { name: "conclusion", label: "Conclusão técnica", kind: "area", maxLength: 10000 },
    { name: "basis", label: "Fundamentação", kind: "area", maxLength: 10000, hint: "Evidências, ensaios, medições e raciocínio que sustentam a conclusão." },
    { name: "inconclusiveReason", label: "Por que é inconclusivo e o que falta investigar", kind: "area", maxLength: 4000, hint: "Obrigatório quando o resultado é inconclusivo." },
    { name: "prognosisEvolution", label: "Prognóstico: evolução provável", kind: "area", maxLength: 4000 },
    { name: "prognosisConsequences", label: "Prognóstico: consequências", kind: "area", maxLength: 4000 },
    { name: "prognosisBasis", label: "Fundamentação do prognóstico", kind: "area", maxLength: 4000, hint: "Obrigatória quando houver prognóstico." },
  ];
  const diagVals = (d?: Diag) => Object.fromEntries(["limitations", "outcome", "conclusion", "basis", "inconclusiveReason", "prognosisEvolution", "prognosisConsequences", "prognosisBasis"].map((k) => [k, str(d?.[k as keyof Diag])]));
  const invFields: Field[] = [
    { name: "kind", label: "Avaliação ou ensaio", required: true, maxLength: 200, span: 6, hint: "Ex.: sondagem, ensaio de esclerometria, laudo estrutural" },
    { name: "specialty", label: "Especialidade", maxLength: 200, span: 6 },
    { name: "justification", label: "Por que é necessária", kind: "area", required: true, maxLength: 4000 },
    { name: "investigationStatus", label: "Situação", kind: "select", required: true, options: opts(investigationStatusLabels), span: 6 },
    { name: "referredTo", label: "Encaminhada para", maxLength: 200, span: 6, hint: "Profissional ou empresa" },
    { name: "requestedOn", label: "Encaminhada em", kind: "date", span: 4 },
    { name: "dueOn", label: "Prazo", kind: "date", span: 4 },
    { name: "completedOn", label: "Concluída em", kind: "date", span: 4 },
    { name: "resultSummary", label: "Resultado", kind: "area", maxLength: 8000, hint: "Obrigatório quando concluída." },
    { name: "documentId", label: "Documento do resultado (laudo, relatório)", kind: "select", options: (docs.data?.items ?? []).map((d) => [d.id, d.title]) },
  ];
  const link = async (kind: "photo" | "measurement" | "audio", itemId: string, linked: boolean) => { await run(() => api(`/api/occurrences/${oid}/evidence`, { body: { kind, itemId, linked } }), linked ? "Evidência vinculada." : "Evidência desvinculada."); reload(); };
  const rel = (o: { id: string; publicCode: string; title: string; record: { campaign: { code: string } } }) => <Link href={`/empreendimentos/${project.id}/ocorrencias/${o.id}`}><span className="mono">{o.publicCode}</span> {o.title}</Link>;

  return (
    <div className="stack">
      <nav className="crumbs" aria-label="Voltar"><Link href={`/empreendimentos/${project.id}/ocorrencias`}>← Ocorrências</Link></nav>
      <section className="panel">
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}><h2 style={{ margin: 0 }}><span className="mono">{data.publicCode}</span> · {str(f.title)}</h2>
            <div className="meta"><span>Campanha <Link href={`/empreendimentos/${project.id}/campanhas/${data.campaign.id}`}>{data.campaign.code}</Link></span>
              <span>Componente <Link href={`/empreendimentos/${project.id}/componentes/${data.component.id}`}>{data.component.name}</Link> <span className="mono">{data.component.publicCode}</span></span>
              <PriorityBadge p={data.currentPriority} />{data.immediateRisk && <span className="badge badge-bad">Risco imediato</span>}
              {data.maxRisk && <span className={`badge ${riskBadge[data.maxRisk]}`}>Risco {riskLevelLabels[data.maxRisk].toLowerCase()}</span>}
              {data.status !== "ACTIVE" && <span className="badge badge-off">removida em campo</span>}</div>
            {data.status === "ACTIVE" && <div style={{ marginTop: 6 }}><span className="sub">Portal do cliente: </span><PublicationControl type="OCCURRENCE" id={data.id} /></div>}</div>
          {w && <button className="btn" onClick={() => open("Identificação e localização", [
            { name: "title", label: "Título", required: true, maxLength: 200 },
            { name: "manifestationId", label: "Manifestação (catálogo)", kind: "select", options: (mans.data ?? []).map((m) => [m.id, m.name]), span: 6 },
            { name: "manifestationText", label: "Ou descreva a manifestação observada", maxLength: 300, span: 6 },
            { name: "description", label: "Descrição", kind: "area", maxLength: 4000 },
            { name: "pointLocationId", label: "Local do ponto (estrutura física)", kind: "select", options: (tree.data?.locations ?? []).filter((l) => l.status === "ACTIVE").map((l) => [l.id, l.name]), span: 6 },
            { name: "locationDetail", label: "Ponto específico", maxLength: 300, span: 6, hint: "Ex.: face leste, eixo 3, a 1,80 m do piso" },
          ], vals(["title", "manifestationId", "manifestationText", "description", "pointLocationId", "locationDetail"]), put, "Identificação salva.")}>Editar identificação</button>}
        </div>
        <dl className="kv" style={{ marginTop: 14 }}>
          <dt>Manifestação (RF-056)</dt><dd>{data.manifestation ? <b>{data.manifestation.name}</b> : null}{f.manifestationText ? <div>{data.manifestation ? "Descrição: " : ""}{str(f.manifestationText)}</div> : !data.manifestation && <span className="muted">Não informada</span>}</dd>
          <dt>Descrição</dt><dd>{show(f.description)}</dd>
          <dt>Localização (RF-057)</dt><dd>{[data.path.area, data.path.floor, data.path.room].filter(Boolean).join(" › ") || "Sem local"} · {data.path.system} › {data.path.type}
            {data.pointLocation && <div>Ponto no local: <b>{data.pointLocation.name}</b></div>}{f.locationDetail && <div>Ponto específico: {str(f.locationDetail)}</div>}
            {data.latitude !== null && <div className="sub">GPS {data.latitude.toFixed(6)}, {data.longitude?.toFixed(6)}{data.gpsAccuracyM ? ` (±${Math.round(data.gpsAccuracyM)} m)` : ""}</div>}</dd>
          <dt>Registro</dt><dd className="who">Registrada em campo por {data.created.by ?? "—"} em {fdt(data.created.at)}{data.analysisUpdated && <> · análise alterada por {data.analysisUpdated.by} em {fdt(data.analysisUpdated.at)}</>}</dd>
        </dl>
      </section>

      <div className="cols">
        <section className="panel">
          <div className="sectionhead"><h2>Classificação (RF-055)</h2>{w && <span className="actions"><button className="btn btn-sm btn-quiet" onClick={newType}>+ Novo tipo</button><button className="btn btn-sm" onClick={() => open("Classificação", [
            { name: "irregularityTypeId", label: "Tipo de irregularidade", kind: "select", options: (types.data ?? []).map((t) => [t.id, t.builtin ? t.name : `${t.name} (personalizado)`]) },
            { name: "classificationIds", label: "Classificações técnicas (uma por tipo)", kind: "multi", options: (cls.data ?? []).map((c) => [c.id, `${kindLabel[c.kind] ?? c.kind}: ${c.name}`]) },
            { name: "normSectionIds", label: "Seções normativas aplicáveis", kind: "multi", options: sections },
            { name: "normReference", label: "Outra referência normativa (texto)", maxLength: 500 },
          ], { ...vals(["irregularityTypeId", "normReference"]), classificationIds: data.classifications.map((c) => c.id), normSectionIds: data.normSections.map((n) => n.id) }, put, "Classificação salva.")}>Editar</button></span>}</div>
          <dl className="kv">
            <dt>Tipo de irregularidade</dt><dd>{data.irregularityType?.name ?? <span className="muted">Não classificada</span>}</dd>
            <dt>Classificações técnicas</dt><dd>{data.classifications.length ? data.classifications.map((c) => <div key={c.id}>{kindLabel[c.kind] ?? c.kind}: <b>{c.name}</b></div>) : <span className="muted">Nenhuma</span>}</dd>
            <dt>Normas aplicáveis</dt><dd>{data.normSections.length ? data.normSections.map((n) => <div key={n.id}>{n.label}</div>) : null}{f.normReference ? <div>{str(f.normReference)}</div> : !data.normSections.length && <span className="muted">Nenhuma</span>}</dd>
          </dl>
          <p className="hint">Não conformidades de documentos não entram aqui: são registradas à parte, na lista de ocorrências do empreendimento.</p>
        </section>
        <section className="panel">
          <div className="sectionhead"><h2>Caracterização (RF-058)</h2>{w && <button className="btn btn-sm" onClick={() => open("Caracterização", [
            { name: "extentValue", label: "Extensão (valor)", span: 6 }, { name: "extentUnit", label: "Unidade", maxLength: 20, span: 6, hint: "Ex.: m, m², un" },
            { name: "extentDescription", label: "Extensão (descrição)", maxLength: 500, hint: "Ex.: 3 fissuras paralelas de 0,8 m" },
            { name: "intensity", label: "Intensidade", kind: "select", options: opts(intensityLabels), span: 6 },
            { name: "distribution", label: "Distribuição", kind: "select", options: opts(distributionLabels), span: 6 },
          ], { ...vals(["extentUnit", "extentDescription", "intensity", "distribution"]), extentValue: str(f.extentValue).replace(".", ",") }, put, "Caracterização salva.")}>Editar</button>}</div>
          <dl className="kv">
            <dt>Extensão</dt><dd>{f.extentValue !== null ? `${str(f.extentValue).replace(".", ",")} ${str(f.extentUnit)}` : null}{f.extentDescription ? <div>{str(f.extentDescription)}</div> : f.extentValue === null && <span className="muted">Não informada</span>}</dd>
            <dt>Intensidade</dt><dd>{f.intensity ? intensityLabels[f.intensity as keyof typeof intensityLabels] : <span className="muted">Não informada</span>}</dd>
            <dt>Distribuição</dt><dd>{f.distribution ? distributionLabels[f.distribution as keyof typeof distributionLabels] : <span className="muted">Não informada</span>}</dd>
          </dl>
        </section>
      </div>

      <div className="cols">
        <section className="panel">
          <div className="sectionhead"><h2>Causa provável e mecanismo (RF-059/060)</h2>{w && <button className="btn btn-sm" onClick={() => open("Causa provável e mecanismo", [
            { name: "causeStatus", label: "Causa", kind: "select", options: opts(causeStatusLabels), span: 6 },
            { name: "causeDescription", label: "Hipótese de causa", kind: "area", maxLength: 4000 },
            { name: "causeBasis", label: "Fundamentação (ou por que é indeterminada)", kind: "area", maxLength: 4000 },
            { name: "mechanismStatus", label: "Mecanismo de deterioração", kind: "select", options: opts(mechanismStatusLabels), span: 6 },
            { name: "mechanismDescription", label: "Descrição do mecanismo", kind: "area", maxLength: 4000 },
          ], vals(["causeStatus", "causeDescription", "causeBasis", "mechanismStatus", "mechanismDescription"]), put, "Causa e mecanismo salvos.")}>Editar</button>}</div>
          <dl className="kv">
            <dt>Causa</dt><dd>{f.causeStatus ? <b>{causeStatusLabels[f.causeStatus as keyof typeof causeStatusLabels]}</b> : <span className="muted">Não registrada</span>}{f.causeDescription && <div className="prewrap">{str(f.causeDescription)}</div>}</dd>
            <dt>Fundamentação</dt><dd>{show(f.causeBasis)}</dd>
            <dt>Mecanismo</dt><dd>{f.mechanismStatus ? <b>{mechanismStatusLabels[f.mechanismStatus as keyof typeof mechanismStatusLabels]}</b> : <span className="muted">Não registrado</span>}{f.mechanismDescription && <div className="prewrap">{str(f.mechanismDescription)}</div>}</dd>
          </dl>
          <p className="hint">Registrar a causa não gera diagnóstico: o diagnóstico é escrito e validado à parte, mais abaixo.</p>
        </section>
        <section className="panel">
          <div className="sectionhead"><h2>Consequências e riscos (RF-061/062)</h2>{w && <button className="btn btn-sm" onClick={() => open("Consequências e riscos", [
            { name: "observedEffects", label: "Efeitos observados", kind: "area", maxLength: 4000 },
            { name: "potentialEffects", label: "Efeitos potenciais", kind: "area", maxLength: 4000 },
            { name: "riskSafety", label: "Segurança", kind: "select", options: opts(riskLevelLabels), span: 4 },
            { name: "riskHabitability", label: "Habitabilidade", kind: "select", options: opts(riskLevelLabels), span: 4 },
            { name: "riskFunctionality", label: "Funcionalidade", kind: "select", options: opts(riskLevelLabels), span: 4 },
            { name: "riskDescription", label: "Impactos potenciais", kind: "area", maxLength: 4000 },
          ], vals(["observedEffects", "potentialEffects", "riskSafety", "riskHabitability", "riskFunctionality", "riskDescription"]), put, "Consequências e riscos salvos.")}>Editar</button>}</div>
          <dl className="kv">
            <dt>Efeitos observados</dt><dd>{show(f.observedEffects)}</dd>
            <dt>Efeitos potenciais</dt><dd>{show(f.potentialEffects)}</dd>
            <dt>Riscos</dt><dd>{(["riskSafety", "riskHabitability", "riskFunctionality"] as const).map((k) => <div key={k}>{{ riskSafety: "Segurança", riskHabitability: "Habitabilidade", riskFunctionality: "Funcionalidade" }[k]}: {f[k] ? <span className={`badge ${riskBadge[f[k] as keyof typeof riskBadge]}`}>{riskLevelLabels[f[k] as keyof typeof riskLevelLabels]}</span> : <span className="muted">não avaliado</span>}</div>)}{f.riskDescription && <div className="prewrap">{str(f.riskDescription)}</div>}</dd>
          </dl>
        </section>
      </div>

      <PrioritySection occurrenceId={oid} current={data.currentPriority} deadline={data.priorityDeadline} immediate={data.immediateRisk} priorities={data.priorities} communications={data.communications} writable={w} reload={reload} />

      <section className="panel">
        <div className="sectionhead"><h2>Evolução (RF-063)</h2>{w && <button className="btn btn-sm" onClick={() => open("Evolução", [
          { name: "evolution", label: "Evolução", kind: "select", options: opts(evolutionLabels), span: 6 },
          { name: "previousOccurrenceId", label: "Mesma ocorrência em campanha anterior", kind: "select", options: data.previousCandidates.map((o) => [o.id, `${o.publicCode} ${o.title} (${o.record.campaign.code})`]), span: 6 },
          { name: "evolutionEvidence", label: "Evidências temporais (ou por que não foi avaliada)", kind: "area", maxLength: 4000, hint: "Ex.: abertura passou de 0,3 para 0,8 mm desde a campanha anterior; relato do síndico; fotos de 2024." },
        ], vals(["evolution", "previousOccurrenceId", "evolutionEvidence"]), put, "Evolução salva.")}>Editar</button>}</div>
        <dl className="kv">
          <dt>Evolução</dt><dd>{f.evolution ? <b>{evolutionLabels[f.evolution as keyof typeof evolutionLabels]}</b> : <span className="muted">Não registrada</span>}{f.evolutionEvidence && <div className="prewrap">{str(f.evolutionEvidence)}</div>}</dd>
          <dt>Histórico</dt><dd>{data.previousOccurrence ? <div>Anterior: {rel(data.previousOccurrence)} ({data.previousOccurrence.record.campaign.code})</div> : null}
            {data.laterOccurrences.map((o) => <div key={o.id}>Posterior: {rel(o)} ({o.record.campaign.code})</div>)}
            {!data.previousOccurrence && !data.laterOccurrences.length && <span className="muted">{data.previousCandidates.length ? `${data.previousCandidates.length} ocorrência(s) deste componente em outras campanhas` : "Sem ocorrências deste componente em outras campanhas"}</span>}</dd>
        </dl>
      </section>

      <section className="panel"><h2>Evidências (RF-064)</h2>
        <p className="muted" style={{ marginTop: 0 }}>Fotos, medidas e áudios do mesmo componente nesta campanha, e documentos do empreendimento. Marque os que sustentam esta ocorrência.</p>
        <h3 style={{ marginTop: 10 }}>Fotos</h3>
        {!data.evidence.photos.length ? <p className="muted">Nenhuma foto do componente nesta campanha.</p> : <div className="photogrid">{data.evidence.photos.map((p) => (
          <figure key={p.id} style={{ outline: p.linked ? "3px solid var(--ok)" : undefined }}>
            <a href={p.annotationUrl ?? p.url} target="_blank" rel="noreferrer"><img src={p.annotationUrl ?? p.url} alt={p.caption ?? "Foto"} loading="lazy" /></a>
            <figcaption>{p.caption ?? <span className="muted">Sem legenda</span>}<div className="who">{p.by} · {fdt(p.at)}</div>
              {p.linked ? <><span className="badge badge-ok">Evidência</span> {w && <button className="linkbtn" disabled={busy} onClick={() => link("photo", p.id, false)}>desvincular</button>}</>
                : p.otherOccurrence ? <span className="sub muted">de outra ocorrência</span> : w && <button className="btn btn-sm" disabled={busy} onClick={() => link("photo", p.id, true)}>Usar como evidência</button>}
              {p.linked && <div style={{ marginTop: 4 }}><PublicationControl type="PHOTO" id={p.id} compact /></div>}</figcaption>
          </figure>))}</div>}
        <h3 style={{ marginTop: 14 }}>Medidas</h3>
        {!data.evidence.measurements.length ? <p className="muted">Nenhuma medida do componente nesta campanha.</p> : <ul className="rowlist">{data.evidence.measurements.map((m) => (
          <li key={m.id}><span><b>{m.quantity}: {String(m.value).replace(".", ",")} {m.unit}</b> <span className="sub">· {m.method} · {m.locationDetail}{m.instrument ? ` · ${m.instrument.code}` : ""} · {fdt(m.measuredAt)}</span></span>
            <span>{m.linked ? <><span className="badge badge-ok">Evidência</span> {w && <button className="linkbtn" disabled={busy} onClick={() => link("measurement", m.id, false)}>desvincular</button>}</> : m.otherOccurrence ? <span className="sub muted">de outra ocorrência</span> : w && <button className="btn btn-sm" disabled={busy} onClick={() => link("measurement", m.id, true)}>Usar como evidência</button>}</span></li>))}</ul>}
        {data.evidence.audios.length > 0 && <><h3 style={{ marginTop: 14 }}>Áudios</h3><ul className="rowlist">{data.evidence.audios.map((a) => (
          <li key={a.id} style={{ display: "block" }}><audio controls preload="none" src={a.url} style={{ maxWidth: 360, width: "100%" }} /><div className="sub">{a.transcript ?? transcriptLabels[a.transcriptStatus]}</div>
            {a.linked ? <><span className="badge badge-ok">Evidência</span> {w && <button className="linkbtn" onClick={() => link("audio", a.id, false)}>desvincular</button>}</> : !a.otherOccurrence && w && <button className="btn btn-sm" onClick={() => link("audio", a.id, true)}>Usar como evidência</button>}</li>))}</ul></>}
        <div className="sectionhead" style={{ marginTop: 14 }}><h3 style={{ margin: 0 }}>Documentos</h3>{w && <button className="btn btn-sm" onClick={() => open("Vincular documento", [
          { name: "documentId", label: "Documento do empreendimento", kind: "select", required: true, options: (docs.data?.items ?? []).filter((d) => !data.evidence.documents.some((x) => x.id === d.id)).map((d) => [d.id, d.title]) },
          { name: "note", label: "O que o documento mostra", maxLength: 500 },
        ], { documentId: "", note: "" }, (v) => api(`/api/occurrences/${oid}/documents`, { body: v }), "Documento vinculado.")}>Vincular documento</button>}</div>
        {!data.evidence.documents.length ? <p className="muted">Nenhum documento vinculado.</p> : <ul className="rowlist">{data.evidence.documents.map((d) => (
          <li key={d.linkId}><span><Link href={`/empreendimentos/${project.id}/documentos/${d.id}`}>{d.title}</Link> <span className="sub">· {d.type}{d.note ? ` · ${d.note}` : ""}</span></span>
            {w && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/occurrence-documents/${d.linkId}`, { method: "DELETE" }), "Documento desvinculado."); reload(); }}>Remover</button>}</li>))}</ul>}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Investigação complementar (RF-065)</h2>{w && <button className="btn btn-sm" onClick={() => open("Nova investigação complementar", invFields, { kind: "", specialty: "", justification: "", investigationStatus: "NEEDED", referredTo: "", requestedOn: "", dueOn: "", completedOn: "", resultSummary: "", documentId: "" }, (v) => api(`/api/occurrences/${oid}/investigations`, { body: v }), "Investigação registrada.")}>Registrar necessidade</button>}</div>
        {!data.investigations.length ? <p className="muted">Nenhuma avaliação especializada registrada.</p> : <ul className="rowlist">{data.investigations.map((i) => (
          <li key={i.id} style={{ display: "block" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><span><b>{i.kind}</b>{i.specialty && <span className="muted"> · {i.specialty}</span>} <span className={`badge ${investigationBadge[i.investigationStatus]}`}>{investigationStatusLabels[i.investigationStatus]}</span></span>
              {w && <button className="btn btn-quiet btn-sm" onClick={() => open("Investigação complementar", invFields, { kind: i.kind, specialty: str(i.specialty), justification: i.justification, investigationStatus: i.investigationStatus, referredTo: str(i.referredTo), requestedOn: str(i.requestedOn), dueOn: str(i.dueOn), completedOn: str(i.completedOn), resultSummary: str(i.resultSummary), documentId: str(i.document?.id) }, (v, id) => api(`/api/occurrence-investigations/${id}`, { method: "PUT", body: v }), "Investigação atualizada.", i.id)}>Atualizar</button>}</div>
            <div className="prewrap">{i.justification}</div>
            <div className="sub">{[i.referredTo && `Encaminhada para ${i.referredTo}`, i.requestedOn && `em ${fdate(i.requestedOn)}`, i.dueOn && `prazo ${fdate(i.dueOn)}`, i.completedOn && `concluída em ${fdate(i.completedOn)}`].filter(Boolean).join(" · ")}</div>
            {i.resultSummary && <div className="prewrap"><b>Resultado:</b> {i.resultSummary}</div>}{i.document && <div className="sub">Documento: <Link href={`/empreendimentos/${project.id}/documentos/${i.document.id}`}>{i.document.title}</Link></div>}
            <div className="who">Registrada por {i.createdBy} em {fdt(i.createdAt)} · atualizada por {i.updatedBy} em {fdt(i.updatedAt)}</div>
          </li>))}</ul>}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Diagnóstico e prognóstico (RF-066 a RF-068)</h2>
          {w && !open3 && <button className="btn btn-sm btn-primary" disabled={busy} onClick={async () => { await run(() => api(`/api/occurrences/${oid}/diagnoses`, { body: {} }), approved ? "Nova revisão criada a partir do diagnóstico aprovado." : "Rascunho criado."); reload(); }}>{approved ? "Nova revisão" : "Elaborar diagnóstico"}</button>}</div>
        {!data.diagnoses.length ? <p className="muted">Nenhum diagnóstico. Ele é escrito por um técnico e só vale depois de aprovado por um revisor técnico com registro profissional.</p> : data.diagnoses.map((d) => {
          const canReview = me.technicalReviewer && d.diagnosisStatus === "IN_REVIEW" && d.submittedById !== me.id;
          return (
            <article key={d.id} className="panel" style={{ marginTop: 10, opacity: d.diagnosisStatus === "SUPERSEDED" ? 0.6 : 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span><b>Revisão {d.revision}</b> <span className={`badge ${diagnosisStatusBadge[d.diagnosisStatus]}`}>{diagnosisStatusLabels[d.diagnosisStatus]}</span> {d.outcome && <span className="badge badge-plain">{diagnosisOutcomeLabels[d.outcome]}</span>}</span>
                <span className="actions">
                  {w && ["DRAFT", "RETURNED"].includes(d.diagnosisStatus) && <>
                    <button className="btn btn-sm" onClick={() => open(`Diagnóstico — revisão ${d.revision}`, diagFields, diagVals(d), (v, id) => api(`/api/diagnoses/${id}`, { method: "PUT", body: v }), "Rascunho salvo.", d.id)}>Editar</button>
                    <button className="btn btn-sm btn-primary" disabled={busy} onClick={async () => { const r = await confirm({ title: "Enviar para validação?", confirmLabel: "Enviar", message: "Depois de enviado, o diagnóstico não pode ser alterado até ser aprovado ou devolvido por um revisor técnico." }); if (!r.ok) return; await run(() => api(`/api/diagnoses/${d.id}/submit`, { method: "POST" }), "Enviado para validação."); reload(); }}>Enviar para validação</button></>}
                  {canReview && <>
                    <button className="btn btn-sm" disabled={busy} onClick={async () => { const r = await confirm({ title: "Devolver para ajuste?", confirmLabel: "Devolver", reasonLabel: "O que precisa ser ajustado", message: "O autor poderá editar e enviar de novo." }); if (!r.ok) return; await run(() => api(`/api/diagnoses/${d.id}/review`, { body: { decision: "RETURNED", comments: r.reason } }), "Devolvido."); reload(); }}>Devolver</button>
                    <button className="btn btn-sm btn-primary" disabled={busy} onClick={async () => { const r = await confirm({ title: "Aprovar o diagnóstico?", confirmLabel: "Aprovar", message: "A aprovação fica registrada com o seu nome e registro profissional. O diagnóstico aprovado não muda mais; correções viram nova revisão." }); if (!r.ok) return; await run(() => api(`/api/diagnoses/${d.id}/review`, { body: { decision: "APPROVED" } }), "Diagnóstico aprovado."); reload(); }}>Aprovar</button></>}
                </span>
              </div>
              {d.diagnosisStatus === "IN_REVIEW" && !canReview && <p className="hint">{!me.technicalReviewer ? "Aguardando um revisor técnico." : "Você enviou este diagnóstico: outro revisor técnico precisa validá-lo."}</p>}
              <dl className="kv" style={{ marginTop: 8 }}>
                <dt>Conclusão</dt><dd>{show(d.conclusion)}</dd>
                <dt>Fundamentação</dt><dd>{show(d.basis)}</dd>
                {d.outcome === "INCONCLUSIVE" && <><dt>Por que é inconclusivo</dt><dd>{show(d.inconclusiveReason)}</dd></>}
                <dt>Limitações</dt><dd>{show(d.limitations)}</dd>
                {d.causeSnapshot && <><dt>Causa e mecanismo considerados</dt><dd>{d.causeSnapshot.causeStatus ? causeStatusLabels[d.causeSnapshot.causeStatus as keyof typeof causeStatusLabels] : "—"}{d.causeSnapshot.causeDescription && `: ${d.causeSnapshot.causeDescription}`}{d.causeSnapshot.mechanismDescription && <div className="sub">Mecanismo: {d.causeSnapshot.mechanismDescription}</div>}<div className="hint">Gravado no envio para validação.</div></dd></>}
                {d.evidenceSnapshot && <><dt>Evidências consideradas</dt><dd>{[...d.evidenceSnapshot.photos.map((x) => `Foto: ${x.label}`), ...d.evidenceSnapshot.measurements.map((x) => `Medida: ${x.label}`), ...d.evidenceSnapshot.documents.map((x) => `Documento: ${x.label}`)].map((t, i) => <div key={i}>{t}</div>)}{!d.evidenceSnapshot.photos.length && !d.evidenceSnapshot.measurements.length && !d.evidenceSnapshot.documents.length && <span className="muted">Nenhuma</span>}</dd></>}
                <dt>Prognóstico</dt><dd>{d.prognosisEvolution || d.prognosisConsequences ? <>{d.prognosisEvolution && <div><b>Evolução provável:</b> {d.prognosisEvolution}</div>}{d.prognosisConsequences && <div><b>Consequências:</b> {d.prognosisConsequences}</div>}{d.prognosisBasis && <div><b>Fundamentação:</b> {d.prognosisBasis}</div>}</> : <span className="muted">Não registrado</span>}</dd>
                <dt>Autoria</dt><dd className="who">Elaborado por {d.author} em {fdt(d.createdAt)}{d.submittedAt && ` · enviado por ${d.submittedBy} em ${fdt(d.submittedAt)}`}{d.approvedAt && ` · aprovado por ${d.approvedBy} (${d.approverRegistry}) em ${fdt(d.approvedAt)}`}</dd>
              </dl>
              <ScenarioList diagnosisId={d.id} items={d.scenarios} editable={w && ["DRAFT", "RETURNED"].includes(d.diagnosisStatus)} reload={reload} />
              {d.reviews.length > 0 && <><h3>Revisões</h3><ul className="rowlist">{d.reviews.map((r) => <li key={r.id} style={{ display: "block" }}><span className={`badge ${r.decision === "APPROVED" ? "badge-ok" : "badge-warn"}`}>{r.decision === "APPROVED" ? "Aprovado" : "Devolvido"}</span> por {r.reviewer} ({r.registry}) em {fdt(r.at)}{r.comments && <div className="prewrap">{r.comments}</div>}</li>)}</ul></>}
            </article>);
        })}
      </section>

      <RecommendationsSection occurrenceId={oid} items={data.recommendations} writable={w} reload={reload} />
      <OccurrenceActions projectId={project.id} occurrenceId={oid} />
      <CommentsPanel type="OCCURRENCE" id={oid} title="Comentários do portal do cliente" canPost={w} />
      <HistoryPanel occurrenceId={oid} />

      {modal && <FormModal title={modal.title} fields={modal.fields} state={modal.state} okMsg={modal.ok} wide
        onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); }}
        submit={(v, id) => {
          const body: Record<string, unknown> = { ...v };
          if ("extentValue" in body) body.extentValue = String(body.extentValue ?? "").replace(",", ".");
          return modal.submit(body as Record<string, string | boolean | string[]>, id);
        }} />}
    </div>
  );
}
