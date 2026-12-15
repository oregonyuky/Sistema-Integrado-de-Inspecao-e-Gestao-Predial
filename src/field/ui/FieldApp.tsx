"use client";
import { useEffect, useMemo, useState } from "react";
import { campaignStatusLabels, coverageLabels, envProblems, recordFieldLabels, weatherLabels, type CampaignStatusT, type Coverage, type Fields } from "@/lib/field";
import { newId } from "../db";
import { persistStorage, prepareShell, registerSW } from "../offline";
import { FieldStore } from "../store";
import { ComponentScreen } from "./ComponentScreen";
import { AutoText, dtl, fromLocalInput, hhmm, toLocalInput, useStore } from "./bits";

type Rec = FieldStore["view"]["records"][number];
type Nav = { a?: string; f?: string; ro?: string; s?: string; r?: string; v?: "env" | "sync" | "search" };
const LEVELS = ["a", "f", "ro", "s"] as const;
const LEVEL_NAMES = { a: "Bloco / área", f: "Pavimento", ro: "Ambiente", s: "Sistema" } as const;

const keyOf = (r: Rec, l: (typeof LEVELS)[number]) =>
  l === "a" ? (r.path.area ? `${r.path.area.kind}:${r.path.area.id}` : "none") : l === "f" ? r.path.floor?.id ?? "none" : l === "ro" ? r.path.room?.id ?? "none" : r.path.system?.id ?? "none";
const nameOf = (r: Rec, l: (typeof LEVELS)[number]) =>
  l === "a" ? r.path.area?.name ?? "Sem local" : l === "f" ? r.path.floor?.name ?? "Sem pavimento" : l === "ro" ? r.path.room?.name ?? "No próprio pavimento / área" : r.path.system?.name ?? "Sem sistema";

function readHash(): Nav {
  if (typeof location === "undefined") return {};
  const p = new URLSearchParams(location.hash.slice(1));
  return Object.fromEntries([...p.entries()].filter(([k]) => ["a", "f", "ro", "s", "r", "v"].includes(k))) as Nav;
}
function go(n: Nav) {
  const p = new URLSearchParams(Object.entries(n).filter(([, v]) => v) as [string, string][]);
  location.hash = p.toString();
}

function count(recs: Rec[]) {
  const by = { PENDING: 0, COMPLETE: 0, PARTIAL: 0, INACCESSIBLE: 0, NOT_APPLICABLE: 0 } as Record<Coverage, number>;
  recs.forEach((r) => by[r.fields.coverage as Coverage]++);
  return { by, total: recs.length, done: recs.length - by.PENDING };
}

export function FieldApp({ campaignId }: { campaignId: string }) {
  const [store, setStore] = useState<FieldStore | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  useEffect(() => {
    let alive = true;
    void registerSW();
    FieldStore.open(campaignId).then((s) => { if (alive) setStore(s); }).catch((e) => { if (alive) { setErr(FieldStore.describe(e)); setNeedLogin(FieldStore.isAuth(e)); } });
    return () => { alive = false; };
  }, [campaignId]);
  if (err) return (
    <main className="fld-main"><div className="fld-card"><h1 style={{ fontSize: "1.1rem" }}>Não foi possível abrir a campanha</h1><p>{err}</p>
      {needLogin ? <a className="btn btn-primary" href={`/login?next=/campo/${campaignId}`}>Entrar</a> : <p className="muted">Na primeira vez é preciso estar conectado para baixar a campanha para o aparelho.</p>}
      <p><a href="/campo">← Minhas campanhas</a></p></div></main>);
  if (!store) return <main className="fld-main"><p role="status">Abrindo campanha…</p></main>;
  return <Loaded s={store} />;
}

