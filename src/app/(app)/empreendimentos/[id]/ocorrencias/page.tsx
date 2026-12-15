"use client";
import Link from "next/link";
import { OccurrenceCharts } from "@/components/project-charts";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { FormModal, type FormState } from "@/components/FormModal";
import { fdt } from "@/components/field-ui";
import { Empty, ErrorBox, Loading, SelectField, TextField, useAction, useCan, useConfirm, useDebounced, useFetch } from "@/ui/kit";
import { PriorityBadge, type Prio } from "@/components/PriorityPanels";
import { fdate } from "@/components/doc-ui";
import { causeStatusLabels, diagnosisOutcomeLabels, diagnosisStatusBadge, diagnosisStatusLabels, ncStatusLabels, riskBadge, riskLevelLabels } from "@/lib/occurrence";

type Row = {
  id: string; publicCode: string; title: string; status: string; campaign: { id: string; code: string; title: string }; component: { id: string; publicCode: string; name: string };
  manifestation: string | null; irregularityType: string | null; classifications: { id: string; name: string; kind: string; level: number | null }[];
  maxRisk: keyof typeof riskLevelLabels | null; causeStatus: keyof typeof causeStatusLabels | null;
  diagnosis: { status: keyof typeof diagnosisStatusLabels; outcome: keyof typeof diagnosisOutcomeLabels | null; pendingRevision: boolean } | null;
  openInvestigations: number; evidence: { photos: number; measurements: number; documents: number };
  system: { id: string; name: string } | null; where: string; currentPriority: Prio | null; priorityDeadline: string | null; immediateRisk: boolean; pendingReasons: string[]; recommendations: number;
};
type Cmp = { a: { code: string; title: string }; b: { code: string; title: string }; totals: { a: number; b: number; linked: number; new: number; notFound: number };
  components: { component: { id: string; publicCode: string; name: string }; pairs: { a: CmpO | null; b: CmpO | null; link: "LINKED" | "NEW" | "NOT_FOUND"; priorityChange: string | null }[] }[] };
type CmpO = { id: string; publicCode: string; title: string; priority: Prio | null; manifestation: string | null; extent: string | null; evolution: string | null; condition: string | null };
const linkLabel = { LINKED: "Persistente (mesma ocorrência)", NEW: "Nova", NOT_FOUND: "Não reencontrada" } as const;
type Nc = {
  id: string; publicCode: string; title: string; description: string; normReference: string | null; ncStatus: keyof typeof ncStatusLabels; resolution: string | null; status: "ACTIVE" | "INACTIVE";
  document: { id: string; title: string } | null; requirement: { id: string; title: string } | null; campaign: { id: string; code: string } | null; normSection: { id: string; label: string } | null;
  documentId: string | null; requirementId: string | null; campaignId: string | null; normSectionId: string | null; createdBy: string | null; createdAt: string;
};
type Norm = { code: string; editions: { edition: string; sections: { id: string; ref: string; title: string }[] }[] };
const s = (x: string | null) => x ?? "";

