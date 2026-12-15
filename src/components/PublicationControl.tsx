"use client";
import { useState } from "react";
import { fdt } from "./field-ui";
import { FormModal, type FormState } from "./FormModal";
import { api } from "@/ui/api";
import { useCan, useFetch, useSession } from "@/ui/kit";

export const publicationStateLabels = { REQUESTED: "Aguardando aprovação", PUBLISHED: "Publicado ao cliente", REJECTED: "Publicação recusada", WITHDRAWN: "Publicação retirada" } as const;
export const publicationStateBadge = { REQUESTED: "badge-warn", PUBLISHED: "badge-ok", REJECTED: "badge-bad", WITHDRAWN: "badge-off" } as const;
type Pub = { id: string; state: keyof typeof publicationStateLabels; requestNote: string | null; requestedBy: string | null; requestedById: string; requestedAt: string; decidedBy: string | null; decidedAt: string | null; decisionNote: string | null; withdrawReason: string | null };

/** RF-157: situação da publicação de um item ao cliente, com pedido, aprovação/recusa e retirada. */
export function PublicationControl({ type, id, compact }: { type: "OCCURRENCE" | "PHOTO" | "ACTION" | "REPORT_REVISION"; id: string; compact?: boolean }) {
  const can = useCan(); const me = useSession();
  const { data, reload } = useFetch<Pub[]>(`/api/publications/state?type=${type}&id=${id}`);
  const [form, setForm] = useState<{ url: string; title: string; field: string; label: string; required: boolean } | null>(null);
  const [fs, setFs] = useState<FormState>(undefined);
  const cur = data?.[0];
  const active = cur && (cur.state === "REQUESTED" || cur.state === "PUBLISHED") ? cur : null;
  const canPublish = can.mod("PORTAL", "PUBLISH") && (!!active && (active.requestedById !== me.id || can.admin));
  const open = (url: string, title: string, field: string, label: string, required: boolean) => { setForm({ url, title, field, label, required }); setFs({ values: { [field]: "" } }); };
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      {active ? <span className={`badge ${publicationStateBadge[active.state]}`} title={active.state === "PUBLISHED" ? `Aprovado por ${active.decidedBy} em ${fdt(active.decidedAt)}` : `Pedido por ${active.requestedBy} em ${fdt(active.requestedAt)}`}>{publicationStateLabels[active.state]}</span>
        : cur ? <span className={`badge ${publicationStateBadge[cur.state]}`} title={cur.decisionNote ?? cur.withdrawReason ?? ""}>{publicationStateLabels[cur.state]}</span> : !compact && <span className="sub">Não publicado ao cliente</span>}
      {can.write && can.mod("PORTAL", "EDIT") && !active && <button className="btn btn-sm btn-quiet" onClick={() => open("/api/publications", "Solicitar publicação ao cliente", "note", "Observação para quem aprova", false)}>Solicitar publicação</button>}
      {canPublish && active?.state === "REQUESTED" && <>
        <button className="btn btn-sm" onClick={() => open(`/api/publications/${active.id}/approve`, "Aprovar publicação", "note", "Observação", false)}>Aprovar</button>
        <button className="btn btn-sm btn-quiet" onClick={() => open(`/api/publications/${active.id}/reject`, "Recusar publicação", "note", "Motivo da recusa", true)}>Recusar</button></>}
      {can.write && can.mod("PORTAL", "EDIT") && active && <button className="btn btn-sm btn-quiet" onClick={() => open(`/api/publications/${active.id}/withdraw`, active.state === "PUBLISHED" ? "Retirar do portal" : "Cancelar pedido", "reason", "Motivo", true)}>{active.state === "PUBLISHED" ? "Retirar" : "Cancelar pedido"}</button>}
      {form && <FormModal title={form.title} state={fs} okMsg="Registrado." onClose={() => { setFs(undefined); setForm(null); }} onSaved={() => { setFs(undefined); setForm(null); reload(); }}
        fields={[{ name: form.field, label: form.label, kind: "area", required: form.required, maxLength: 2000 }]}
        submit={(v) => api(form.url, { body: form.url === "/api/publications" ? { entityType: type, entityId: id, note: v.note } : v })} />}
    </span>
  );
}
