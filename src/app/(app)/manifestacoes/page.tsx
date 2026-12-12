"use client";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { FormModal, type Field, type FormState } from "@/components/FormModal";
import { Empty, ErrorBox, Loading, StatusBadge, TextField, opts, useAction, useCan, useDebounced, useFetch } from "@/ui/kit";
import { classificationKindLabels } from "@/lib/labels";

type Kind = keyof typeof classificationKindLabels;
type Cls = { id: string; code: string; name: string; kind: Kind; description: string | null; level: number | null; status: "ACTIVE" | "INACTIVE" };
type Man = { id: string; code: string; name: string; description: string | null; typicalCauses: string | null; status: "ACTIVE" | "INACTIVE"; classifications: Cls[] };
const str = (x: unknown) => (x === null || x === undefined ? "" : String(x));

const KIND_ORDER: Kind[] = ["SEVERITY", "ORIGIN", "RISK", "URGENCY", "OTHER"];
const DEFAULT_COLS: Kind[] = ["SEVERITY", "ORIGIN", "URGENCY"];
const LEVELED = new Set<Kind>(["SEVERITY", "RISK", "URGENCY"]);
const levelLabels: Record<string, string> = { "1": "1 — baixo", "2": "2 — médio", "3": "3 — alto", "4": "4 — crítico" };

/** Dentro da coluna da dimensão, "Gravidade alta" vira "Alta" e "Origem: uso" vira "Uso". */
function shortName(kind: Kind, name: string) {
  const pre = classificationKindLabels[kind];
  const re = new RegExp(`^${pre}\\s*[:\\-–]?\\s+`, "i");
  if (!re.test(name)) return name;
  const rest = name.replace(re, "");
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : name;
}

function Level({ c }: { c: Cls }) {
  const name = shortName(c.kind, c.name);
  if (!c.level) return <span>{name}</span>;
  return (
    <span className={`lvl lvl-${c.level}`} title={`Nível ${c.level} de 4`}>
      {name}
      <span className="lvl-bar" aria-hidden="true">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= c.level! ? "on" : undefined} />)}</span>
      <span className="sr-only">nível {c.level} de 4</span>
    </span>
  );
}