/** MOD-05: ocorrências de campo do empreendimento (caracterização e diagnóstico) e, separadas, as não conformidades documentais. */
export default function OccurrencesPage() {
  const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const [q, setQ] = useState(""); const dq = useDebounced(q, 300);
  const [campaignId, setCampaignId] = useState(""); const [diagnosis, setDiagnosis] = useState(""); const [risk, setRisk] = useState(""); const [inv, setInv] = useState("");
  const [systemId, setSystemId] = useState(""); const [areaId, setAreaId] = useState(""); const [priority, setPriority] = useState("");
  const [view, setView] = useState<"list" | "pending" | "compare">("list");
  const [ca, setCa] = useState(""); const [cb, setCb] = useState("");
  const campaigns = useFetch<{ id: string; code: string; title: string }[]>(`/api/projects/${project.id}/campaigns`);
  const systems = useFetch<{ systemId: string; name: string; selected: boolean }[]>(`/api/projects/${project.id}/systems`);
  const tree = useFetch<{ buildings: { id: string; name: string; status: string }[]; locations: { id: string; name: string; buildingId: string | null; parentLocationId: string | null; locationType: string; status: string }[] }>(`/api/projects/${project.id}/tree`);
  const { data, error, loading, reload } = useFetch<Row[]>(`/api/projects/${project.id}/occurrences${qs({ q: dq, campaignId, diagnosis, risk, investigation: inv, systemId, areaId, priority, pending: view === "pending" ? "1" : undefined })}`);
  const pendInv = useFetch<{ id: string; kind: string; investigationStatus: string; referredTo: string | null; dueOn: string | null; overdue: boolean; occurrence: { id: string; publicCode: string; title: string } }[]>(view === "pending" ? `/api/projects/${project.id}/pending-investigations` : null);
  const cmp = useFetch<Cmp>(view === "compare" && ca && cb && ca !== cb ? `/api/projects/${project.id}/occurrence-comparison${qs({ a: ca, b: cb })}` : null);
  const risks = useFetch<{ id: string; publicCode: string; title: string; component: { name: string }; deadline: string | null; lastCommunication: { at: string; to: string } | null }[]>(`/api/projects/${project.id}/immediate-risks`);
  const areaOpts: [string, string][] = [
    ...(tree.data?.buildings ?? []).filter((b) => b.status === "ACTIVE").flatMap((b) => [[b.id, b.name] as [string, string], ...(tree.data?.locations ?? []).filter((l) => l.buildingId === b.id && l.locationType === "FLOOR" && l.status === "ACTIVE").map((l) => [l.id, `${b.name} › ${l.name}`] as [string, string])]),
    ...(tree.data?.locations ?? []).filter((l) => !l.buildingId && !l.parentLocationId && l.status === "ACTIVE").map((l) => [l.id, l.name] as [string, string]),
  ];
  const ncs = useFetch<Nc[]>(`/api/projects/${project.id}/nonconformities`);
  const docs = useFetch<{ items: { id: string; title: string }[] }>(`/api/projects/${project.id}/documents`);
  const reqs = useFetch<{ items: { id: string; title: string }[] }>(`/api/projects/${project.id}/document-requirements`);
  const norms = useFetch<Norm[]>("/api/norms?status=ACTIVE");
  const [nc, setNc] = useState<FormState>(undefined);
  const [resolve, setResolve] = useState<FormState>(undefined);
  const sections = (norms.data ?? []).flatMap((n) => n.editions.flatMap((e) => e.sections.map((x) => [x.id, `${n.code}:${e.edition} — ${x.ref} ${x.title}`] as [string, string])));
  const editable = can.write && project.status === "ACTIVE";
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Central de análise técnica: ocorrências de cada campanha com prioridade, caracterização, causa, riscos, evidências, investigação, diagnóstico e recomendações. As não conformidades documentais ficam separadas, mais abaixo.</p>
      {(risks.data ?? []).length > 0 && <div className="alert alert-bad" role="alert"><b>{risks.data!.length} situação(ões) de risco imediato à segurança</b>
        <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{risks.data!.map((r) => <li key={r.id}><Link href={`/empreendimentos/${project.id}/ocorrencias/${r.id}`}><b className="mono">{r.publicCode}</b> {r.title}</Link> · {r.component.name}{r.deadline && ` · tratar até ${fdate(r.deadline)}`} · {r.lastCommunication ? `comunicado a ${r.lastCommunication.to} em ${fdt(r.lastCommunication.at)}` : <b>comunicação ainda não registrada</b>}</li>)}</ul></div>}
      <OccurrenceCharts projectId={project.id} campaigns={campaigns.data ?? []} />
      <div className="tabs" role="tablist" style={{ marginBottom: 0 }}>
        {([["list", "Todas"], ["pending", "Pendências técnicas"], ["compare", "Comparar campanhas"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? "tab active" : "tab"} onClick={() => setView(k)}>{l}</button>)}
      </div>
      {view === "compare" ? <section className="panel">
        <div className="toolbar">
          <SelectField label="Campanha anterior" name="ca" value={ca} onChange={setCa} placeholder="Escolha" options={(campaigns.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`])} />
          <SelectField label="Campanha posterior" name="cb" value={cb} onChange={setCb} placeholder="Escolha" options={(campaigns.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`])} />
        </div>
        {!ca || !cb || ca === cb ? <p className="muted">Escolha duas campanhas diferentes. A comparação usa o vínculo "mesma ocorrência em campanha anterior" feito na ficha.</p> : !cmp.data ? <Loading /> : <>
          <dl className="stats"><div><dt>{cmp.data.a.code}</dt><dd>{cmp.data.totals.a}</dd></div><div><dt>{cmp.data.b.code}</dt><dd>{cmp.data.totals.b}</dd></div><div><dt>Persistentes</dt><dd className="warn">{cmp.data.totals.linked}</dd></div><div><dt>Novas</dt><dd className="bad">{cmp.data.totals.new}</dd></div><div><dt>Não reencontradas</dt><dd className="ok">{cmp.data.totals.notFound}</dd></div></dl>
          <div className="tablewrap" style={{ marginTop: 10 }}><table className="t stack"><thead><tr><th>Componente</th><th>{cmp.data.a.code}</th><th>{cmp.data.b.code}</th><th>Situação</th></tr></thead>
            <tbody>{cmp.data.components.flatMap((c) => c.pairs.map((pr, i) => (
              <tr key={c.component.id + i}><td className="first">{c.component.name}<div className="sub mono">{c.component.publicCode}</div></td>
                <td data-label={cmp.data!.a.code}>{pr.a ? <><Link href={`/empreendimentos/${project.id}/ocorrencias/${pr.a.id}`} className="mono">{pr.a.publicCode}</Link> {pr.a.title} <PriorityBadge p={pr.a.priority} />{pr.a.extent && <div className="sub">Extensão {pr.a.extent.replace(".", ",")}</div>}</> : <span className="muted">—</span>}</td>
                <td data-label={cmp.data!.b.code}>{pr.b ? <><Link href={`/empreendimentos/${project.id}/ocorrencias/${pr.b.id}`} className="mono">{pr.b.publicCode}</Link> {pr.b.title} <PriorityBadge p={pr.b.priority} />{pr.b.extent && <div className="sub">Extensão {pr.b.extent.replace(".", ",")}</div>}</> : <span className="muted">—</span>}</td>
                <td data-label="Situação"><span className={`badge ${pr.link === "NEW" ? "badge-bad" : pr.link === "LINKED" ? "badge-warn" : "badge-ok"}`}>{linkLabel[pr.link]}</span>{pr.priorityChange && <div className="sub">Prioridade {pr.priorityChange}</div>}</td></tr>)))}</tbody></table></div></>}
      </section> : <>
      <div className="toolbar">
        <TextField label="Buscar" name="q" value={q} onChange={setQ} placeholder="OCR-…, título, componente" />
        <SelectField label="Campanha" name="campaignId" value={campaignId} onChange={setCampaignId} placeholder="Todas" options={(campaigns.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`])} />
        <SelectField label="Diagnóstico" name="diagnosis" value={diagnosis} onChange={setDiagnosis} placeholder="Todos" options={[["NONE", "Sem diagnóstico"], ["DRAFT", "Rascunho"], ["IN_REVIEW", "Em validação"], ["RETURNED", "Devolvido"], ["APPROVED", "Aprovado"]]} />
        <SelectField label="Risco" name="risk" value={risk} onChange={setRisk} placeholder="Todos" options={[["HIGH", "Alto"], ["MEDIUM", "Médio ou alto"]]} />
        <SelectField label="Investigação" name="inv" value={inv} onChange={setInv} placeholder="Todas" options={[["OPEN", "Com investigação pendente"]]} />
        <SelectField label="Sistema" name="systemId" value={systemId} onChange={setSystemId} placeholder="Todos" options={(systems.data ?? []).filter((x) => x.selected).map((x) => [x.systemId, x.name])} />
        <SelectField label="Localização" name="areaId" value={areaId} onChange={setAreaId} placeholder="Todas" options={areaOpts} />
        <SelectField label="Prioridade" name="priority" value={priority} onChange={setPriority} placeholder="Todas" options={[["P1", "P1"], ["P2", "P2"], ["P3", "P3"], ["NONE", "Sem prioridade validada"]]} />
      </div>
      {view === "pending" && pendInv.data && pendInv.data.length > 0 && <section className="panel"><h2>Investigações pendentes ({pendInv.data.length})</h2>
        <ul className="rowlist">{pendInv.data.map((i) => <li key={i.id}><span><Link href={`/empreendimentos/${project.id}/ocorrencias/${i.occurrence.id}`} className="mono">{i.occurrence.publicCode}</Link> {i.kind}{i.referredTo && ` · ${i.referredTo}`}</span><span>{i.dueOn ? <span className={`badge ${i.overdue ? "badge-bad" : "badge-plain"}`}>{i.overdue ? "atrasada" : "prazo"} {fdate(i.dueOn)}</span> : <span className="muted">sem prazo</span>}</span></li>)}</ul></section>}
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? (
        <Empty title="Nenhuma ocorrência">As ocorrências são registradas no app de campo, dentro de uma campanha.</Empty>
      ) : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Ocorrência</th><th>Componente / local</th><th>Prioridade</th><th>Manifestação / tipo</th><th>Risco</th><th>Causa</th><th>Diagnóstico</th><th>{view === "pending" ? "Falta" : "Evidências"}</th></tr></thead>
          <tbody>{data.map((o) => (
            <tr key={o.id}>
              <td className="first"><Link href={`/empreendimentos/${project.id}/ocorrencias/${o.id}`}><b className="mono">{o.publicCode}</b></Link> <b>{o.title}</b><div className="sub">{o.campaign.code}{o.openInvestigations ? ` · ${o.openInvestigations} investigação(ões) pendente(s)` : ""}</div></td>
              <td data-label="Componente / local">{o.component.name}<div className="sub">{o.where} · {o.system?.name}</div></td>
              <td data-label="Prioridade"><PriorityBadge p={o.currentPriority} />{o.immediateRisk && <span className="badge badge-bad" style={{ marginLeft: 4 }}>imediato</span>}{o.priorityDeadline && <div className="sub">até {fdate(o.priorityDeadline)}</div>}</td>
              <td data-label="Manifestação / tipo">{o.manifestation ?? <span className="muted">—</span>}{o.irregularityType && <div className="sub">{o.irregularityType}</div>}</td>
              <td data-label="Risco">{o.maxRisk ? <span className={`badge ${riskBadge[o.maxRisk]}`}>{riskLevelLabels[o.maxRisk]}</span> : <span className="muted">Não avaliado</span>}</td>
              <td data-label="Causa">{o.causeStatus ? causeStatusLabels[o.causeStatus] : <span className="muted">Não registrada</span>}</td>
              <td data-label="Diagnóstico">{o.diagnosis ? <><span className={`badge ${diagnosisStatusBadge[o.diagnosis.status]}`}>{diagnosisStatusLabels[o.diagnosis.status]}</span>{o.diagnosis.outcome && <div className="sub">{diagnosisOutcomeLabels[o.diagnosis.outcome]}</div>}{o.diagnosis.pendingRevision && <div className="sub">nova revisão em andamento</div>}</> : <span className="muted">—</span>}</td>
              <td data-label={view === "pending" ? "Falta" : "Evidências"}>{view === "pending" ? <span className="sub">{o.pendingReasons.join("; ")}</span> : <span className="sub">{o.evidence.photos} fotos · {o.evidence.measurements} medidas · {o.evidence.documents} doc. · {o.recommendations} rec.</span>}</td>
            </tr>))}</tbody>
        </table></div>)}
      </>}

      <section className="panel">
        <div className="sectionhead"><h2>Não conformidades documentais</h2>
          {editable && <button className="btn btn-sm btn-primary" onClick={() => setNc({ values: { title: "", description: "", documentId: "", requirementId: "", campaignId: "", normSectionId: "", normReference: "" } })}>Nova não conformidade</button>}</div>
        <p className="muted" style={{ marginTop: 0 }}>Irregularidades nos documentos (projeto ausente, ART faltando, manual desatualizado…). Ficam separadas das ocorrências observadas em campo.</p>
        {!ncs.data ? <Loading /> : !ncs.data.length ? <p className="muted">Nenhuma registrada.</p> : (
          <ul className="rowlist">{ncs.data.map((n) => (
            <li key={n.id} style={{ display: "block" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span><b className="mono">{n.publicCode}</b> <b>{n.title}</b> <span className={`badge ${n.ncStatus === "OPEN" ? "badge-warn" : "badge-ok"}`}>{ncStatusLabels[n.ncStatus]}</span></span>
                {editable && <span className="actions">
                  <button className="btn btn-quiet btn-sm" onClick={() => setNc({ id: n.id, values: { title: n.title, description: n.description, documentId: s(n.documentId), requirementId: s(n.requirementId), campaignId: s(n.campaignId), normSectionId: s(n.normSectionId), normReference: s(n.normReference) } })}>Editar</button>
                  {n.ncStatus === "OPEN" ? <button className="btn btn-quiet btn-sm" onClick={() => setResolve({ id: n.id, values: { resolution: "" } })}>Resolver</button>
                    : <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/nonconformities/${n.id}/reopen`, { method: "POST" }), "Reaberta."); ncs.reload(); }}>Reabrir</button>}
                  <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { const r = await confirm({ title: "Desativar esta não conformidade?", confirmLabel: "Desativar", danger: true, message: "Ela sai da lista, mas continua guardada." }); if (!r.ok) return; await run(() => api(`/api/nonconformities/${n.id}/deactivate`, { method: "POST" }), "Desativada."); ncs.reload(); }}>Desativar</button>
                </span>}
              </div>
              <div className="prewrap">{n.description}</div>
              <div className="sub">{[n.document && `Documento: ${n.document.title}`, n.requirement && `Checklist: ${n.requirement.title}`, n.campaign && `Campanha ${n.campaign.code}`, n.normSection?.label, n.normReference].filter(Boolean).join(" · ")}</div>
              {n.resolution && <div className="sub"><b>Resolução:</b> {n.resolution}</div>}
              <div className="who">Registrada por {n.createdBy ?? "—"} em {fdt(n.createdAt)}</div>
            </li>))}</ul>)}
      </section>

      <FormModal title={nc?.id ? "Editar não conformidade documental" : "Nova não conformidade documental"} state={nc} okMsg="Não conformidade salva." wide
        fields={[
          { name: "title", label: "Título", required: true, maxLength: 200 },
          { name: "description", label: "Descrição", kind: "area", required: true, maxLength: 4000 },
          { name: "documentId", label: "Documento", kind: "select", options: (docs.data?.items ?? []).map((d) => [d.id, d.title]), span: 6, hint: "Informe o documento ou o item do checklist." },
          { name: "requirementId", label: "Item do checklist", kind: "select", options: (reqs.data?.items ?? []).map((d) => [d.id, d.title]), span: 6 },
          { name: "campaignId", label: "Campanha", kind: "select", options: (campaigns.data ?? []).map((c) => [c.id, `${c.code} ${c.title}`]), span: 6 },
          { name: "normSectionId", label: "Seção normativa", kind: "select", options: sections, span: 6 },
          { name: "normReference", label: "Referência normativa (texto)", maxLength: 500 },
        ]}
        onClose={() => setNc(undefined)} onSaved={() => { setNc(undefined); ncs.reload(); }}
        submit={(v, id) => (id ? api(`/api/nonconformities/${id}`, { method: "PUT", body: v }) : api(`/api/projects/${project.id}/nonconformities`, { body: v }))} />
      <FormModal title="Resolver não conformidade" state={resolve} okMsg="Não conformidade resolvida."
        fields={[{ name: "resolution", label: "Como foi resolvida", kind: "area", required: true, maxLength: 4000 }]}
        onClose={() => setResolve(undefined)} onSaved={() => { setResolve(undefined); ncs.reload(); }}
        submit={(v, id) => api(`/api/nonconformities/${id}/resolve`, { body: v })} />
    </div>
  );
}
