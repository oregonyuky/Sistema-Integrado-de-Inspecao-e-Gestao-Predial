"use client";
import { useState } from "react";
import { fdt } from "./field-ui";
import { api, ApiError } from "@/ui/api";
import { TextArea, useFetch, useToast } from "@/ui/kit";

type C = { id: string; body: string; author: string | null; fromClient: boolean; at: string };

/** RF-149: conversa entre cliente e engenharia sobre um empreendimento, ocorrência, ação ou solicitação. */
export function CommentsPanel({ type, id, title = "Comentários", canPost = true }: { type: "PROJECT" | "OCCURRENCE" | "ACTION" | "REQUEST"; id: string; title?: string; canPost?: boolean }) {
  const toast = useToast();
  const { data, reload } = useFetch<C[]>(`/api/portal/comments?type=${type}&id=${id}`);
  const [body, setBody] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (!body.trim()) return setErr("Escreva a mensagem.");
    setBusy(true);
    try { await api("/api/portal/comments", { body: { entityType: type, entityId: id, body } }); setBody(""); setErr(""); toast.ok("Mensagem enviada."); reload(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Não foi possível enviar."); }
    setBusy(false);
  }
  return (
    <section className="panel">
      <div className="sectionhead"><h2>{title}</h2></div>
      {!data?.length ? <p className="muted">Nenhuma mensagem.</p> : <ul className="rowlist">{data.map((c) => (
        <li key={c.id} style={{ display: "block", borderLeft: `3px solid ${c.fromClient ? "#c99a2e" : "var(--steel, #2f5d7c)"}`, paddingLeft: 10 }}>
          <div className="prewrap">{c.body}</div><div className="who">{c.author} · {c.fromClient ? "cliente" : "equipe técnica"} · {fdt(c.at)}</div>
        </li>))}</ul>}
      {canPost && <form onSubmit={send} style={{ marginTop: 10 }}>
        <TextArea label="Nova mensagem" name={`msg-${type}`} value={body} onChange={(v) => { setBody(v); setErr(""); }} error={err} maxLength={4000} />
        <button className="btn btn-primary" disabled={busy} style={{ marginTop: 6 }}>Enviar</button>
      </form>}
    </section>
  );
}
