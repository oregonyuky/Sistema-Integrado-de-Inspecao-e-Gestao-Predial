"use client";
import Link from "next/link";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { useProject } from "@/components/ProjectContext";
import { FormModal, type FormState } from "@/components/FormModal";
import { fdate } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, SelectField, StatusBadge, opts, useAction, useCan, useConfirm, useFetch } from "@/ui/kit";
import { anamnesisCategoryLabels, anamnesisSourceLabels, historyCategoryLabels, interventionProgressLabels } from "@/lib/labels";
import { todayISO } from "@/lib/dates";

type Entry = {
  id: string; category: keyof typeof anamnesisCategoryLabels; title: string; description: string; occurredOn: string | null; periodText: string | null;
  source: keyof typeof anamnesisSourceLabels; informantName: string | null; informantRole: string | null; responsible: { id: string; name: string } | null;
  system: { id: string; name: string } | null; component: { id: string; publicCode: string; name: string } | null; recordedOn: string; status: "ACTIVE" | "INACTIVE";
};
type Hist = { id: string; category: keyof typeof historyCategoryLabels; title: string; occurredOn: string };
type Interv = { id: string; name: string; type: { name: string }; progress: keyof typeof interventionProgressLabels; startDate: string | null };
const s = (x: unknown) => (x === null || x === undefined ? "" : String(x));

