"use client";
import { useState } from "react";
import { useProject } from "@/components/ProjectContext";
import { fdt } from "@/components/field-ui";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, SelectField, TextField, useAction, useCan, useFetch } from "@/ui/kit";

type Camp = { id: string; code: string; title: string };
type Gen = { id: string; kind: "TECHNICAL" | "MANAGERIAL"; kindLabel: string; version: number; note: string | null; campaign: { code: string } | null; createdBy: string | null; createdAt: string; pdf: { size: number; sha256: string }; docx: { size: number; sha256: string } };
type Hist = {
  documents: { id: string; title: string; status: string; versions: { id: string; versionNumber: number; fileName: string; sha256: string; changeNote: string | null; by: string | null; createdAt: string }[] }[] | null;
  reports: { id: string; publicCode: string; title: string; revisions: { id: string; revision: number; state: string; issuedAt: string | null; revisionReason: string | null }[] }[] | null;
};
type Line = { line: number; name: string; status: "valid" | "invalid" | "created" | "failed"; errors: string[]; code: string | null };
type Report = { kind: string; mode: "check" | "apply"; fileName: string; total: number; valid: number; invalid: number; created: number; failed: number; fileErrors: string[]; lines: Line[] };

const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;
const revState: Record<string, string> = { DRAFT: "Rascunho", ISSUED: "Emitida", SUPERSEDED: "Substituída" };
const lineBadge = { valid: ["badge-info", "Válida"], invalid: ["badge-bad", "Inválida"], created: ["badge-ok", "Importada"], failed: ["badge-warn", "Recusada ao gravar"] } as const;

/** MOD-15 — RF-160 a RF-164, RF-167 e RF-168: exportações, relatórios emitidos, importação e versões. */
export default function ExportsPage() {
  const { project } = useProject(); const can = useCan();
  const camps = useFetch<Camp[]>(`/api/projects/${project.id}/campaigns`);
  const [camp, setCamp] = useState("");
  const qs = camp ? `?campaignId=${camp}` : "";
  const campOpts: [string, string][] = (camps.data ?? []).map((c) => [c.id, `${c.code} — ${c.title}`]);
  return (
    <div className="stack">
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Exportar dados</h2>
        <p className="muted" style={{ marginTop: 0 }}>Os arquivos trazem só o que o seu perfil pode consultar neste empreendimento.</p>
        <div className="toolbar" style={{ alignItems: "flex-end" }}>
          <div style={{ minWidth: 260 }}><SelectField label="Campanha" name="campaign" value={camp} onChange={setCamp} placeholder="Todas" options={campOpts} /></div>
          <a className="btn" href={`/api/projects/${project.id}/exports/spreadsheet${qs}`}>Planilha (Excel)</a>
          {can.mod("ANALISE") && <a className="btn" href={`/api/projects/${project.id}/exports/photos${qs}`}>Fotos por ocorrência (ZIP)</a>}
          <a className="btn" href={`/api/projects/${project.id}/exports/data?download=1`}>Dados estruturados (JSON)</a>
        </div>
        <p className="sub" style={{ marginBottom: 0 }}>Planilha: ocorrências, ações, componentes e os 15 indicadores do painel. Fotos: uma pasta por ocorrência, com índice e SHA-256 de cada arquivo. JSON: estrutura, componentes, campanhas, ocorrências, ações, documentos e laudos.</p>
      </section>
      {can.mod("LAUDOS") && <GeneratedReports projectId={project.id} campOpts={campOpts} canEmit={can.mod("LAUDOS", "EDIT")} />}
      {can.mod("CADASTROS", "EDIT") && <ImportPanel projectId={project.id} />}
      <VersionHistory projectId={project.id} />
    </div>
  );
}