function Loaded({ s: store }: { s: FieldStore }) {
  const s = useStore(store);
  const [nav, setNav] = useState<Nav>(() => readHash());
  const [toast, setToast] = useState<string | null>(null);
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? null : t)), 5000); };

  useEffect(() => {
    const onHash = () => { setNav(readHash()); window.scrollTo(0, 0); };
    const on = () => s.setOnline(true), off = () => s.setOnline(false);
    window.addEventListener("hashchange", onHash); window.addEventListener("online", on); window.addEventListener("offline", off);
    const iv = setInterval(() => { if (navigator.onLine && s.pending) void s.syncNow(); }, 60_000);
    // Primeira abertura conectada: atualiza a cópia e prepara o uso sem internet.
    if (navigator.onLine) {
      void s.syncNow().then(async () => {
        if (s.sync.error) return;
        await persistStorage();
        const r = await prepareShell([location.pathname, "/campo"]);
        if (r && r.fail === 0) await s.markShellReady();
      });
    }
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(iv); };
  }, [s]);

  const v = s.view;
  const recs = useMemo(() => v.records.filter((r) => r.inScope).sort((a, b) => a.sequence - b.sequence), [v]);
  const prog = count(recs);
  const c = v.campaign;
  const pend = s.pending, drafts = s.drafts.length, rej = s.rejected.length;
  const chip = !s.sync.online ? { cls: "chip-off", t: `Sem conexão${pend ? ` · ${pend} no aparelho` : ""}` }
    : s.sync.syncing ? { cls: "chip-warn", t: "Enviando…" }
    : rej || s.sync.needLogin ? { cls: "chip-bad", t: s.sync.needLogin ? "Entrar novamente" : `${rej} não aceito(s)` }
    : pend ? { cls: "chip-warn", t: `${pend} a enviar` } : { cls: "chip-ok", t: "Tudo enviado" };

  const rec = nav.r ? v.records.find((r) => r.id === nav.r) : undefined;
  const nextPending = () => {
    const cur = rec?.sequence ?? 0;
    const n = recs.find((r) => r.sequence > cur && r.fields.coverage === "PENDING") ?? recs.find((r) => r.fields.coverage === "PENDING");
    if (n) go({ ...navFor(n), r: n.id }); else notify("Não há itens pendentes no roteiro.");
  };

  return (
    <>
      <header className="fld-head">
        <div className="row">
          <div style={{ minWidth: 0 }}><h1>{c.title}</h1><div className="sub">{c.code} · {c.projectName}</div></div>
          <button type="button" className={`chip ${chip.cls}`} onClick={() => go({ v: "sync" })} aria-label={`Sincronização: ${chip.t}`}>{chip.t}</button>
        </div>
        <div className="covbar" role="img" aria-label={`Cobertura: ${prog.done} de ${prog.total} itens`}>
          {(["COMPLETE", "PARTIAL", "NOT_APPLICABLE", "INACCESSIBLE"] as Coverage[]).map((k) => prog.by[k] ? <span key={k} className={`cov-${k}`} style={{ width: `${(100 * prog.by[k]) / Math.max(1, prog.total)}%` }} /> : null)}
        </div>
        <div className="sub" style={{ marginTop: 4 }}>{prog.done} de {prog.total} · {prog.by.PENDING} pendentes · {prog.by.PARTIAL} parciais · {prog.by.NOT_APPLICABLE} não aplicáveis · {prog.by.INACCESSIBLE} inacessíveis</div>
      </header>
      <main className="fld-main" id="conteudo">
        {!c.canWrite && <div className="alert alert-info">Somente consulta: campanha {campaignStatusLabels[c.campaignStatus as CampaignStatusT].toLowerCase()} ou você não faz parte da equipe.</div>}
        {s.sync.notices.length > 0 && <div className="alert alert-info" role="status">{s.sync.notices.at(-1)} <button className="linkbtn" onClick={() => s.dismissNotices()}>ok</button></div>}
        {nav.v === "sync" ? <SyncScreen s={s} notify={notify} />
          : nav.v === "env" ? <EnvScreen s={s} notify={notify} />
          : nav.v === "search" ? <Search recs={recs} />
          : rec ? <><Crumbs nav={nav} recs={recs} /><ComponentScreen key={rec.id} s={s} rec={rec} onNext={nextPending} notify={notify} /></>
          : <Browse s={s} nav={nav} recs={recs} notify={notify} />}
      </main>
      <footer className="fld-foot">
        <span>{s.sync.lastSaved ? `Salvo no aparelho às ${hhmm(s.sync.lastSaved)}` : "Alterações são salvas automaticamente."}{drafts ? ` · ${drafts} rascunho(s)` : ""}</span>
        <span style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => go({ v: "search" })}>Buscar</button>
          <button type="button" className="btn btn-sm" onClick={() => go({})}>Roteiro</button>
        </span>
      </footer>
      {toast && <div role="alert" style={{ position: "fixed", left: 12, right: 12, bottom: 70, zIndex: 60, background: "var(--ink)", color: "#fff", padding: "10px 14px", borderRadius: 8 }}>{toast}</div>}
    </>
  );
}

