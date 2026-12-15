"use client";
import { useState } from "react";
import { fdt } from "@/components/field-ui";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, SelectField, TextField, useAction, useConfirm, useFetch } from "@/ui/kit";

type Token = { id: string; name: string; prefix: string; expiresAt: string | null; lastUsedAt: string | null; revokedAt: string | null; createdAt: string; state: "ACTIVE" | "EXPIRED" | "REVOKED" };
const stateBadge = { ACTIVE: ["badge-ok", "Ativa"], EXPIRED: ["badge-off", "Vencida"], REVOKED: ["badge-off", "Revogada"] } as const;

/** MOD-15 — RF-165: chaves de acesso à API de integração (somente consulta). */
export default function IntegrationPage() {
  const { data, error, loading, reload } = useFetch<Token[]>("/api/me/tokens");
  const [name, setName] = useState(""); const [days, setDays] = useState("90");
  const [created, setCreated] = useState<string | null>(null);
  const { run, busy } = useAction(); const confirm = useConfirm();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const create = async () => {
    const r = await run(() => api<Token & { token: string }>("/api/me/tokens", { body: { name, expiresInDays: days ? Number(days) : null } }), "Chave criada.");
    if (r) { setCreated(r.token); setName(""); reload(); }
  };
  const revoke = async (t: Token) => {
    if (!(await confirm({ title: "Revogar chave", message: `A chave "${t.name}" deixará de funcionar imediatamente. Esta ação não pode ser desfeita.`, confirmLabel: "Revogar", danger: true }))) return;
    if (await run(() => api(`/api/me/tokens/${t.id}/revoke`, { method: "POST" }), "Chave revogada.")) reload();
  };
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Integração (API)</h1><p className="meta">Chaves para outros sistemas consultarem os dados do SIIGP com as suas permissões.</p></div></div>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Nova chave</h2>
        <p className="muted" style={{ marginTop: 0 }}>A chave age como você: vê só os empreendimentos e módulos liberados para o seu perfil e <b>só faz consultas</b> (GET). Ela aparece uma única vez; o sistema guarda apenas o hash.</p>
        <div className="toolbar" style={{ alignItems: "flex-end" }}>
          <div style={{ flex: 1, minWidth: 220 }}><TextField label="Nome (para que serve)" name="tokenName" value={name} onChange={setName} maxLength={100} placeholder="Ex.: Painel de BI da administradora" /></div>
          <div style={{ minWidth: 160 }}><SelectField label="Validade" name="days" value={days} onChange={setDays} options={[["30", "30 dias"], ["90", "90 dias"], ["365", "1 ano"], ["", "Sem vencimento"]]} /></div>
          <button className="btn btn-primary" disabled={busy || !name.trim()} onClick={create}>Criar chave</button>
        </div>
        {created && (
          <div className="alert alert-ok" role="status" style={{ marginTop: 12 }}>
            <b>Copie a chave agora — ela não será mostrada de novo:</b>
            <div className="toolbar" style={{ marginTop: 6 }}><code className="mono" style={{ wordBreak: "break-all" }} data-testid="new-token">{created}</code>
              <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(created)}>Copiar</button>
              <button className="btn btn-sm btn-quiet" onClick={() => setCreated(null)}>Fechar</button></div>
          </div>
        )}
      </section>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Minhas chaves</h2>
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma chave criada" /> : (
          <ul className="rowlist">{data.map((t) => (
            <li key={t.id}>
              <span><b>{t.name}</b> <span className="mono sub">{t.prefix}…</span> <span className={`badge ${stateBadge[t.state][0]}`}>{stateBadge[t.state][1]}</span>
                <div className="sub">Criada em {fdt(t.createdAt)}{t.expiresAt ? ` · vence em ${fdt(t.expiresAt)}` : " · sem vencimento"} · {t.lastUsedAt ? `último uso ${fdt(t.lastUsedAt)}` : "nunca usada"}{t.revokedAt ? ` · revogada em ${fdt(t.revokedAt)}` : ""}</div></span>
              {t.state === "ACTIVE" && <button className="btn btn-sm btn-quiet" onClick={() => revoke(t)}>Revogar</button>}
            </li>))}</ul>)}
      </section>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Como usar</h2>
        <p style={{ marginTop: 0 }}>Envie a chave no cabeçalho <code>Authorization</code>. Exemplos:</p>
        <pre className="mono" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", background: "var(--surface-2, #f3f4f2)", padding: 12, borderRadius: 6 }}>{`curl -H "Authorization: Bearer <chave>" ${origin}/api/projects
curl -H "Authorization: Bearer <chave>" ${origin}/api/projects/<id>/exports/data
curl -H "Authorization: Bearer <chave>" -o planilha.xlsx ${origin}/api/projects/<id>/exports/spreadsheet`}</pre>
        <ul>
          <li><code>GET /api/projects</code> — empreendimentos liberados</li>
          <li><code>GET /api/projects/&lt;id&gt;/exports/data</code> — dados estruturados (JSON) do empreendimento</li>
          <li><code>GET /api/projects/&lt;id&gt;/exports/spreadsheet</code> — planilha Excel; <code>/exports/photos</code> — fotos (ZIP)</li>
          <li><code>GET /api/dashboard?projectId=&lt;id&gt;</code> — os 15 indicadores</li>
          <li><code>GET /api/projects/&lt;id&gt;/occurrences</code>, <code>/components</code>, <code>/actions</code> — listas</li>
        </ul>
        <p className="sub" style={{ marginBottom: 0 }}>Qualquer outra rota de consulta da API também aceita a chave. Inclusões e alterações (POST, PATCH, DELETE) são recusadas com 403.</p>
      </section>
    </div>
  );
}