function GeneratedReports({ projectId, campOpts, canEmit }: { projectId: string; campOpts: [string, string][]; canEmit: boolean }) {
  const { data, error, loading, reload } = useFetch<Gen[]>(`/api/projects/${projectId}/generated-reports`);
  const [kind, setKind] = useState("TECHNICAL"); const [camp, setCamp] = useState(""); const [note, setNote] = useState("");
  const { run, busy } = useAction();
  const emit = async () => { const r = await run(() => api<Gen>(`/api/projects/${projectId}/generated-reports`, { body: { kind, campaignId: camp || null, note: note || null } }), "Nova versão emitida."); if (r) { setNote(""); reload(); } };
  return (
    <section className="panel">
      <h2 style={{ marginTop: 0 }}>Relatórios emitidos (PDF e Word)</h2>
      <p className="muted" style={{ marginTop: 0 }}>Cada emissão vira uma <b>versão preservada</b>: o PDF e o DOCX ficam guardados como foram gerados, com SHA-256, e não podem ser alterados nem apagados. Para corrigir, emita uma nova versão.</p>
      {canEmit && (
        <div className="toolbar" style={{ alignItems: "flex-end" }}>
          <div style={{ minWidth: 240 }}><SelectField label="Relatório" name="kind" value={kind} onChange={setKind} options={[["TECHNICAL", "Técnico (ocorrências, fotos e ações)"], ["MANAGERIAL", "Gerencial (indicadores e prazos)"]]} /></div>
          <div style={{ minWidth: 220 }}><SelectField label="Campanha" name="genCampaign" value={camp} onChange={setCamp} placeholder={kind === "TECHNICAL" ? "Todas" : "Mais recente"} options={campOpts} /></div>
          <div style={{ flex: 1, minWidth: 220 }}><TextField label="Motivo da versão (opcional)" name="note" value={note} onChange={setNote} maxLength={500} /></div>
          <button className="btn btn-primary" disabled={busy} onClick={emit}>{busy ? "Emitindo…" : "Emitir nova versão"}</button>
        </div>
      )}
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum relatório emitido" /> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Relatório</th><th>Campanha</th><th>Emitido</th><th>Arquivos</th></tr></thead>
          <tbody>{data.map((g) => (
            <tr key={g.id}>
              <td className="first"><b>{g.kindLabel}</b> <span className="mono">v{g.version}</span>{g.note && <div className="sub">{g.note}</div>}</td>
              <td data-label="Campanha">{g.campaign?.code ?? (g.kind === "TECHNICAL" ? "Todas" : "Mais recente")}</td>
              <td data-label="Emitido">{fdt(g.createdAt)}<div className="sub">{g.createdBy}</div></td>
              <td data-label="Arquivos" className="wide"><a href={`/api/generated-reports/${g.id}/file?format=pdf`}>PDF</a> ({kb(g.pdf.size)}) · <a href={`/api/generated-reports/${g.id}/file?format=docx`}>DOCX</a> ({kb(g.docx.size)})
                <div className="sub mono" title={`PDF ${g.pdf.sha256}\nDOCX ${g.docx.sha256}`}>SHA-256 {g.pdf.sha256.slice(0, 12)}…</div></td>
            </tr>))}</tbody>
        </table></div>)}
    </section>
  );
}

function ImportPanel({ projectId }: { projectId: string }) {
  const [kind, setKind] = useState("components"); const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null); const [inputKey, setInputKey] = useState(0);
  const { run, busy } = useAction();
  const send = async (mode: "check" | "apply") => {
    if (!file) return;
    const form = new FormData(); form.append("file", file);
    const r = await run(() => api<Report>(`/api/projects/${projectId}/imports/${kind}?mode=${mode}`, { form }), mode === "apply" ? "Importação concluída." : undefined);
    if (r) { setReport(r); if (mode === "apply") { setFile(null); setInputKey((k) => k + 1); } }
  };
  return (
    <section className="panel">
      <h2 style={{ marginTop: 0 }}>Importar planilha</h2>
      <p className="muted" style={{ marginTop: 0 }}>Primeiro o sistema <b>confere</b> o arquivo sem gravar nada. Depois, só as linhas válidas são gravadas, uma a uma, com as mesmas regras da tela. Linha inválida não cria registro e aparece no relatório.</p>
      <div className="toolbar" style={{ alignItems: "flex-end" }}>
        <div style={{ minWidth: 240 }}><SelectField label="O que importar" name="importKind" value={kind} onChange={(v) => { setKind(v); setReport(null); }} options={[["components", "Componentes (cadastro)"], ["interventions", "Intervenções (histórico)"]]} /></div>
        <span className="sub">Modelo: <a href={`/api/projects/${projectId}/imports/${kind}/template?format=xlsx`}>XLSX</a> · <a href={`/api/projects/${projectId}/imports/${kind}/template?format=csv`}>CSV</a></span>
      </div>
      <div className="toolbar" style={{ alignItems: "center", marginTop: 8 }}>
        <input key={inputKey} id="import-file" type="file" accept=".csv,.xlsx" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setReport(null); }} />
        <button className="btn" disabled={!file || busy} onClick={() => send("check")}>Conferir</button>
        {report?.mode === "check" && !report.fileErrors.length && report.valid > 0 && file && <button className="btn btn-primary" disabled={busy} onClick={() => send("apply")}>Importar {report.valid} linha(s) válida(s)</button>}
      </div>
      {report && <ImportReport r={report} />}
    </section>
  );
}