const navFor = (r: Rec): Nav => ({ a: keyOf(r, "a"), f: keyOf(r, "f"), ro: keyOf(r, "ro"), s: keyOf(r, "s") });

function Crumbs({ nav, recs }: { nav: Nav; recs: Rec[] }) {
  const parts: { label: string; n: Nav }[] = [{ label: "Roteiro", n: {} }];
  let n: Nav = {};
  for (const l of LEVELS) {
    if (!nav[l]) break;
    n = { ...n, [l]: nav[l] };
    const r = recs.find((x) => keyOf(x, l) === nav[l]);
    if (r && nav[l] !== "none") parts.push({ label: nameOf(r, l), n: { ...n } });
  }
  return <nav className="fld-crumbs" aria-label="Você está em">{parts.map((p, i) => <span key={i}>{i > 0 && "› "}<button type="button" onClick={() => go(p.n)}>{p.label}</button></span>)}</nav>;
}

/** RF-034: navegação bloco › pavimento › ambiente › sistema › componente. Níveis que não existem são pulados. */
function Browse({ s, nav, recs, notify }: { s: FieldStore; nav: Nav; recs: Rec[]; notify: (m: string) => void }) {
  let filtered = recs;
  let level: (typeof LEVELS)[number] | null = null;
  const eff: Nav = { ...nav };
  for (const l of LEVELS) {
    if (eff[l]) { filtered = filtered.filter((r) => keyOf(r, l) === eff[l]); continue; }
    const keys = [...new Set(filtered.map((r) => keyOf(r, l)))];
    if (keys.length === 1 && keys[0] === "none") { eff[l] = "none"; continue; }
    level = l; break;
  }
  // Nó atual (para marcar local não acessado): o nível mais profundo escolhido que é um local cadastrado.
  const node = (() => {
    const sample = filtered[0]; if (!sample) return null;
    if (eff.ro && eff.ro !== "none" && sample.path.room) return { locationId: sample.path.room.id, label: [sample.path.area?.name, sample.path.floor?.name, sample.path.room.name].filter(Boolean).join(" › ") };
    if (eff.f && eff.f !== "none" && sample.path.floor) return { locationId: sample.path.floor.id, label: [sample.path.area?.name, sample.path.floor.name].filter(Boolean).join(" › ") };
    if (eff.a && eff.a !== "none" && sample.path.area) return sample.path.area.kind === "BUILDING" ? { buildingId: sample.path.area.id, label: sample.path.area.name } : { locationId: sample.path.area.id, label: sample.path.area.name };
    return null;
  })();
  return (
    <>
      <Crumbs nav={eff} recs={recs} />
      {!level && !Object.values(nav).some(Boolean) && null}
      {node && <AccessLimit s={s} node={node} notify={notify} />}
      {level ? (
        <section aria-label={LEVEL_NAMES[level]}>
          <h2 style={{ fontSize: "0.9rem", color: "var(--ink-3)", margin: "0 0 8px" }}>{LEVEL_NAMES[level]}</h2>
          <ul className="fld-list">{[...new Map(filtered.map((r) => [keyOf(r, level!), r])).entries()].map(([k, r]) => {
            const g = count(filtered.filter((x) => keyOf(x, level!) === k));
            return <li key={k}><button type="button" className="fld-item" onClick={() => go({ ...eff, [level!]: k })}>
              <span><span className="name">{nameOf(r, level!)}</span><br /><span className="meta">{g.by.PENDING ? `${g.by.PENDING} pendente(s)` : "Concluído"}{g.by.PARTIAL ? ` · ${g.by.PARTIAL} parcial(is)` : ""}{g.by.INACCESSIBLE ? ` · ${g.by.INACCESSIBLE} inacessível(is)` : ""}</span></span>
              <span className="count">{g.done}/{g.total} ›</span></button></li>;
          })}</ul>
        </section>
      ) : (
        <section aria-label="Componentes">
          <h2 style={{ fontSize: "0.9rem", color: "var(--ink-3)", margin: "0 0 8px" }}>Componentes</h2>
          <ul className="fld-list">{filtered.map((r) => <RecItem key={r.id} r={r} s={s} onOpen={() => go({ ...eff, r: r.id })} />)}</ul>
        </section>
      )}
      {!Object.values(nav).some(Boolean) && <div className="fld-actions">
        <button type="button" className="btn" onClick={() => go({ v: "env" })}>Condições ambientais ({s.view.env.filter((e) => e.fields.status === "ACTIVE").length})</button>
        <button type="button" className="btn" onClick={() => go({ v: "sync" })}>Sincronização e pendências</button>
        <a className="btn btn-quiet" href="/campo">Minhas campanhas</a>
      </div>}
    </>
  );
}

