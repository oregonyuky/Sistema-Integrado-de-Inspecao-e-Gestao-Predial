"use client";
import { useState } from "react";
import { fdt } from "@/components/field-ui";
import { qs } from "@/ui/api";
import { Empty, ErrorBox, Loading, Pager, SelectField, TextField, useCan, useFetch } from "@/ui/kit";

type A = { total: number; page: number; pageSize: number; entityTypes: { value: string; label: string }[]; items: { id: string; at: string; user: string | null; entity: string; entityId: string; action: string; changes: Record<string, unknown> | null; validation: boolean }[] };

const show = (v: unknown): string => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** MOD-14 — RF-155/156: auditoria — quem fez, quando, em quê, com valores anteriores e novos; filtro de validações e aprovações. */
export default function AuditPage() {
  const can = useCan();
  const [f, setF] = useState({ userId: "", entityType: "", from: "", to: "", validations: false, page: 1 });
  const users = useFetch<{ id: string; name: string }[]>(can.admin ? "/api/admin/users" : null);
  const { data, error, loading, reload } = useFetch<A>(can.admin ? `/api/audit-log${qs({ userId: f.userId || undefined, entityType: f.entityType || undefined, from: f.from || undefined, to: f.to || undefined, validations: f.validations ? "1" : undefined, page: f.page })}` : null);
  if (!can.admin) return <ErrorBox error={{ message: "Esta tela é só para administradores." } as Error} />;
  const set = (k: keyof typeof f, v: string | boolean | number) => setF((o) => ({ ...o, [k]: v, ...(k !== "page" ? { page: 1 } : {}) }));
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Auditoria</h1><p className="meta">Registro das operações e alterações: autor, data e hora, registro afetado e valores anteriores e novos. "Só validações e aprovações" mostra quem validou, aprovou, emitiu, publicou ou aceitou.</p></div></div>
      <div className="grid">
        <div className="c3"><SelectField label="Usuário" name="userId" value={f.userId} onChange={(v) => set("userId", v)} placeholder="Todos" options={(users.data ?? []).map((u) => [u.id, u.name] as [string, string])} /></div>
        <div className="c3"><SelectField label="Registro" name="entityType" value={f.entityType} onChange={(v) => set("entityType", v)} placeholder="Todos" options={(data?.entityTypes ?? []).map((t) => [t.value, t.label] as [string, string])} /></div>
        <div className="c2"><TextField label="De" name="from" type="date" value={f.from} onChange={(v) => set("from", v)} /></div>
        <div className="c2"><TextField label="Até" name="to" type="date" value={f.to} onChange={(v) => set("to", v)} /></div>
        <div className="c2" style={{ alignSelf: "end", paddingBottom: 10 }}><label className="checkline"><input type="checkbox" checked={f.validations} onChange={(e) => set("validations", e.target.checked)} /> Só validações e aprovações</label></div>
      </div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.items.length ? <Empty title="Nenhum registro" /> : (<>
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Quando</th><th>Quem</th><th>Registro</th><th>Operação</th><th>Valores</th></tr></thead>
          <tbody>{data.items.map((r) => (
            <tr key={r.id}>
              <td className="first">{fdt(r.at)}</td><td data-label="Quem">{r.user ?? "sistema"}</td>
              <td data-label="Registro">{r.entity}<div className="sub mono">{r.entityId.slice(0, 8)}</div></td>
              <td data-label="Operação">{r.validation ? <span className="badge badge-ok">{r.action}</span> : <span className="badge badge-plain">{r.action}</span>}</td>
              <td data-label="Valores" style={{ maxWidth: 520 }}>{r.changes ? <ul style={{ margin: 0, paddingLeft: 16 }}>{Object.entries(r.changes).slice(0, 12).map(([k, v]) => (
                <li key={k} className="sub" style={{ wordBreak: "break-word" }}><b>{k}</b>: {v && typeof v === "object" && !Array.isArray(v) && "from" in (v as object) ? <>{show((v as { from: unknown }).from)} → <b>{show((v as { to: unknown }).to)}</b></> : show(v)}</li>))}</ul> : "—"}</td>
            </tr>))}</tbody>
        </table></div>
        <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
      </>)}
    </div>
  );
}
