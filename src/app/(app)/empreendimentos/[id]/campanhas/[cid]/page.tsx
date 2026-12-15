"use client";
import Link from "next/link";
import { use, useState } from "react";
import { api, qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { CampaignModal, type CampaignEdit } from "@/components/CampaignModal";
import { CoverageBar, fdt } from "@/components/field-ui";
import { fdate } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, SelectField, TextField, opts, useAction, useCan, useConfirm, useDebounced, useFetch } from "@/ui/kit";
import {
  campaignRoleLabels, campaignStatusBadge, campaignStatusLabels, conditionBadge, conditionLabels, coverageBadge, coverageLabels, recordFieldLabels, weatherLabels,
  type CampaignStatusT, type Condition, type Coverage,
} from "@/lib/field";

type Item = { recordId: string; publicCode: string; name: string; where: string };
type Detail = Omit<CampaignEdit, "members" | "scopeAreas" | "scopeSystems"> & {
  code: string; projectId: string; campaignStatus: CampaignStatusT; startedAt: string | null; finishedAt: string | null; cancelReason: string | null; routeGeneratedAt: string | null;
  createdBy: string | null; createdAt: string; members: { userId: string; name: string; role: keyof typeof campaignRoleLabels }[];
  scopeAreas: { buildingId: string | null; locationId: string | null; name: string }[]; scopeSystems: { id: string; code: string; name: string }[];
  environment: { id: string; observedAt: string; weather: keyof typeof weatherLabels; temperatureC: number | null; humidityPct: number | null; recentRain: boolean | null; notes: string | null; createdBy: string | null }[];
  openConflicts: number; route: { toAdd: number; toRemove: number }; canField: boolean;
  summary: {
    total: number; outOfScope: number; done: number; byCoverage: Record<Coverage, number>; byCondition: Record<string, number>; occurrences: number; photos: number; measurements: number; answersNA: number;
    partial: (Item & { evaluatedParts: string; limitations: string })[]; inaccessible: (Item & { justification: string })[]; notApplicable: (Item & { justification: string })[];
    accessLimitations: { id: string; area: string; justification: string; affected: number; createdBy: string | null; createdAt: string }[];
  };
};
type Rec = { id: string; sequence: number; inScope: boolean; coverage: Coverage; condition: Condition | null; component: { id: string; publicCode: string; name: string }; where: string; system: string | null; type: string | null; answered: number; counts: { occurrences: number; photos: number; measurements: number; audios: number }; updatedBy: string | null; updatedAt: string };
type Conflict = { id: string; entityType: string; entityId: string; entityLabel: string | null; fields: { field: string; server: unknown; client: unknown }[]; submittedBy: string | null; createdAt: string };
type Log = { opId: string; kind: string; result: string; message: string | null; user: string | null; deviceAt: string | null; receivedAt: string };

const entityLabels: Record<string, string> = { record: "Registro do componente", answer: "Resposta de critério", occurrence: "Ocorrência", measurement: "Medida", photo: "Foto", audio: "Áudio", env: "Condição ambiental", limitation: "Limitação de acesso" };
const show = (f: string, v: unknown) => v === null || v === undefined || v === "" ? "(vazio)" : f === "coverage" ? coverageLabels[v as Coverage] ?? String(v) : f === "condition" ? conditionLabels[v as Condition] ?? String(v) : typeof v === "boolean" ? (v ? "Sim" : "Não") : String(v);