function RecItem({ r, s, onOpen }: { r: Rec; s: FieldStore; onOpen: () => void }) {
  const cov = r.fields.coverage as Coverage;
  const local = s.items.some((i) => i.status !== "rejected" && (i.entityKey === `record:${r.id}` || (i.op as { recordId?: string }).recordId === r.id));
  return (
    <li><button type="button" className="fld-item" onClick={onOpen}>
      <span style={{ minWidth: 0 }}><span className="name">{r.name}</span>{local && <span className="pend">não enviado</span>}<br /><span className="meta mono">{r.publicCode}</span> <span className="meta">· {r.path.type}</span></span>
      <span className={`badge ${cov === "COMPLETE" ? "badge-ok" : cov === "PARTIAL" ? "badge-warn" : cov === "INACCESSIBLE" ? "badge-bad" : cov === "NOT_APPLICABLE" ? "badge-info" : "badge-plain"}`}>{coverageLabels[cov]}</span>
    </button></li>
  );
}

/** RF-045: marcar local não acessado (com justificativa obrigatória) ou liberar o acesso. */
function AccessLimit({ s, node, notify }: { s: FieldStore; node: { buildingId?: string; locationId?: string; label: string }; notify: (m: string) => void }) {
  const lim = s.view.limitations.find((l) => l.fields.status === "ACTIVE" && ((node.buildingId && l.buildingId === node.buildingId) || (node.locationId && l.locationId === node.locationId)));
  const [open, setOpen] = useState(false); const [j, setJ] = useState(""); const [e, setE] = useState("");
  if (lim) return (
    <div className="alert alert-bad" style={{ display: "grid", gap: 6 }}><b>Local não acessado: {node.label}</b><span className="prewrap">{lim.fields.justification}</span>
      <span className="who">por {lim.createdBy ?? "—"} em {dtl(lim.createdAt)}</span>
      {s.writable && <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => { if (window.confirm("O acesso foi liberado? Os componentes marcados como inacessíveis por este local voltam a pendentes.")) void s.set("limitation", lim.id, { status: "INACTIVE" }); }}>Acesso liberado</button>}
    </div>);
  if (!s.writable) return null;
  return open ? (
    <div className="fld-card" style={{ display: "grid", gap: 8 }}>
      <b>Marcar como não acessado: {node.label}</b>
      <div className="field"><label className="lbl" htmlFor="lim-j">Justificativa (obrigatória)</label>
        <textarea id="lim-j" className="input" rows={3} value={j} aria-invalid={!!e || undefined} onChange={(x) => { setJ(x.target.value); setE(""); }} placeholder="Ex.: unidade fechada, morador ausente; sem chave da casa de máquinas" />{e && <span className="err">{e}</span>}</div>
      <p className="hint">Os componentes pendentes deste local passam a "inacessível" e o local entra no resumo de limitações.</p>
      <div className="fld-actions"><button type="button" className="btn btn-primary" onClick={() => {
        if (!j.trim()) return setE("Informe por que o local não foi acessado.");
        void s.set("limitation", newId(), { justification: j.trim() }, { target: { buildingId: node.buildingId ?? null, locationId: node.locationId ?? null, label: node.label } }).catch((x) => notify(x.message));
        setOpen(false); setJ("");
      }}>Confirmar</button><button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>Cancelar</button></div>
    </div>) : <div><button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>Local não acessado…</button></div>;
}