function ImportReport({ r }: { r: Report }) {
  if (r.fileErrors.length) return <div className="alert alert-bad" role="alert" style={{ marginTop: 12 }}><b>O arquivo não pode ser importado:</b><ul style={{ margin: "4px 0 0" }}>{r.fileErrors.map((e) => <li key={e}>{e}</li>)}</ul></div>;
  return (
    <div style={{ marginTop: 12 }}>
      <div className={`alert ${r.mode === "apply" ? (r.failed || r.invalid ? "alert-warn" : "alert-ok") : r.invalid ? "alert-warn" : "alert-ok"}`} role="status">
        {r.mode === "check" ? <><b>Conferência de {r.fileName}:</b> {r.total} linha(s), {r.valid} válida(s), {r.invalid} com erro. Nada foi gravado ainda.</>
          : <><b>Importação de {r.fileName}:</b> {r.created} registro(s) criado(s), {r.invalid} linha(s) inválida(s) e {r.failed} recusada(s) ao gravar.</>}
      </div>
      <div className="tablewrap"><table className="t stack">
        <thead><tr><th>Linha</th><th>Situação</th><th>Detalhe</th></tr></thead>
        <tbody>{r.lines.map((l) => (
          <tr key={l.line}><td className="first"><span className="mono">Linha {l.line}</span> {l.name || "—"}</td><td data-label="Situação"><span className={`badge ${lineBadge[l.status][0]}`}>{lineBadge[l.status][1]}</span></td>
            <td data-label="Detalhe" className="wide">{l.errors.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{l.errors.map((e) => <li key={e}>{e}</li>)}</ul> : l.code ? <span className="mono">{l.code}</span> : ""}</td></tr>))}</tbody>
      </table></div>
    </div>
  );
}

function VersionHistory({ projectId }: { projectId: string }) {
  const { data, error, loading, reload } = useFetch<Hist>(`/api/projects/${projectId}/exports/versions`);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data || (!data.documents && !data.reports)) return null;
  return (
    <section className="panel">
      <h2 style={{ marginTop: 0 }}>Histórico de versões</h2>
      <p className="muted" style={{ marginTop: 0 }}>Versões anteriores de documentos e revisões de laudos ficam guardadas e não podem ser alteradas.</p>
      {data.documents && (<>
        <h3>Documentos</h3>
        {!data.documents.length ? <p className="muted">Nenhum documento.</p> : <ul className="rowlist">{data.documents.map((d) => (
          <li key={d.id} style={{ display: "block" }}><b>{d.title}</b>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{d.versions.map((v) => (
              <li key={v.id}><span className="mono">v{v.versionNumber}</span> <a href={`/api/document-versions/${v.id}/file`}>{v.fileName}</a> — {fdt(v.createdAt)}{v.by ? `, ${v.by}` : ""}{v.changeNote ? ` — ${v.changeNote}` : ""} <span className="sub mono">{v.sha256.slice(0, 12)}…</span></li>))}</ul>
          </li>))}</ul>}
      </>)}
      {data.reports && (<>
        <h3>Laudos</h3>
        {!data.reports.length ? <p className="muted">Nenhum laudo.</p> : <ul className="rowlist">{data.reports.map((r) => (
          <li key={r.id} style={{ display: "block" }}><b className="mono">{r.publicCode}</b> <b>{r.title}</b>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{r.revisions.map((v) => (
              <li key={v.id}>Revisão {v.revision} — {revState[v.state] ?? v.state}{v.issuedAt ? ` em ${fdt(v.issuedAt)}` : ""}{v.revisionReason ? ` — ${v.revisionReason}` : ""}
                {v.state !== "DRAFT" && <> · <a href={`/api/report-revisions/${v.id}/export?format=pdf`}>PDF</a> · <a href={`/api/report-revisions/${v.id}/export?format=docx`}>DOCX</a></>}</li>))}</ul>
          </li>))}</ul>}
      </>)}
    </section>
  );
}
