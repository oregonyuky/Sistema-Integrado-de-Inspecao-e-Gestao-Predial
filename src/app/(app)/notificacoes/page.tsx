"use client";
import Link from "next/link";
import { fdt } from "@/components/field-ui";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, useAction, useFetch } from "@/ui/kit";

type N = { id: string; kind: string; title: string; body: string | null; link: string | null; read: boolean; at: string };

/** MOD-14 — RF-159: notificações internas. */
export default function NotificationsPage() {
  const { data, error, loading, reload } = useFetch<{ unread: number; items: N[] }>("/api/notifications");
  const { busy, run } = useAction();
  const read = async (ids: string[] | null) => { await run(() => api("/api/notifications/read", { body: ids ? { ids } : {} })); reload(); };
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Notificações</h1><p className="meta">Avisos de tarefas atribuídas, pedidos de validação e decisões de publicação.</p></div>
        {!!data?.unread && <button className="btn" disabled={busy} onClick={() => read(null)}>Marcar todas como lidas</button>}</div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.items.length ? <Empty title="Nenhuma notificação" /> : (
        <ul className="rowlist">{data.items.map((n) => (
          <li key={n.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", opacity: n.read ? 0.65 : 1 }}>
            <span>{!n.read && <span className="badge badge-info" style={{ marginRight: 6 }}>nova</span>}<b>{n.title}</b>{n.body && <div className="sub">{n.body}</div>}<div className="who">{fdt(n.at)}</div></span>
            <span className="actions">{n.link && <Link className="btn btn-sm" href={n.link} onClick={() => !n.read && read([n.id])}>Abrir</Link>}{!n.read && <button className="btn btn-sm btn-quiet" onClick={() => read([n.id])}>Lida</button>}</span>
          </li>))}</ul>)}
    </div>
  );
}
