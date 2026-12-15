"use client";
import { useState } from "react";
import { api } from "@/ui/api";
import { FormModal, type FormState } from "@/components/FormModal";
import { fdt } from "@/components/field-ui";
import { Empty, ErrorBox, Loading, StatusBadge, useAction, useCan, useFetch, useSession } from "@/ui/kit";
import { roleLabels } from "@/lib/labels";

type U = { id: string; name: string; email: string; role: keyof typeof roleLabels; status: "ACTIVE" | "INACTIVE"; technicalReviewer: boolean; professionalRegistry: string | null; lastLoginAt: string | null };
const roleOpts = Object.entries(roleLabels) as [string, string][];

/** Cadastro mínimo de usuários: equipe das campanhas e revisores técnicos que validam diagnósticos (RF-068). Só administrador. */
export default function UsersPage() {
  const can = useCan(); const me = useSession(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<U[]>(can.admin ? "/api/admin/users" : null);
  const [state, setState] = useState<FormState>(undefined);
  if (!can.admin) return <ErrorBox error={{ message: "Esta tela é só para administradores." } as Error} />;
  const isNew = !state?.id;
  return (
    <>
      <div className="pagehead"><div><h1>Usuários</h1><p className="meta">Quem acessa o sistema. Marque como revisor técnico os profissionais habilitados (com registro CREA/CAU) que podem aprovar diagnósticos.</p></div>
        <button className="btn btn-primary" onClick={() => setState({ values: { name: "", email: "", role: "EDITOR", password: "", technicalReviewer: false, professionalRegistry: "" } })}>Novo usuário</button></div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum usuário" /> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Usuário</th><th>Perfil</th><th>Revisor técnico</th><th>Último acesso</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{data.map((u) => (
            <tr key={u.id} style={u.status === "INACTIVE" ? { opacity: 0.65 } : undefined}>
              <td className="first"><b>{u.name}</b>{u.id === me.id && <span className="badge badge-plain" style={{ marginLeft: 6 }}>você</span>}<div className="sub">{u.email}</div></td>
              <td data-label="Perfil">{roleLabels[u.role]}</td>
              <td data-label="Revisor técnico">{u.technicalReviewer ? <><span className="badge badge-ok">Sim</span> <span className="sub">{u.professionalRegistry}</span></> : <span className="muted">Não</span>}</td>
              <td data-label="Último acesso">{u.lastLoginAt ? fdt(u.lastLoginAt) : <span className="muted">Nunca</span>}</td>
              <td data-label="Situação"><StatusBadge status={u.status} /></td>
              <td className="rowact"><button className="btn btn-quiet btn-sm" onClick={() => setState({ id: u.id, values: { name: u.name, role: u.role, technicalReviewer: u.technicalReviewer, professionalRegistry: u.professionalRegistry ?? "" } })}>Editar</button>
                {u.id !== me.id && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/admin/users/${u.id}/${u.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), u.status === "ACTIVE" ? "Usuário desativado: não consegue mais entrar." : "Usuário reativado."); reload(); }}>{u.status === "ACTIVE" ? "Desativar" : "Reativar"}</button>}</td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal title={isNew ? "Novo usuário" : "Editar usuário"} state={state} okMsg="Usuário salvo."
        fields={[
          { name: "name", label: "Nome", required: true, maxLength: 200 },
          ...(isNew ? [{ name: "email", label: "E-mail (login)", required: true, maxLength: 200 }, { name: "password", label: "Senha inicial (mínimo 12 caracteres)", required: true, maxLength: 200, hint: "Repasse à pessoa por um canal seguro. Ainda não há troca de senha pela tela." }] : []),
          { name: "role", label: "Perfil", kind: "select", required: true, options: roleOpts },
          { name: "technicalReviewer", label: "Revisor técnico: pode aprovar diagnósticos", kind: "check" },
          { name: "professionalRegistry", label: "Registro profissional (CREA/CAU)", maxLength: 100, hint: "Obrigatório para revisor técnico. Fica gravado em cada aprovação." },
        ]}
        onClose={() => setState(undefined)} onSaved={() => { setState(undefined); reload(); }}
        submit={(v, id) => (id ? api(`/api/admin/users/${id}`, { method: "PUT", body: v }) : api("/api/admin/users", { body: v }))} />
    </>
  );
}