function Search({ recs }: { recs: Rec[] }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const hits = t ? recs.filter((r) => `${r.name} ${r.publicCode} ${r.tag ?? ""} ${r.path.type ?? ""}`.toLowerCase().includes(t)).slice(0, 50) : [];
  return (
    <section className="fld-card">
      <div className="field"><label className="lbl" htmlFor="busca">Buscar componente</label><input id="busca" className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, ID (CMP-…) ou plaqueta" /></div>
      <ul className="fld-list" style={{ marginTop: 10 }}>{hits.map((r) => (
        <li key={r.id}><button type="button" className="fld-item" onClick={() => go({ ...navFor(r), r: r.id })}><span><span className="name">{r.name}</span><br /><span className="meta">{[r.path.area?.name, r.path.floor?.name, r.path.room?.name].filter(Boolean).join(" › ")}</span></span><span className="meta mono">{r.publicCode}</span></button></li>))}</ul>
      {t && !hits.length && <p className="muted">Nada encontrado.</p>}
    </section>
  );
}

/** RF-044: condições ambientais durante a vistoria. */
function EnvScreen({ s, notify }: { s: FieldStore; notify: (m: string) => void }) {
  const list = s.view.env.filter((e) => e.fields.status === "ACTIVE");
  const [d, setD] = useState<Fields>({ observedAt: new Date().toISOString(), weather: "", recentRain: false });
  const [err, setErr] = useState<Record<string, string>>({});
  const num = (x: unknown) => (x === "" || x === null || x === undefined ? null : Number(String(x).replace(",", ".")));
  async function add() {
    const f = { ...d, temperatureC: num(d.temperatureC), humidityPct: num(d.humidityPct) };
    const p = envProblems(f); setErr(p); if (Object.keys(p).length) return;
    await s.set("env", newId(), f).catch((e) => notify(e.message));
    setD({ observedAt: new Date().toISOString(), weather: "", recentRain: false });
  }
  return (
    <>
      <nav className="fld-crumbs"><button type="button" onClick={() => go({})}>Roteiro</button> › Condições ambientais</nav>
      <section className="fld-card"><h2>Registradas ({list.length})</h2>
        {!list.length ? <p className="muted">Nenhuma ainda.</p> : <ul className="fld-list">{list.map((e) => (
          <li key={e.id} style={{ borderTop: "1px solid var(--rule-2)", paddingTop: 8 }}><b>{dtl(String(e.fields.observedAt))}</b> · {weatherLabels[e.fields.weather as keyof typeof weatherLabels]}
            {e.fields.temperatureC !== null && ` · ${String(e.fields.temperatureC).replace(".", ",")} °C`}{e.fields.humidityPct !== null && ` · UR ${String(e.fields.humidityPct).replace(".", ",")}%`}{e.fields.recentRain ? " · choveu recentemente" : ""}
            {e.fields.notes ? <div className="prewrap">{String(e.fields.notes)}</div> : null}<div className="who">por {e.createdBy ?? "—"}</div>
            {s.writable && <button className="linkbtn" onClick={() => { if (window.confirm("Remover este registro?")) void s.set("env", e.id, { status: "INACTIVE" }); }}>Remover</button>}</li>))}</ul>}
      </section>
      {s.writable && <section className="fld-card" style={{ display: "grid", gap: 8 }}><h2>Novo registro</h2>
        <div className="field"><label className="lbl" htmlFor="env-t">Data e hora</label><input id="env-t" type="datetime-local" className="input" value={toLocalInput(String(d.observedAt))} onChange={(e) => setD((o) => ({ ...o, observedAt: fromLocalInput(e.target.value) }))} />{err.observedAt && <span className="err">{err.observedAt}</span>}</div>
        <div className="field"><label className="lbl" htmlFor="env-w">Tempo</label><select id="env-w" className="input" value={String(d.weather)} aria-invalid={!!err.weather || undefined} onChange={(e) => setD((o) => ({ ...o, weather: e.target.value }))}><option value="">Selecione</option>{Object.entries(weatherLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{err.weather && <span className="err">{err.weather}</span>}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div className="field"><label className="lbl" htmlFor="env-c">Temperatura (°C)</label><input id="env-c" className="input" inputMode="decimal" value={String(d.temperatureC ?? "")} onChange={(e) => setD((o) => ({ ...o, temperatureC: e.target.value }))} />{err.temperatureC && <span className="err">{err.temperatureC}</span>}</div>
          <div className="field"><label className="lbl" htmlFor="env-h">Umidade relativa (%)</label><input id="env-h" className="input" inputMode="decimal" value={String(d.humidityPct ?? "")} onChange={(e) => setD((o) => ({ ...o, humidityPct: e.target.value }))} />{err.humidityPct && <span className="err">{err.humidityPct}</span>}</div>
        </div>
        <label className="checkline"><input type="checkbox" checked={d.recentRain === true} onChange={(e) => setD((o) => ({ ...o, recentRain: e.target.checked }))} /> Choveu nas últimas 48 horas</label>
        <AutoText area label="Observações" value={String(d.notes ?? "")} onCommit={(x) => setD((o) => ({ ...o, notes: x }))} />
        <div className="fld-actions"><button type="button" className="btn btn-primary" onClick={add}>Registrar condição</button></div>
      </section>}
    </>
  );
}

function SyncScreen({ s, notify }: { s: FieldStore; notify: (m: string) => void }) {
  const v = s.view;
  const describe = (op: { kind: string; changes?: Fields }) => {
    const [k] = op.kind.split(".");
    const names: Record<string, string> = { record: "Registro do componente", answer: "Resposta de critério", occurrence: "Ocorrência", measurement: "Medida", photo: "Foto", audio: "Áudio", env: "Condição ambiental", limitation: "Local não acessado", annotation: "Anotação de foto" };
    return names[k] ?? op.kind;
  };
  const recName = (op: { recordId?: string; id: string; kind: string }) => v.records.find((r) => r.id === (op.kind.startsWith("record") ? op.id : op.recordId))?.name;
  return (
    <>
      <nav className="fld-crumbs"><button type="button" onClick={() => go({})}>Roteiro</button> › Sincronização</nav>
      <section className="fld-card" style={{ display: "grid", gap: 6 }}>
        <h2>Situação</h2>
        <div>{s.sync.online ? "Conectado" : "Sem conexão"} · {s.pending} alteração(ões) no aparelho aguardando envio{s.drafts.length ? ` (${s.drafts.length} rascunho(s) incompletos)` : ""}</div>
        <div className="sub">Última sincronização: {s.sync.lastSync ? dtl(s.sync.lastSync) : "nesta sessão, ainda não"} · Cópia baixada em {dtl(s.local.savedAt)}</div>
        <div className="sub">{s.sync.shellReady ? "Pronto para abrir sem internet neste aparelho." : "Ainda não preparado para abrir sem internet: abra esta campanha uma vez conectado."}</div>
        {s.sync.error && <div className="err">{s.sync.error}</div>}
        {s.sync.needLogin && <a className="btn btn-primary" href={`/login?next=${encodeURIComponent(location.pathname)}`}>Entrar novamente (os dados continuam no aparelho)</a>}
        <div className="fld-actions"><button type="button" className="btn btn-primary" disabled={s.sync.syncing || !s.sync.online} onClick={() => s.syncNow()}>{s.sync.syncing ? "Enviando…" : "Sincronizar agora"}</button>
          <button type="button" className="btn" disabled={!s.sync.online} onClick={async () => { const r = await prepareShell([location.pathname, "/campo"]); if (r && !r.fail) { await s.markShellReady(); notify("Pronto para uso sem internet."); } else notify("Não foi possível preparar tudo. Tente de novo conectado."); }}>Preparar para uso sem internet</button></div>
      </section>
      {s.drafts.length > 0 && <section className="fld-card"><h2>Rascunhos incompletos ({s.drafts.length})</h2><p className="hint">Ficam no aparelho e só são enviados quando completos.</p>
        <ul className="fld-list">{s.drafts.map((i) => <li key={i.opId}>{describe(i.op)} · {recName(i.op as never) ?? ""} <span className="who">{dtl(i.createdAt)}</span></li>)}</ul></section>}
      {s.rejected.length > 0 && <section className="fld-card"><h2>Não aceitos pelo servidor ({s.rejected.length})</h2>
        <ul className="fld-list">{s.rejected.map((i) => <li key={i.opId} style={{ borderTop: "1px solid var(--rule-2)", paddingTop: 8 }}><b>{describe(i.op)}</b> {recName(i.op as never) ?? ""}<div className="err">{i.message}</div>
          <button type="button" className="btn btn-sm" onClick={() => { if (window.confirm("Descartar esta alteração do aparelho?")) void s.discard(i.opId); }}>Descartar</button></li>)}</ul></section>}
      {v.conflicts.length > 0 && <section className="fld-card"><h2>Conflitos ({v.conflicts.length})</h2>
        <p className="hint">O mesmo campo foi alterado por outra pessoa. O valor do servidor está valendo até a decisão.</p>
        <ul className="fld-list">{v.conflicts.map((k) => (
          <li key={k.id} style={{ borderTop: "1px solid var(--rule-2)", paddingTop: 8 }}><b>{describe({ kind: k.entityType })}</b> <span className="who">de {k.submittedBy} em {dtl(k.createdAt)}</span>
            {(k.fields as { field: string; server: unknown; client: unknown }[]).map((f) => <div key={f.field} className="sub">{recordFieldLabels[f.field] ?? f.field}: servidor “{String(f.server ?? "vazio")}” × aparelho “{String(f.client ?? "vazio")}”</div>)}
            {s.writable && s.sync.online && <div className="fld-actions" style={{ marginTop: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => s.resolveConflict(k.id, "SERVER").catch((e) => notify(FieldStore.describe(e)))}>Manter o do servidor</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => s.resolveConflict(k.id, "CLIENT").catch((e) => notify(FieldStore.describe(e)))}>Usar o do aparelho</button></div>}</li>))}</ul></section>}
      <section className="fld-card"><h2>Neste aparelho</h2>
        <p className="hint">Remover apaga a cópia local da campanha, inclusive as fotos guardadas. Só é possível sem pendências.</p>
        <button type="button" className="btn btn-quiet" onClick={async () => { if (!window.confirm("Remover a campanha deste aparelho?")) return; try { await s.removeFromDevice(); location.href = "/campo"; } catch (e) { notify((e as Error).message); } }}>Remover do aparelho</button>
      </section>
    </>
  );
}