export default function ManifestationsPage() {
  const can = useCan(); const { busy, run } = useAction();
  const [tab, setTab] = useState<"man" | "cls">("man");
  const [q, setQ] = useState(""); const dq = useDebounced(q); const [inactive, setInactive] = useState(false);
  const st = inactive ? undefined : "ACTIVE";
  const mans = useFetch<Man[]>(`/api/manifestations${qs({ q: dq, status: st })}`);
  const clss = useFetch<Cls[]>(`/api/classifications${qs({ status: inactive ? undefined : "ACTIVE" })}`);
  const allActive = useFetch<Cls[]>("/api/classifications?status=ACTIVE");
  const [state, setState] = useState<FormState>(undefined);
  const [editing, setEditing] = useState<{ id: string; status: "ACTIVE" | "INACTIVE" } | null>(null);

  const manFields: Field[] = [
    { name: "code", label: "Código", required: true, maxLength: 40, span: 4 },
    { name: "name", label: "Nome da manifestação", required: true, maxLength: 200, span: 8, hint: "Ex.: Fissura, corrosão, infiltração" },
    { name: "description", label: "Descrição", kind: "area", maxLength: 4000 },
    { name: "typicalCauses", label: "Causas típicas", kind: "area", maxLength: 4000 },
    { name: "classificationIds", label: "Classificações aplicáveis", kind: "multi",
      options: [...(allActive.data ?? [])].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.level ?? 0) - (b.level ?? 0))
        .map((c) => [c.id, `${classificationKindLabels[c.kind]}: ${shortName(c.kind, c.name)}${c.level ? ` (nível ${c.level})` : ""}`]) },
  ];
  const clsFields: Field[] = [
    { name: "code", label: "Código", required: true, maxLength: 40, span: 4 },
    { name: "kind", label: "Dimensão", kind: "select", required: true, options: opts(classificationKindLabels), span: 8 },
    { name: "name", label: "Nome", required: true, maxLength: 200, span: 8, hint: "Ex.: Alta, Média, Imediata, Falta de manutenção" },
    { name: "level", label: "Nível (1 a 4)", kind: "select", options: opts(levelLabels), span: 4, hint: "Só para gravidade, risco e urgência. Define a barra e a cor na tabela." },
    { name: "description", label: "Descrição", kind: "area", maxLength: 4000 },
  ];
  const reloadAll = () => { mans.reload(); clss.reload(); allActive.reload(); };
  const base = tab === "man" ? "manifestations" : "classifications";
  const toggle = async (id: string, active: boolean) => { await run(() => api(`/api/${base}/${id}/${active ? "deactivate" : "reactivate"}`, { method: "POST" }), active ? "Desativado." : "Reativado."); reloadAll(); };
  const submit = (v: Record<string, string | boolean | string[]>, id?: string) => id ? api(`/api/${base}/${id}`, { method: "PUT", body: v }) : api(`/api/${base}`, { body: v });
  const list = tab === "man" ? mans : clss;

  // Uma coluna por dimensão: Gravidade, Origem e Urgência sempre; Risco e Outra quando estiverem em uso.
  const used = new Set((mans.data ?? []).flatMap((m) => m.classifications.map((c) => c.kind)));
  const cols = KIND_ORDER.filter((k) => DEFAULT_COLS.includes(k) || used.has(k));

  const openMan = (m: Man) => {
    setEditing({ id: m.id, status: m.status });
    setState({ id: m.id, values: { code: m.code, name: m.name, description: str(m.description), typicalCauses: str(m.typicalCauses), classificationIds: m.classifications.map((c) => c.id) } });
  };
  const openCls = (c: Cls) => {
    setEditing({ id: c.id, status: c.status });
    setState({ id: c.id, values: { code: c.code, kind: c.kind, name: c.name, level: str(c.level), description: str(c.description) } });
  };
  const close = () => { setState(undefined); setEditing(null); };

  return (
    <>
      <div className="pagehead"><div><h1>Manifestações patológicas</h1><p className="meta">Biblioteca de manifestações (o que se observa) e de classificações técnicas (como se qualifica: gravidade, origem, risco, urgência). São cadastros distintos que podem ser relacionados.</p></div>
        {can.write && <button className="btn btn-primary" onClick={() => { setEditing(null); setState(tab === "man" ? { values: { code: "", name: "", description: "", typicalCauses: "", classificationIds: [] } } : { values: { code: "", kind: "", name: "", level: "", description: "" } }); }}>{tab === "man" ? "Nova manifestação" : "Nova classificação"}</button>}</div>
      <nav className="tabs" aria-label="Biblioteca">
        <button type="button" aria-selected={tab === "man"} onClick={() => setTab("man")}>Manifestações</button>
        <button type="button" aria-selected={tab === "cls"} onClick={() => setTab("cls")}>Classificações técnicas</button>
      </nav>
      <div className="toolbar">
        {tab === "man" && <TextField label="Buscar" name="q" value={q} onChange={setQ} placeholder="Nome ou código" />}
        <label className="checkline"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativos</label>
      </div>
      {list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : list.loading && !list.data ? <Loading /> : !list.data?.length ? <Empty title="Nada cadastrado">{can.write ? "Use o botão no topo para cadastrar." : "Nenhum registro."}</Empty> : (
        <div className="tablewrap"><table className="t stack">
          {tab === "man" ? (<>
            <thead><tr><th>Manifestação</th>{cols.map((k) => <th key={k}>{classificationKindLabels[k]}</th>)}<th>Situação</th></tr></thead>
            <tbody>{(mans.data ?? []).map((m) => (
              <tr key={m.id} style={m.status === "INACTIVE" ? { opacity: 0.65 } : undefined}>
                <td className="first">
                  {can.write ? <button type="button" className="linkbtn" onClick={() => openMan(m)} aria-label={`Editar ${m.name}`}>{m.name}</button> : <b>{m.name}</b>}
                  <div className="sub mono">{m.code}</div>
                  {m.description && <div className="sub">{m.description}</div>}
                </td>
                {cols.map((k) => {
                  const vals = m.classifications.filter((c) => c.kind === k).sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
                  return <td key={k} className="dim" data-label={classificationKindLabels[k]}>
                    {vals.length ? <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>{vals.map((c) => LEVELED.has(k) ? <Level key={c.id} c={c} /> : <span key={c.id} style={{ fontWeight: 500 }}>{shortName(k, c.name)}</span>)}</span>
                      : <span className="muted" aria-label="Não classificado">—</span>}
                  </td>;
                })}
                <td data-label="Situação"><StatusBadge status={m.status} /></td>
              </tr>))}</tbody></>) : (<>
            <thead><tr><th>Classificação</th><th>Dimensão</th><th>Nível</th><th>Situação</th></tr></thead>
            <tbody>{(clss.data ?? []).map((c) => (
              <tr key={c.id} style={c.status === "INACTIVE" ? { opacity: 0.65 } : undefined}>
                <td className="first">{can.write ? <button type="button" className="linkbtn" onClick={() => openCls(c)} aria-label={`Editar ${c.name}`}>{c.name}</button> : <b>{c.name}</b>}
                  <div className="sub mono">{c.code}</div>{c.description && <div className="sub">{c.description}</div>}</td>
                <td data-label="Dimensão">{classificationKindLabels[c.kind]}</td>
                <td data-label="Nível">{c.level ? <Level c={{ ...c, name: `Nível ${c.level}` }} /> : <span className="muted">—</span>}</td>
                <td data-label="Situação"><StatusBadge status={c.status} /></td>
              </tr>))}</tbody></>)}
        </table></div>)}
      {can.write && list.data?.length ? <p className="hint" style={{ marginTop: 8 }}>Clique no nome para editar{tab === "man" ? "" : " a classificação"} ou desativar.</p> : null}
      <FormModal title={`${state?.id ? "Editar" : "Nova"} ${tab === "man" ? "manifestação" : "classificação"}`} fields={tab === "man" ? manFields : clsFields} state={state} okMsg="Salvo com sucesso."
        onClose={close} onSaved={() => { close(); reloadAll(); }} submit={submit}
        extra={editing && <button type="button" className={`btn${editing.status === "ACTIVE" ? " btn-danger" : ""}`} disabled={busy}
          onClick={async () => { await toggle(editing.id, editing.status === "ACTIVE"); close(); }}>{editing.status === "ACTIVE" ? "Desativar" : "Reativar"}</button>} />
    </>
  );
}
