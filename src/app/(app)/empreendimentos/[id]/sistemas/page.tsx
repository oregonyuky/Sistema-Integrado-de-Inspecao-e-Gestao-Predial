"use client";
import Link from "next/link";
import { api } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { useState } from "react";
import { Empty, ErrorBox, Loading, StatusBadge, useAction, useCan, useConfirm, useFetch } from "@/ui/kit";
import { FormModal, type FormState } from "@/components/FormModal";
import { useLocLabel } from "@/components/TechTreePanels";
import type { TechTree, Tree } from "@/components/structure-types";

type Sys = { systemId: string; code: string; name: string; description: string | null; catalogStatus: "ACTIVE" | "INACTIVE"; selected: boolean; notes: string | null; selectedSince: string | null; componentCount: number };

export default function ProjectSystemsPage() {
  const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch<Sys[]>(`/api/projects/${project.id}/systems`);
  const tech = useFetch<TechTree>(`/api/projects/${project.id}/tech-tree`);
  const tree = useFetch<Tree>(`/api/projects/${project.id}/tree`);
  const locLabel = useLocLabel(tree.data);
  const [isModal, setIsModal] = useState<FormState>(undefined);
  const editable = can.write && project.status === "ACTIVE";
  async function select(s: Sys) { await run(() => api(`/api/projects/${project.id}/systems`, { body: { systemId: s.systemId } }), `${s.name} selecionado.`); reload(); }
  async function remove(s: Sys) {
    const r = await confirm({ title: `Remover “${s.name}” deste empreendimento?`, danger: true, confirmLabel: "Remover", message: "Novos componentes deste sistema não poderão mais ser cadastrados aqui. O catálogo não é alterado." });
    if (!r.ok) return;
    await run(() => api(`/api/projects/${project.id}/systems/${s.systemId}`, { method: "DELETE" }), "Sistema removido do empreendimento."); reload();
  }
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  const sel = (data ?? []).filter((s) => s.selected); const rest = (data ?? []).filter((s) => !s.selected && s.catalogStatus === "ACTIVE");
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Escolha, entre os sistemas do <Link href="/catalogo">catálogo técnico</Link>, quais existem neste empreendimento. Só é possível cadastrar componentes de sistemas selecionados.</p>
      <section className="panel"><h2>Sistemas do empreendimento ({sel.length})</h2>
        {sel.length === 0 ? <Empty title="Nenhum sistema selecionado">Selecione abaixo os sistemas presentes neste empreendimento.</Empty> : (
          <div className="tablewrap"><table className="t"><thead><tr><th>Código</th><th>Sistema</th><th>Componentes ativos</th><th><span className="sr-only">Ações</span></th></tr></thead><tbody>
            {sel.map((s) => (<tr key={s.systemId}><td className="mono">{s.code}</td><td><b>{s.name}</b>{s.catalogStatus === "INACTIVE" && <span className="badge badge-off badge-plain" style={{ marginLeft: 6 }}>inativo no catálogo</span>}</td>
              <td><Link href={`/empreendimentos/${project.id}/componentes?systemId=${s.systemId}`}>{s.componentCount}</Link></td>
              <td className="rowact">{editable && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => remove(s)}>Remover</button>}</td></tr>))}
          </tbody></table></div>)}
      </section>
      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><h2>Sistemas integrados ({(tech.data?.integratedSystems ?? []).length})</h2>
          {editable && <button className="btn btn-sm btn-primary" onClick={() => setIsModal({ values: { systemId: "", name: "", description: "", memberIds: [] } })}>Novo sistema integrado</button>}</div>
        <p className="muted" style={{ marginBottom: 10 }}>Cada pavimento tem os próprios sistemas e componentes. Um sistema integrado liga o mesmo sistema de pavimentos diferentes (ex.: o hidráulico do Térreo e do 1º pavimento), mostrando a continuidade.</p>
        {!(tech.data?.integratedSystems ?? []).length ? <p className="muted">Nenhum sistema integrado. Crie aqui ou pela Estrutura física, no sistema de um pavimento.</p> : (
          <ul className="rowlist">{tech.data!.integratedSystems.map((i) => {
            const members = tech.data!.locationSystems.filter((x) => x.integratedSystemId === i.id);
            return (<li key={i.id}><div style={{ minWidth: 0 }}><b>{i.name}</b> <span className="muted">· {tech.data!.catalog.find((c) => c.id === i.systemId)?.name}</span>
              <div className="sub muted">{members.length ? members.map((m) => locLabel.get(m.locationId)).join(" → ") : "Sem pavimentos vinculados"}</div>{i.description && <div className="sub">{i.description}</div>}</div>
              <span className="actions"><StatusBadge status={i.status} />{editable && <>
                <button className="btn btn-quiet btn-sm" onClick={() => setIsModal({ id: i.id, values: { name: i.name, description: i.description ?? "" } })}>Renomear</button>
                <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/integrated-systems/${i.id}/${i.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), i.status === "ACTIVE" ? "Desativado (os vínculos são mantidos)." : "Reativado."); tech.reload(); }}>{i.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></>}</span></li>);
          })}</ul>)}
      </section>
      <section className="panel"><h2>Disponíveis no catálogo ({rest.length})</h2>
        {rest.length === 0 ? <p className="muted">Todos os sistemas ativos do catálogo já estão selecionados{(data ?? []).length === 0 ? " (o catálogo ainda está vazio)" : ""}.</p> : (
          <div className="tablewrap"><table className="t"><tbody>
            {rest.map((s) => (<tr key={s.systemId}><td className="mono">{s.code}</td><td><b>{s.name}</b>{s.description && <div className="sub muted">{s.description}</div>}</td>
              <td className="rowact">{editable && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => select(s)}>Selecionar</button>}</td></tr>))}
          </tbody></table></div>)}
      </section>
      <FormModal title={isModal?.id ? "Renomear sistema integrado" : "Novo sistema integrado"} state={isModal} okMsg="Sistema integrado salvo."
        fields={isModal?.id ? [{ name: "name", label: "Nome", required: true, maxLength: 200 }, { name: "description", label: "Descrição", kind: "area", maxLength: 2000 }] : [
          { name: "systemId", label: "Sistema do catálogo", kind: "select", required: true, options: (tech.data?.catalog ?? []).filter((c) => c.kind === "SYSTEM").map((c) => [c.id, c.name]) },
          { name: "name", label: "Nome", required: true, maxLength: 200, hint: "Ex.: Hidráulico Bloco 01" },
          { name: "memberIds", label: "Sistemas dos pavimentos (marque os do mesmo sistema escolhido)", kind: "multi",
            options: (tech.data?.locationSystems ?? []).filter((x) => x.status === "ACTIVE").map((x) => [x.id, `${locLabel.get(x.locationId)} › ${tech.data!.catalog.find((c) => c.id === x.systemId)?.name}`]) },
          { name: "description", label: "Descrição", kind: "area", maxLength: 2000 }]}
        onClose={() => setIsModal(undefined)} onSaved={() => { setIsModal(undefined); tech.reload(); }}
        submit={(v, id) => id ? api(`/api/integrated-systems/${id}`, { method: "PUT", body: v }) : api(`/api/projects/${project.id}/integrated-systems`, { body: v })} />
    </div>
  );
}
