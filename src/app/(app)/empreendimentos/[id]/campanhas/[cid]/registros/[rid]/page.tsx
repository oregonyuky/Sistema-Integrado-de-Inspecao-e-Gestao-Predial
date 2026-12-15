"use client";
import Link from "next/link";
import { use } from "react";
import { useProject } from "@/components/ProjectContext";
import { Who, fdt } from "@/components/field-ui";
import { ErrorBox, Loading, useFetch } from "@/ui/kit";
import { conditionBadge, conditionLabels, coverageBadge, coverageLabels, transcriptLabels, type Condition, type Coverage } from "@/lib/field";

type W = { by: string | null; at: string; deviceAt?: string | null };
type Detail = {
  id: string; campaign: { id: string; code: string; title: string; status: string }; component: { id: string; publicCode: string; name: string; tag: string | null };
  path: { area: string | null; floor: string | null; room: string | null; system: string | null; type: string | null };
  inScope: boolean; coverage: Coverage; coverageJustification: string | null; evaluatedParts: string | null; coverageLimitations: string | null; fromAccessLimitation: boolean;
  condition: Condition | null; conditionNotes: string | null; created: W; updated: W;
  answers: { id: string; code: string; label: string; own: boolean; value: unknown; notApplicable: boolean; naJustification: string | null; notes: string | null; updated: W }[];
  occurrences: { id: string; publicCode: string; manifestationText: string | null; title: string; description: string | null; locationDetail: string | null; manifestation: { name: string } | null; status: string; latitude: number | null; longitude: number | null; gpsAccuracyM: number | null; created: W; updated: W }[];
  measurements: { id: string; occurrenceId: string | null; quantity: string; value: number; unit: string; method: string; locationDetail: string; instrument: { code: string; name: string } | null; measuredAt: string; notes: string | null; status: string; created: W }[];
  photos: { id: string; occurrenceId: string | null; caption: string | null; fileName: string; status: string; latitude: number | null; longitude: number | null; url: string; annotation: { url: string; created: W } | null; created: W }[];
  audios: { id: string; occurrenceId: string | null; durationSec: number | null; transcript: string | null; transcriptStatus: keyof typeof transcriptLabels; status: string; reviewedBy: string | null; reviewedAt: string | null; url: string; created: W }[];
};
const val = (v: unknown) => v === "PASS" ? "Conforme" : v === "FAIL" ? "Não conforme" : typeof v === "boolean" ? (v ? "Sim" : "Não") : v === null || v === undefined ? "—" : String(v).replace(".", ",");
const geo = (lat: number | null, lng: number | null, acc?: number | null) => lat === null || lng === null ? null : <span className="sub">GPS {lat.toFixed(6)}, {lng.toFixed(6)}{acc ? ` (±${Math.round(acc)} m)` : ""}</span>;

