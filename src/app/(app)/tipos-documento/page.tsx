"use client";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { FormModal, type Field, type FormState } from "@/components/FormModal";
import { Empty, ErrorBox, Loading, StatusBadge, opts, useAction, useCan, useFetch } from "@/ui/kit";
import { documentCategoryLabels } from "@/lib/labels";

export type DocType = { id: string; code: string; name: string; category: keyof typeof documentCategoryLabels; description: string | null; requiresExpiry: boolean; inDefaultChecklist: boolean; builtin: boolean; status: "ACTIVE" | "INACTIVE" };
const fields: Field[] = [
  { name: "name", label: "Nome", required: true, maxLength: 200, span: 8, hint: "Ex.: Projeto de gás, Laudo de estanqueidade" },
  { name: "category", label: "Classe", kind: "select", required: true, options: opts(documentCategoryLabels), span: 4 },
  { name: "description", label: "Descrição", kind: "area", maxLength: 2000 },
  { name: "requiresExpiry", label: "Tem prazo de validade (o sistema avisa quando vencer)", kind: "check" },
  { name: "inDefaultChecklist", label: "Entra no checklist padrão dos empreendimentos", kind: "check" },
];

/** RF-026: tipos de documento da organização, classificados em projeto, manual, laudo, ART, RRT, certificado ou outro. */
export default function DocumentTypesPage() {
  const can = useCan(); const { busy, run } = useAction();
  const [inactive, setInactive] = useState(false);
  const { data, error, loading, reload } = useFetch<DocType[]>(`/api/document-types${qs({ status: inactive ? undefined : "ACTIVE" })}`);
  const [state, setState] = useState<FormState>(undefined);
  const cats = Object.keys(documentCategoryLabels) as (keyof typeof documentCategoryLabels)[];
  return (
    <>
      <div className="pagehead"><div><h1>Tipos de documento</h1><p className="meta">Classificação usada no checklist e nos documentos de todos os empreendimentos. Os tipos padrão já vêm cadastrados; acrescente os da sua realidade.</p></div>
        {can.write && <button className="btn btn-primary" onClick={() => setState({ values: { name: "", category: "", description: "", requiresExpiry: false, inDefaultChecklist: false } })}>Novo tipo</button>}</div>
      <div className="toolbar"><label className="checkline"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativos</label></div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum tipo" /> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Tipo</th><th>Classe</th><th>Validade</th><th>Checklist padrão</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{cats.flatMap((c) => data.filter((t) => t.category === c)).map((t) => (
            <tr key={t.id} style={t.status === "INACTIVE" ? { opacity: 0.65 } : undefined}>
              <td className="first"><b>{t.name}</b>{t.builtin && <span className="badge badge-plain" style={{ marginLeft: 6 }}>padrão</span>}<div className="sub mono">{t.code}</div>{t.description && <div className="sub">{t.description}</div>}</td>
              <td data-label="Classe">{documentCategoryLabels[t.category]}</td>
              <td data-label="Validade">{t.requiresExpiry ? "Controla vencimento" : <span className="muted">—</span>}</td>
              <td data-label="Checklist padrão">{t.inDefaultChecklist ? "Sim" : <span className="muted">Não</span>}</td>
              <td data-label="Situação"><StatusBadge status={t.status} /></td>
              <td className="rowact">{can.write && <><button className="btn btn-quiet btn-sm" onClick={() => setState({ id: t.id, values: { name: t.name, category: t.category, description: t.description ?? "", requiresExpiry: t.requiresExpiry, inDefaultChecklist: t.inDefaultChecklist } })}>Editar</button>
                <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/document-types/${t.id}/${t.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), t.status === "ACTIVE" ? "Tipo desativado (documentos existentes são mantidos)." : "Tipo reativado."); reload(); }}>{t.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></>}</td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal title={state?.id ? "Editar tipo de documento" : "Novo tipo de documento"} fields={fields} state={state} okMsg="Tipo salvo."
        onClose={() => setState(undefined)} onSaved={() => { setState(undefined); reload(); }}
        submit={(v, id) => (id ? api(`/api/document-types/${id}`, { method: "PUT", body: v }) : api("/api/document-types", { body: v }))} />
    </>
  );
}
