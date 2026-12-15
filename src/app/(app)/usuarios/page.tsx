"use client";
import { useState } from "react";
import { api } from "@/ui/api";
import { FormModal, type FormState } from "@/components/FormModal";
import { fdt } from "@/components/field-ui";
import { Empty, ErrorBox, Loading, StatusBadge, opts, useAction, useCan, useFetch, useSession } from "@/ui/kit";
import { profileLabels, type Profile } from "@/lib/permissions";

type U = { id: string; name: string; email: string; role: string; profile: Profile; readOnly: boolean; status: "ACTIVE" | "INACTIVE"; technicalReviewer: boolean; professionalRegistry: string | null; allProjects: boolean; projectIds: string[]; lastLoginAt: string | null };
type P = { id: string; code: string; name: string };

/** MOD-14 — RF-151/152/158: usuários, perfis e empreendimentos liberados. Só administrador. */
export default function UsersPage() {
  const can = useCan(); const me = useSession(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<U[]>(can.admin ? "/api/admin/users" : null);
  const projects = useFetch<{ items: P[] }>(can.admin ? "/api/projects?pageSize=100&status=ALL" : null);
  const [state, setState] = useState<FormState>(undefined);
  if (!can.admin) return <ErrorBox error={{ message: "Esta tela é só para administradores." } as Error} />;
  const isNew = !state?.id;
  const pmap = new Map((projects.data?.items ?? []).map((p) => [p.id, p]));
  return (
    <>
      <div className="pagehead"><div><h1>Usuários</h1><p className="meta">
        Perfis: <b>Administrador</b> (tudo), <b>Engenheiro</b> (elabora e emite), <b>Inspetor</b> (campo), <b>Revisor</b> (valida e publica; exige registro CREA/CAU) e <b>Cliente</b> (só o portal).
        Inspetores e clientes enxergam apenas os empreendimentos liberados. As permissões de cada perfil ficam em <a href="/permissoes">Permissões</a>.</p></div>
        <button className="btn btn-primary" onClick={() => setState({ values: { name: "", email: "", password: "", profile: "ENGINEER", readOnly: false, technicalReviewer: false, professionalRegistry: "", allProjects: true, projectIds: [] } })}>Novo usuário</button></div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum usuário" /> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Usuário</th><th>Perfil</th><th>Validação técnica</th><th>Empreendimentos</th><th>Último acesso</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{data.map((u) => (
            <tr key={u.id} style={u.status === "INACTIVE" ? { opacity: 0.65 } : undefined}>
              <td className="first"><b>{u.name}</b>{u.id === me.id && <span className="badge badge-plain" style={{ marginLeft: 6 }}>você</span>}<div className="sub">{u.email}</div></td>
              <td data-label="Perfil">{profileLabels[u.profile]}{u.readOnly && <span className="badge badge-off" style={{ marginLeft: 4 }}>consulta</span>}</td>
              <td data-label="Validação">{u.technicalReviewer ? <><span className="badge badge-ok">Autorizado</span> <span className="sub">{u.professionalRegistry}</span></> : <span className="muted">Não</span>}</td>
              <td data-label="Empreendimentos">{u.allProjects ? "Todos" : u.projectIds.length ? u.projectIds.map((id) => pmap.get(id)?.code ?? "…").join(", ") : <span className="badge badge-warn">nenhum liberado</span>}</td>
              <td data-label="Último acesso">{u.lastLoginAt ? fdt(u.lastLoginAt) : <span className="muted">Nunca</span>}</td>
              <td data-label="Situação"><StatusBadge status={u.status} /></td>
              <td className="rowact"><button className="btn btn-quiet btn-sm" onClick={() => setState({ id: u.id, values: { name: u.name, profile: u.profile, readOnly: u.readOnly, technicalReviewer: u.technicalReviewer, professionalRegistry: u.professionalRegistry ?? "", allProjects: u.allProjects, projectIds: u.projectIds } })}>Editar</button>
                {u.id !== me.id && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/admin/users/${u.id}/${u.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), u.status === "ACTIVE" ? "Usuário desativado: não consegue mais entrar." : "Usuário reativado."); reload(); }}>{u.status === "ACTIVE" ? "Desativar" : "Reativar"}</button>}</td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal wide title={isNew ? "Novo usuário" : "Editar usuário"} state={state} okMsg="Usuário salvo."
        fields={[
          { name: "name", label: "Nome", required: true, maxLength: 200 },
          ...(isNew ? [{ name: "email", label: "E-mail (login)", required: true, maxLength: 200, span: 6 as const }, { name: "password", label: "Senha inicial (mínimo 12 caracteres)", required: true, maxLength: 200, span: 6 as const, hint: "Repasse por um canal seguro." }] : []),
          { name: "profile", label: "Perfil", kind: "select", required: true, options: opts(profileLabels), span: 6 },
          { name: "professionalRegistry", label: "Registro profissional (CREA/CAU)", maxLength: 100, span: 6, hint: "Obrigatório para Revisor e para quem valida." },
          { name: "readOnly", label: "Somente consulta (não altera dados)", kind: "check", span: 6 },
          { name: "technicalReviewer", label: "Profissional autorizado a validar (prioridades, diagnósticos, execução)", kind: "check", span: 6 },
          { name: "allProjects", label: "Acessa todos os empreendimentos da organização", kind: "check" },
          { name: "projectIds", label: "Empreendimentos liberados (quando não acessa todos)", kind: "multi", options: (projects.data?.items ?? []).map((p) => [p.id, `${p.code} — ${p.name}`]) },
        ]}
        onClose={() => setState(undefined)} onSaved={() => { setState(undefined); reload(); }}
        submit={(v, id) => (id ? api(`/api/admin/users/${id}`, { method: "PUT", body: v }) : api("/api/admin/users", { body: v }))} />
    </>
  );
}