/** Registro de inspeção do componente na campanha (consulta). Os dados são lançados no app de campo. */
export default function RecordPage({ params }: { params: Promise<{ cid: string; rid: string }> }) {
  const { cid, rid } = use(params); const { project } = useProject();
  const { data, error, loading, reload } = useFetch<Detail>(`/api/inspection-records/${rid}`);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const occName = (id: string | null) => (id ? data.occurrences.find((o) => o.id === id)?.title : null);
  return (
    <div className="stack">
      <nav className="crumbs" aria-label="Voltar"><Link href={`/empreendimentos/${project.id}/campanhas/${cid}`}>← {data.campaign.title}</Link></nav>
      <section className="panel">
        <h2 style={{ margin: 0 }}>{data.component.name}</h2>
        <div className="meta"><Link className="mono" href={`/empreendimentos/${project.id}/componentes/${data.component.id}`}>{data.component.publicCode}</Link>{data.component.tag && <span>Plaqueta {data.component.tag}</span>}
          <span>{[data.path.area, data.path.floor, data.path.room].filter(Boolean).join(" › ") || "Sem local"}</span><span>{data.path.system} › {data.path.type}</span>{!data.inScope && <span className="badge badge-off">fora do escopo</span>}</div>
        <dl className="kv" style={{ marginTop: 14 }}>
          <dt>Cobertura da vistoria</dt><dd><span className={`badge ${coverageBadge[data.coverage]}`}>{coverageLabels[data.coverage]}</span>{data.fromAccessLimitation && <span className="sub"> (local marcado como não acessado)</span>}
            {data.coverageJustification && <div className="prewrap">{data.coverageJustification}</div>}
            {data.coverage === "PARTIAL" && <div><b>Avaliado:</b> {data.evaluatedParts}<br /><b>Não avaliado:</b> {data.coverageLimitations}</div>}</dd>
          <dt>Condição observada</dt><dd>{data.condition ? <span className={`badge ${conditionBadge[data.condition]}`}>{conditionLabels[data.condition]}</span> : <span className="muted">Não registrada</span>}{data.conditionNotes && <div className="prewrap">{data.conditionNotes}</div>}</dd>
          <dt>Autoria</dt><dd><Who label="Criado" w={data.created} /><br /><Who label="Alterado" w={data.updated} /></dd>
        </dl>
      </section>
      <section className="panel"><h2>Checklist ({data.answers.length})</h2>
        {!data.answers.length ? <p className="muted">Nenhum critério respondido.</p> : (
          <div className="tablewrap"><table className="t stack"><thead><tr><th>Critério</th><th>Resposta</th><th>Observação</th><th>Autor</th></tr></thead>
            <tbody>{data.answers.map((a) => (
              <tr key={a.id}><td className="first"><b>{a.label}</b><div className="sub mono">{a.code}{a.own && " · próprio do componente"}</div></td>
                <td data-label="Resposta">{a.notApplicable ? <><span className="badge badge-info">Não se aplica</span><div className="sub">{a.naJustification}</div></> : val(a.value)}</td>
                <td data-label="Observação">{a.notes ?? <span className="muted">—</span>}</td><td data-label="Autor"><Who label="Respondido" w={a.updated} /></td></tr>))}</tbody></table></div>)}
      </section>
      <section className="panel"><h2>Ocorrências ({data.occurrences.filter((o) => o.status === "ACTIVE").length})</h2>
        <p className="hint" style={{ marginTop: 0 }}>Abra a ocorrência pelo código para caracterizar, ligar evidências e elaborar o diagnóstico.</p>
        {!data.occurrences.length ? <p className="muted">Nenhuma ocorrência.</p> : <ul className="rowlist">{data.occurrences.map((o) => (
          <li key={o.id} style={{ display: "block", opacity: o.status === "ACTIVE" ? 1 : 0.6 }}><Link href={`/empreendimentos/${project.id}/ocorrencias/${o.id}`} className="mono">{o.publicCode}</Link> <b>{o.title}</b>{(o.manifestation || o.manifestationText) && <span className="badge badge-plain" style={{ marginLeft: 6 }}>{o.manifestation?.name ?? o.manifestationText}</span>}{o.status !== "ACTIVE" && <span className="badge badge-off" style={{ marginLeft: 6 }}>removida</span>}
            {o.locationDetail && <div className="sub">Local: {o.locationDetail}</div>}{o.description && <div className="prewrap">{o.description}</div>}{geo(o.latitude, o.longitude, o.gpsAccuracyM)}
            <div><Who label="Registrada" w={o.created} /></div></li>))}</ul>}
      </section>
      <section className="panel"><h2>Fotos ({data.photos.filter((p) => p.status === "ACTIVE").length})</h2>
        {!data.photos.length ? <p className="muted">Nenhuma foto.</p> : <div className="photogrid">{data.photos.map((p) => (
          <figure key={p.id} style={{ opacity: p.status === "ACTIVE" ? 1 : 0.6 }}>
            <a href={p.annotation?.url ?? p.url} target="_blank" rel="noreferrer"><img src={p.annotation?.url ?? p.url} alt={p.caption ?? p.fileName} loading="lazy" /></a>
            <figcaption>{p.caption ?? <span className="muted">Sem legenda</span>}{occName(p.occurrenceId) && <div className="sub">Ocorrência: {occName(p.occurrenceId)}</div>}
              {p.annotation && <div className="sub">Com marcações · <a href={p.url} target="_blank" rel="noreferrer">ver original intacto</a></div>}
              {geo(p.latitude, p.longitude)}<div><Who label="Foto" w={p.created} /></div></figcaption>
          </figure>))}</div>}
      </section>
      <section className="panel"><h2>Medidas ({data.measurements.filter((m) => m.status === "ACTIVE").length})</h2>
        {!data.measurements.length ? <p className="muted">Nenhuma medida.</p> : (
          <div className="tablewrap"><table className="t stack"><thead><tr><th>Grandeza</th><th>Valor</th><th>Método</th><th>Local da medição</th><th>Instrumento</th><th>Quando</th></tr></thead>
            <tbody>{data.measurements.map((m) => (
              <tr key={m.id} style={m.status === "ACTIVE" ? undefined : { opacity: 0.6 }}><td className="first"><b>{m.quantity}</b>{occName(m.occurrenceId) && <div className="sub">Ocorrência: {occName(m.occurrenceId)}</div>}</td>
                <td data-label="Valor" className="mono">{String(m.value).replace(".", ",")} {m.unit}</td><td data-label="Método">{m.method}</td><td data-label="Local">{m.locationDetail}</td>
                <td data-label="Instrumento">{m.instrument ? `${m.instrument.code} — ${m.instrument.name}` : <span className="muted">—</span>}</td>
                <td data-label="Quando">{fdt(m.measuredAt)}<div><Who label="Registrada" w={m.created} /></div></td></tr>))}</tbody></table></div>)}
      </section>
      <section className="panel"><h2>Áudios ({data.audios.filter((a) => a.status === "ACTIVE").length})</h2>
        {!data.audios.length ? <p className="muted">Nenhum áudio.</p> : <ul className="rowlist">{data.audios.map((a) => (
          <li key={a.id} style={{ display: "block" }}><audio controls preload="none" src={a.url} style={{ width: "100%", maxWidth: 420 }} />
            <div><span className={`badge ${a.transcriptStatus === "REVIEWED" ? "badge-ok" : a.transcriptStatus === "DRAFT" ? "badge-warn" : "badge-plain"}`}>{transcriptLabels[a.transcriptStatus]}</span>{a.durationSec ? <span className="sub"> · {Math.round(a.durationSec)} s</span> : null}</div>
            {a.transcript && <p className="prewrap" style={{ margin: "4px 0" }}>{a.transcript}</p>}
            {a.reviewedBy && <div className="who">Revisada por {a.reviewedBy} em {fdt(a.reviewedAt)}</div>}<Who label="Gravado" w={a.created} /></li>))}</ul>}
      </section>
    </div>
  );
}