export default function CampaignDetailPage({ params }: { params: Promise<{ cid: string }> }) {
  const { cid } = use(params); const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Detail>(`/api/campaigns/${cid}`);
  const [coverage, setCoverage] = useState(""); const [q, setQ] = useState(""); const dq = useDebounced(q, 300); const [scope, setScope] = useState("in");
  const recs = useFetch<Rec[]>(`/api/campaigns/${cid}/records${qs({ coverage, q: dq, scope })}`);
  const conflicts = useFetch<Conflict[]>(`/api/campaigns/${cid}/conflicts`);
  const [showLog, setShowLog] = useState(false);
  const log = useFetch<Log[]>(showLog ? `/api/campaigns/${cid}/sync-log` : null);
  const [edit, setEdit] = useState(false);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const open = data.campaignStatus === "PLANNED" || data.campaignStatus === "IN_PROGRESS";
  const reloadAll = () => { reload(); recs.reload(); conflicts.reload(); };
  const S = data.summary;

  async function status(action: string) {
    let reason: string | undefined;
    if (action === "cancel") { const r = await confirm({ title: "Cancelar a campanha?", danger: true, confirmLabel: "Cancelar campanha", reasonLabel: "Motivo do cancelamento", message: "Os dados já registrados continuam guardados. O app de campo deixa de aceitar novos registros." }); if (!r.ok) return; reason = r.reason; }
    if (action === "complete") { const r = await confirm({ title: "Concluir a campanha?", confirmLabel: "Concluir", message: S.byCoverage.PENDING ? `Ainda há ${S.byCoverage.PENDING} item(ns) pendente(s). Eles constarão como não vistoriados. O app de campo deixa de aceitar registros.` : "O app de campo deixa de aceitar registros." }); if (!r.ok) return; }
    await run(() => api(`/api/campaigns/${cid}/status`, { body: { action, reason } }), "Situação da campanha atualizada."); reload();
  }
  async function genRoute() { await run(() => api<{ total: number; added: number; removed: number; outOfScope: number }>(`/api/campaigns/${cid}/route-items`, { method: "POST" }).then((r) => r), "Roteiro atualizado."); reloadAll(); }
  async function resolve(k: Conflict, choice: "SERVER" | "CLIENT") { await run(() => api(`/api/sync-conflicts/${k.id}/resolve`, { body: { choice } }), "Conflito resolvido."); reloadAll(); }
  const itemList = (title: string, items: (Item & Record<string, unknown>)[], render: (i: Item & Record<string, unknown>) => React.ReactNode) => items.length ? (
    <div><h3>{title} ({items.length})</h3><ul className="rowlist">{items.map((i) => <li key={i.recordId} style={{ display: "block" }}><Link href={`/empreendimentos/${project.id}/campanhas/${cid}/registros/${i.recordId}`}><b>{i.name}</b></Link> <span className="muted mono">{i.publicCode}</span> <span className="muted">· {i.where}</span><div className="sub">{render(i)}</div></li>)}</ul></div>) : null;

  return (
    <div className="stack">
      <nav className="crumbs" aria-label="Voltar"><Link href={`/empreendimentos/${project.id}/campanhas`}>← Campanhas</Link></nav>
      <section className="panel">
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}><h2 style={{ margin: 0 }}>{data.title}</h2>
            <div className="meta"><span className="mono">{data.code}</span><span className={`badge ${campaignStatusBadge[data.campaignStatus]}`}>{campaignStatusLabels[data.campaignStatus]}</span>
              <span>Previsto: {fdate(data.plannedStart)} a {fdate(data.plannedEnd)}</span>{data.startedAt && <span>Iniciada {fdt(data.startedAt)}</span>}{data.finishedAt && <span>Encerrada {fdt(data.finishedAt)}</span>}</div></div>
          <div className="actions">
            {open && data.routeGeneratedAt && data.canField && <a className="btn btn-primary" href={`/campo/${cid}`}>Abrir no app de campo</a>}
            {can.write && open && <button className="btn" onClick={() => setEdit(true)}>Editar</button>}
            {can.write && data.campaignStatus === "PLANNED" && <button className="btn" disabled={busy} onClick={() => status("start")}>Iniciar</button>}
            {can.write && open && <button className="btn" disabled={busy} onClick={() => status("complete")}>Concluir</button>}
            {can.write && open && <button className="btn btn-quiet" disabled={busy} onClick={() => status("cancel")}>Cancelar</button>}
            {can.admin && data.campaignStatus === "COMPLETED" && <button className="btn" disabled={busy} onClick={() => status("reopen")}>Reabrir</button>}
          </div>
        </div>
        {data.cancelReason && <div className="alert alert-info" style={{ marginTop: 10 }}>Cancelada: {data.cancelReason}</div>}
        <dl className="kv" style={{ marginTop: 14 }}>
          <dt>Escopo</dt><dd className="prewrap">{data.scopeDescription}</dd>
          <dt>Áreas</dt><dd>{data.scopeAreas.length ? data.scopeAreas.map((a) => a.name).join("; ") : "Empreendimento inteiro"}</dd>
          <dt>Sistemas</dt><dd>{data.scopeSystems.map((x) => x.name).join(", ")}</dd>
          <dt>Equipe</dt><dd>{data.members.map((m) => `${m.name} (${campaignRoleLabels[m.role].toLowerCase()})`).join(", ")}</dd>
          {data.notes && <><dt>Observações</dt><dd className="prewrap">{data.notes}</dd></>}
          <dt>Criada</dt><dd>por {data.createdBy ?? "—"} em {fdt(data.createdAt)}</dd>
        </dl>
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Roteiro e progresso</h2>
          {can.write && open && <button className="btn btn-sm" disabled={busy} onClick={genRoute}>{data.routeGeneratedAt ? "Atualizar roteiro" : "Gerar roteiro"}</button>}</div>
        {!data.routeGeneratedAt ? <p className="muted">O roteiro ainda não foi gerado. Ele reúne os componentes ativos das áreas e sistemas do escopo, na ordem bloco › pavimento › ambiente › sistema.</p> : <>
          {(data.route.toAdd > 0 || data.route.toRemove > 0) && open && <div className="alert alert-info" style={{ marginBottom: 10 }}>O escopo ou o cadastro mudou: {data.route.toAdd} componente(s) entrariam e {data.route.toRemove} sairiam do roteiro. Use "Atualizar roteiro". Itens com dados nunca são apagados: ficam como "fora do escopo".</div>}
          <CoverageBar by={S.byCoverage} total={S.total} />
          <dl className="stats" style={{ marginTop: 12 }}>
            <div><dt>Itens no roteiro</dt><dd>{S.total}</dd></div>
            <div><dt>Concluídos</dt><dd className="ok">{S.done}</dd></div>
            <div><dt>Ocorrências</dt><dd>{S.occurrences}</dd></div>
            <div><dt>Fotos</dt><dd>{S.photos}</dd></div>
            <div><dt>Medidas</dt><dd>{S.measurements}</dd></div>
            <div><dt>Critérios não aplicáveis</dt><dd>{S.answersNA}</dd></div>
          </dl>
          <div className="covlegend" style={{ marginTop: 10 }}>Condição observada: {(Object.keys(conditionLabels) as Condition[]).map((k) => <span key={k}><span className={`badge ${conditionBadge[k]}`}>{conditionLabels[k]}</span> {S.byCondition[k]}</span>)}<span>Não registrada {S.byCondition.NONE}</span></div>
          {S.outOfScope > 0 && <p className="sub muted" style={{ marginTop: 8 }}>{S.outOfScope} item(ns) com dados ficaram fora do escopo atual.</p>}
        </>}
      </section>

      {(S.accessLimitations.length > 0 || S.partial.length > 0 || S.inaccessible.length > 0 || S.notApplicable.length > 0) && (
        <section className="panel"><h2>Limitações da vistoria</h2>
          <div className="stack">
            {S.accessLimitations.length > 0 && <div><h3>Locais não acessados ({S.accessLimitations.length})</h3><ul className="rowlist">{S.accessLimitations.map((l) => (
              <li key={l.id} style={{ display: "block" }}><b>{l.area}</b> <span className="muted">· {l.affected} componente(s) afetado(s)</span><div className="prewrap">{l.justification}</div><div className="who">Registrado por {l.createdBy ?? "—"} em {fdt(l.createdAt)}</div></li>))}</ul></div>}
            {itemList("Vistoria parcial", S.partial, (i) => <>Avaliado: {String(i.evaluatedParts)} · Não avaliado: {String(i.limitations)}</>)}
            {itemList("Componentes inacessíveis", S.inaccessible, (i) => String(i.justification))}
            {itemList("Não aplicáveis", S.notApplicable, (i) => String(i.justification))}
          </div>
        </section>)}

      {data.openConflicts > 0 && <section className="panel"><h2>Conflitos de sincronização ({data.openConflicts})</h2>
        <p className="muted">O mesmo campo foi alterado no servidor e em um aparelho desde a última cópia. O valor do servidor foi mantido até a decisão.</p>
        <ul className="rowlist">{(conflicts.data ?? []).map((k) => (
          <li key={k.id} style={{ display: "block" }}>
            <b>{entityLabels[k.entityType] ?? k.entityType}</b>{k.entityLabel && <> · {k.entityLabel}</>} <span className="who">enviado por {k.submittedBy ?? "—"} em {fdt(k.createdAt)}</span>
            <table className="t" style={{ margin: "6px 0" }}><thead><tr><th>Campo</th><th>No servidor (mantido)</th><th>Enviado pelo aparelho</th></tr></thead>
              <tbody>{k.fields.map((f) => <tr key={f.field}><td>{recordFieldLabels[f.field] ?? f.field}</td><td>{show(f.field, f.server)}</td><td>{show(f.field, f.client)}</td></tr>)}</tbody></table>
            {data.canField && <div className="actions"><button className="btn btn-sm" disabled={busy} onClick={() => resolve(k, "SERVER")}>Manter o do servidor</button>{open && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => resolve(k, "CLIENT")}>Usar o do aparelho</button>}</div>}
          </li>))}</ul>
      </section>}

      <section className="panel"><h2>Condições ambientais</h2>
        {!data.environment.length ? <p className="muted">Nenhuma registrada. São registradas no app de campo.</p> : (
          <ul className="rowlist">{data.environment.map((e) => (
            <li key={e.id} style={{ display: "block" }}><b>{fdt(e.observedAt)}</b> · {weatherLabels[e.weather]}{e.temperatureC !== null && ` · ${String(e.temperatureC).replace(".", ",")} °C`}{e.humidityPct !== null && ` · UR ${String(e.humidityPct).replace(".", ",")}%`}{e.recentRain && " · choveu recentemente"}
              {e.notes && <div className="prewrap">{e.notes}</div>}<div className="who">por {e.createdBy ?? "—"}</div></li>))}</ul>)}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Itens do roteiro</h2></div>
        <div className="toolbar">
          <TextField label="Buscar" name="q" value={q} onChange={setQ} placeholder="Nome, ID ou plaqueta" />
          <SelectField label="Cobertura" name="coverage" value={coverage} onChange={setCoverage} options={opts(coverageLabels)} placeholder="Todas" />
          <SelectField label="Escopo" name="scope" value={scope} onChange={setScope} options={[["in", "No escopo"], ["out", "Fora do escopo"], ["all", "Todos"]]} />
        </div>
        {recs.error ? <ErrorBox error={recs.error} onRetry={recs.reload} /> : !recs.data ? <Loading /> : !recs.data.length ? <Empty title="Nenhum item">{data.routeGeneratedAt ? "Nenhum item com esses filtros." : "Gere o roteiro."}</Empty> : (
          <div className="tablewrap"><table className="t stack">
            <thead><tr><th>#</th><th>Componente</th><th>Local › sistema</th><th>Cobertura</th><th>Condição</th><th>Registros</th><th>Última alteração</th></tr></thead>
            <tbody>{recs.data.map((r) => (
              <tr key={r.id} style={r.inScope ? undefined : { opacity: 0.65 }}>
                <td data-label="#" className="mono">{r.sequence}</td>
                <td className="first"><Link href={`/empreendimentos/${project.id}/campanhas/${cid}/registros/${r.id}`}><b>{r.component.name}</b></Link><div className="sub mono">{r.component.publicCode}{!r.inScope && " · fora do escopo"}</div></td>
                <td data-label="Local › sistema">{r.where}<div className="sub">{r.system} › {r.type}</div></td>
                <td data-label="Cobertura"><span className={`badge ${coverageBadge[r.coverage]}`}>{coverageLabels[r.coverage]}</span></td>
                <td data-label="Condição">{r.condition ? <span className={`badge ${conditionBadge[r.condition]}`}>{conditionLabels[r.condition]}</span> : <span className="muted">—</span>}</td>
                <td data-label="Registros"><span className="sub">{r.answered} resp. · {r.counts.occurrences} ocorr. · {r.counts.photos} fotos · {r.counts.measurements} medidas{r.counts.audios ? ` · ${r.counts.audios} áudios` : ""}</span></td>
                <td data-label="Última alteração">{r.updatedBy ? <span className="sub">{r.updatedBy}<br />{fdt(r.updatedAt)}</span> : <span className="muted">—</span>}</td>
              </tr>))}</tbody>
          </table></div>)}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2>Registro de sincronização</h2><button className="btn btn-sm" onClick={() => setShowLog((x) => !x)}>{showLog ? "Ocultar" : "Mostrar as 100 últimas"}</button></div>
        {showLog && (!log.data ? <Loading /> : !log.data.length ? <p className="muted">Nada recebido ainda.</p> : (
          <div className="tablewrap"><table className="t stack">
            <thead><tr><th>Recebido</th><th>Operação</th><th>Resultado</th><th>Usuário</th><th>Hora no aparelho</th></tr></thead>
            <tbody>{log.data.map((o) => <tr key={o.opId}><td className="first">{fdt(o.receivedAt)}</td><td data-label="Operação" className="mono">{o.kind}</td>
              <td data-label="Resultado"><span className={`badge ${o.result === "APPLIED" ? "badge-ok" : o.result === "CONFLICT" ? "badge-warn" : "badge-bad"}`}>{o.result === "APPLIED" ? "Aplicada" : o.result === "CONFLICT" ? "Conflito" : "Recusada"}</span>{o.message && <div className="sub">{o.message}</div>}</td>
              <td data-label="Usuário">{o.user}</td><td data-label="Hora no aparelho">{fdt(o.deviceAt)}</td></tr>)}</tbody>
          </table></div>))}
      </section>

      <CampaignModal projectId={project.id} open={edit} edit={data} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reloadAll(); }} />
    </div>
  );
}
