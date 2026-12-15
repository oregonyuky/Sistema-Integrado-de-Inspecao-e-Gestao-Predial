"use client";
import { api } from "@/ui/api";
import { ErrorBox, Loading, useAction, useCan, useFetch } from "@/ui/kit";
import { DEFAULT_MATRIX, MODULES, OPERATIONS, PROFILES, moduleLabels, operationLabels, profileLabels, type Module, type Operation, type Profile } from "@/lib/permissions";

type M = { matrix: Record<Profile, Partial<Record<Module, Operation[]>>>; overrides: { profile: Profile; module: Module; operation: Operation; allowed: boolean }[] };

/** MOD-14 — RF-153: matriz de permissões por perfil, módulo e operação. A API bloqueia o que estiver desligado. */
export default function PermissionsPage() {
  const can = useCan(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<M>(can.admin ? "/api/access-control/permissions" : null);
  if (!can.admin) return <ErrorBox error={{ message: "Esta tela é só para administradores." } as Error} />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  const toggle = async (profile: Profile, module: Module, operation: Operation, allowed: boolean) => { await run(() => api("/api/access-control/permissions", { method: "PUT", body: { profile, module, operation, allowed } }), "Permissão atualizada."); reload(); };
  return (
    <div className="stack">
      <div className="pagehead"><div><h1>Permissões</h1><p className="meta">
        Cada perfil tem um padrão. Ligue ou desligue uma operação para ajustar à sua organização (as células alteradas ficam marcadas). O bloqueio vale na API, não só nas telas.
        O administrador tem tudo e não é configurável; o cliente só acessa o portal. Usuários marcados como "somente consulta" ficam só com Consultar. A marca de profissional autorizado libera Validar em análise, ações e laudos.</p></div></div>
      <div className="tablewrap"><table className="t">
        <thead><tr><th>Módulo</th>{PROFILES.map((p) => <th key={p}>{profileLabels[p]}</th>)}</tr></thead>
        <tbody>{MODULES.map((m) => (
          <tr key={m}>
            <td className="first"><b>{moduleLabels[m]}</b></td>
            {PROFILES.map((p) => (
              <td key={p} style={{ verticalAlign: "top" }}>{OPERATIONS.map((op) => {
                const on = !!data.matrix[p][m]?.includes(op); const changed = data.overrides.some((o) => o.profile === p && o.module === m && o.operation === op);
                const fixed = p === "ADMINISTRATOR" || (p === "CLIENT" && m !== "PORTAL");
                return <label key={op} className="checkline" style={{ fontSize: 13, fontWeight: changed ? 700 : undefined }} title={changed ? `Ajustado (padrão: ${DEFAULT_MATRIX[p][m].includes(op) ? "sim" : "não"})` : "Padrão do perfil"}>
                  <input type="checkbox" checked={on} disabled={fixed || busy} onChange={(e) => toggle(p, m, op, e.target.checked)} /> {operationLabels[op]}{changed && " *"}</label>;
              })}</td>))}
          </tr>))}</tbody>
      </table></div>
    </div>
  );
}
