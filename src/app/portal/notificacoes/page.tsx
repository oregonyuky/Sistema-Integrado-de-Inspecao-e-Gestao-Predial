"use client";
import Link from "next/link";
import { fdt } from "@/components/field-ui";
import { api } from "@/ui/api";
import { Empty, ErrorBox, Loading, useFetch } from "@/ui/kit";

/** RF-147: avisos ao cliente (novas publicações, respostas e análise das solicitações). */
export default function PortalNotifications() {
  const { data, error, loading, reload } = useFetch<{ unread: number; items: { id: string; title: string; body: string | null; link: string | null; read: boolean; at: string }[] }>("/api/notifications");
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  return (
    <div className="stack">
      <div className="pagehead"><h1>Avisos</h1>{data.unread > 0 && <button className="btn" onClick={async () => { await api("/api/notifications/read", { body: {} }); reload(); }}>Marcar todos como lidos</button>}</div>
      {!data.items.length ? <Empty title="Nenhum aviso" /> : <ul className="rowlist">{data.items.map((n) => (
        <li key={n.id} style={{ opacity: n.read ? 0.65 : 1, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <span>{!n.read && <span className="badge badge-info" style={{ marginRight: 6 }}>novo</span>}<b>{n.title}</b>{n.body && <div className="sub">{n.body}</div>}<div className="who">{fdt(n.at)}</div></span>
          {n.link && <Link className="btn btn-sm" href={n.link} onClick={() => api("/api/notifications/read", { body: { ids: [n.id] } }).catch(() => {})}>Abrir</Link>}
        </li>))}</ul>}
    </div>
  );
}