/** RF-031: anamnese — relatos e levantamento do histórico de uso, manutenção e reformas. */
export default function AnamnesisPage() {
  const { project } = useProject(); const can = useCan(); const confirm = useConfirm(); const { busy, run } = useAction();
  const editable = can.write && project.status === "ACTIVE";
  const [category, setCategory] = useState(""); const [inactive, setInactive] = useState(false);
  const { data, error, loading, reload } = useFetch<Entry[]>(`/api/projects/${project.id}/anamnesis${qs({ category, status: inactive ? "ALL" : undefined })}`);
  const hist = useFetch<Hist[]>(`/api/projects/${project.id}/history?order=desc`);
  const interv = useFetch<Interv[]>(`/api/projects/${project.id}/interventions`);
  const resp = useFetch<{ id: string; name: string; companyName: string | null }[]>("/api/responsibles?status=ACTIVE");
  const systems = useFetch<{ systemId: string; name: string; selected: boolean }[]>(`/api/projects/${project.id}/systems`);
  const comps = useFetch<{ items: { id: string; publicCode: string; name: string }[] }>(`/api/projects/${project.id}/components?pageSize=100`);
  const [state, setState] = useState<FormState>(undefined);

  const open = (e?: Entry) => setState(e
    ? { id: e.id, values: { category: e.category, title: e.title, description: e.description, occurredOn: s(e.occurredOn), periodText: s(e.periodText), source: e.source, informantName: s(e.informantName), informantRole: s(e.informantRole), responsibleId: s(e.responsible?.id), systemId: s(e.system?.id), componentId: s(e.component?.id), recordedOn: e.recordedOn } }
    : { values: { category: "", title: "", description: "", occurredOn: "", periodText: "", source: "INTERVIEW", informantName: "", informantRole: "", responsibleId: "", systemId: "", componentId: "", recordedOn: todayISO() } });
  async function toggle(e: Entry) {
    if (e.status === "ACTIVE") { const r = await confirm({ title: `Desativar “${e.title}”?`, danger: true, confirmLabel: "Desativar", message: "O registro sai da lista, mas continua guardado." }); if (!r.ok) return; }
    await run(() => api(`/api/anamnesis/${e.id}/${e.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), e.status === "ACTIVE" ? "Registro desativado." : "Registro reativado."); reload();
  }
  const groups = (Object.keys(anamnesisCategoryLabels) as Entry["category"][]).map((c) => ({ c, items: (data ?? []).filter((e) => e.category === c) })).filter((g) => g.items.length);

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Levantamento do histórico de uso, manutenção e reformas, com os relatos dos responsáveis. Registre quem informou e de onde veio a informação.</p>
      <div className="cols">
        <div className="stack">
          <div className="toolbar">
            <SelectField label="Assunto" name="category" value={category} onChange={setCategory} options={opts(anamnesisCategoryLabels)} placeholder="Todos" />
            <label className="checkline"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativos</label>
            {editable && <button className="btn btn-primary" onClick={() => open()}>Novo registro</button>}
          </div>
          {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? (
            <Empty title="Nenhum registro de anamnese">{editable ? "Registre, por exemplo, o relato do síndico sobre infiltrações ou a rotina de manutenção informada pela administradora." : "Nada registrado."}</Empty>
          ) : groups.map((g) => (
            <section key={g.c} className="panel"><h2>{anamnesisCategoryLabels[g.c]} <span className="muted" style={{ fontWeight: 400 }}>({g.items.length})</span></h2>
              <ul className="rowlist">{g.items.map((e) => (
                <li key={e.id} style={{ display: "block", opacity: e.status === "ACTIVE" ? 1 : 0.6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <b>{e.title}</b>
                    <span className="actions">{e.status !== "ACTIVE" && <StatusBadge status="INACTIVE" />}{editable && <>{e.status === "ACTIVE" && <button className="btn btn-quiet btn-sm" onClick={() => open(e)}>Editar</button>}
                      <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => toggle(e)}>{e.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></>}</span>
                  </div>
                  <p className="prewrap" style={{ margin: "4px 0" }}>{e.description}</p>
                  <div className="sub muted">
                    {[e.occurredOn ? `Quando: ${fdate(e.occurredOn)}` : e.periodText ? `Quando: ${e.periodText}` : null,
                      `Fonte: ${anamnesisSourceLabels[e.source]}`,
                      e.responsible || e.informantName ? `Informado por: ${e.responsible?.name ?? e.informantName}${e.informantRole ? ` (${e.informantRole})` : ""}` : null,
                      e.system ? `Sistema: ${e.system.name}` : null, e.component ? `Componente: ${e.component.publicCode} ${e.component.name}` : null,
                      `Registrado em ${fdate(e.recordedOn)}`].filter(Boolean).join(" · ")}
                  </div>
                </li>))}</ul>
            </section>))}
        </div>
        <aside className="stack" aria-label="Outras fontes do histórico">
          <section className="panel"><h2>Já registrado em outras abas</h2>
            <p className="muted" style={{ marginBottom: 8 }}>Para não repetir informação: a anamnese complementa o Histórico e as Intervenções do empreendimento.</p>
            <h3>Histórico ({hist.data?.length ?? 0})</h3>
            {!hist.data?.length ? <p className="muted">Nenhum marco.</p> : <ul className="rowlist">{hist.data.slice(0, 6).map((h) => <li key={h.id}><span>{h.title}<div className="sub muted">{historyCategoryLabels[h.category]} · {fdate(h.occurredOn)}</div></span></li>)}</ul>}
            <Link className="btn btn-sm" href={`/empreendimentos/${project.id}/historico`} style={{ marginTop: 8 }}>Abrir Histórico</Link>
            <h3 style={{ marginTop: 14 }}>Intervenções ({interv.data?.length ?? 0})</h3>
            {!interv.data?.length ? <p className="muted">Nenhuma intervenção.</p> : <ul className="rowlist">{interv.data.slice(0, 6).map((i) => <li key={i.id}><span>{i.name}<div className="sub muted">{i.type.name} · {interventionProgressLabels[i.progress]}{i.startDate ? ` · ${fdate(i.startDate)}` : ""}</div></span></li>)}</ul>}
            <Link className="btn btn-sm" href={`/empreendimentos/${project.id}/intervencoes`} style={{ marginTop: 8 }}>Abrir Intervenções</Link>
          </section>
        </aside>
      </div>
      <FormModal title={state?.id ? "Editar registro de anamnese" : "Novo registro de anamnese"} state={state} okMsg="Registro salvo." wide
        fields={[
          { name: "category", label: "Assunto", kind: "select", required: true, options: opts(anamnesisCategoryLabels), span: 6 },
          { name: "source", label: "Fonte da informação", kind: "select", required: true, options: opts(anamnesisSourceLabels), span: 6 },
          { name: "title", label: "Título", required: true, maxLength: 200, hint: "Ex.: Infiltração recorrente na garagem" },
          { name: "description", label: "Relato / descrição", kind: "area", required: true, maxLength: 8000 },
          { name: "occurredOn", label: "Data do fato", kind: "date", span: 6 },
          { name: "periodText", label: "Ou período aproximado", maxLength: 100, span: 6, hint: "Ex.: desde 2022, verão de 2023" },
          { name: "responsibleId", label: "Responsável cadastrado que informou", kind: "select", options: (resp.data ?? []).map((r) => [r.id, r.companyName ? `${r.name} (${r.companyName})` : r.name]), span: 6 },
          { name: "informantName", label: "Ou nome de quem informou", maxLength: 200, span: 6 },
          { name: "informantRole", label: "Função de quem informou", maxLength: 200, span: 6, hint: "Ex.: síndico, zelador, morador" },
          { name: "recordedOn", label: "Registrado em", kind: "date", span: 6 },
          { name: "systemId", label: "Sistema relacionado", kind: "select", options: (systems.data ?? []).filter((x) => x.selected).map((x) => [x.systemId, x.name]), span: 6 },
          { name: "componentId", label: "Componente relacionado", kind: "select", options: (comps.data?.items ?? []).map((c) => [c.id, `${c.publicCode} ${c.name}`]), span: 6 },
        ]}
        onClose={() => setState(undefined)} onSaved={() => { setState(undefined); reload(); }}
        submit={(v, id) => { const b = { ...v, responsibleId: v.responsibleId || null, systemId: v.systemId || null, componentId: v.componentId || null }; return id ? api(`/api/anamnesis/${id}`, { method: "PUT", body: b }) : api(`/api/projects/${project.id}/anamnesis`, { body: b }); }} />
    </div>
  );
}
