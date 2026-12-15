"use client";
import { useEffect, useState } from "react";
import { idb, type LocalCampaign, type OutboxItem } from "@/field/db";
import { registerSW } from "@/field/offline";
import { campaignStatusLabels, type CampaignStatusT } from "@/lib/field";

type Remote = { id: string; code: string; title: string; projectName: string; plannedStart: string; plannedEnd: string; campaignStatus: CampaignStatusT };
const d = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("pt-BR");

/** Lista das campanhas: as baixadas neste aparelho (funciona sem conexão) e as disponíveis no servidor. */
export default function FieldHome() {
  const [local, setLocal] = useState<(LocalCampaign & { pending: number })[] | null>(null);
  const [remote, setRemote] = useState<Remote[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void registerSW();
    (async () => {
      const all = await idb.listCampaigns().catch(() => [] as LocalCampaign[]);
      const withPending = await Promise.all(all.map(async (c) => ({ ...c, pending: (await idb.outbox(c.campaignId).catch(() => [] as OutboxItem[])).filter((i) => i.status !== "rejected").length })));
      setLocal(withPending);
    })();
    fetch("/api/my-campaigns", { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => { if (r.status === 401) { setMsg("login"); return; } if (!r.ok) throw new Error(); setRemote(await r.json()); })
      .catch(() => setMsg("offline"));
  }, []);
  const localIds = new Set((local ?? []).map((c) => c.campaignId));
  return (
    <>
      <header className="fld-head"><div className="row"><div><h1>Inspeção em campo</h1><div className="sub">SIIGP</div></div><a className="chip chip-off" href="/empreendimentos">Sistema</a></div></header>
      <main className="fld-main">
        {msg === "offline" && <div className="alert alert-info">Sem conexão: mostrando só as campanhas já baixadas neste aparelho.</div>}
        {msg === "login" && <div className="alert alert-info">Entre para ver as campanhas disponíveis. <a href="/login?next=/campo">Entrar</a></div>}
        <section className="fld-card"><h2>Neste aparelho</h2>
          {local === null ? <p role="status">Carregando…</p> : !local.length ? <p className="muted">Nenhuma campanha baixada ainda.</p> : (
            <ul className="fld-list">{local.map((c) => (
              <li key={c.campaignId}><a className="fld-item" href={`/campo/${c.campaignId}`} style={{ textDecoration: "none" }}>
                <span><span className="name">{c.pkg.campaign.title}</span><br /><span className="meta">{c.pkg.campaign.code} · {c.pkg.campaign.projectName}</span></span>
                <span className="count">{c.pending ? `${c.pending} a enviar` : "em dia"} ›</span></a></li>))}</ul>)}
        </section>
        {remote && <section className="fld-card"><h2>Disponíveis para você</h2>
          {!remote.filter((r) => !localIds.has(r.id)).length ? <p className="muted">Nenhuma outra campanha aberta com roteiro gerado.</p> : (
            <ul className="fld-list">{remote.filter((r) => !localIds.has(r.id)).map((r) => (
              <li key={r.id}><a className="fld-item" href={`/campo/${r.id}`} style={{ textDecoration: "none" }}>
                <span><span className="name">{r.title}</span><br /><span className="meta">{r.code} · {r.projectName} · {d(r.plannedStart)} a {d(r.plannedEnd)} · {campaignStatusLabels[r.campaignStatus]}</span></span>
                <span className="count">Baixar ›</span></a></li>))}</ul>)}
        </section>}
        <p className="hint">Abra cada campanha uma vez conectado: ela fica guardada no aparelho e pode ser usada sem internet. As alterações são enviadas quando a conexão voltar.</p>
      </main>
    </>
  );
}
