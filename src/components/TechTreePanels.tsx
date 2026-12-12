"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "@/ui/api";
import { Modal, SelectField, StatusBadge, TextField, useAction, useConfirm, useFetch, useToast } from "@/ui/kit";
import type { CatItem } from "./catalog-types";
import type { L, Sel, TechTree, Tree } from "./structure-types";

const NEW = "__new__";

/** Caminho legível de uma localização: Bloco › Pavimento › … */
export function useLocLabel(tree: Tree | undefined) {
  return useMemo(() => {
    const m = new Map<string, string>(); if (!tree) return m;
    const lb = new Map(tree.locations.map((l) => [l.id, l])); const bn = new Map(tree.buildings.map((b) => [b.id, b.name]));
    const label = (l: L): string => { const p = l.parentLocationId ? lb.get(l.parentLocationId) : undefined; return p ? `${label(p)} › ${l.name}` : `${l.buildingId ? bn.get(l.buildingId) + " › " : ""}${l.name}`; };
    tree.locations.forEach((l) => m.set(l.id, label(l)));
    return m;
  }, [tree]);
}

/** Adiciona um sistema (NH03) a um pavimento ou área de primeiro nível. */
export function AddSystemModal({ location, tech, onClose, onSaved }: { location: L | null; tech: TechTree | undefined; onClose: () => void; onSaved: (id: string) => void }) {
  const open = !!location; const toast = useToast();
  const cat = useFetch<{ items: CatItem[] }>(open ? "/api/catalog?status=ACTIVE" : null);
  const [systemId, setSystemId] = useState(""); const [integ, setInteg] = useState(""); const [err, setErr] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setSystemId(""); setInteg(""); setErr({}); setTop(""); setBusy(false); } }, [open]);
  const used = new Set((tech?.locationSystems ?? []).filter((s) => s.locationId === location?.id && s.status === "ACTIVE").map((s) => s.systemId));
  const systems: [string, string][] = (cat.data?.items ?? []).filter((i) => i.kind === "SYSTEM" && !used.has(i.id)).map((i) => [i.id, `${i.name} (${i.code})`]);
  const isOpts: [string, string][] = (tech?.integratedSystems ?? []).filter((i) => i.systemId === systemId && i.status === "ACTIVE").map((i) => [i.id, i.name]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!systemId) return setErr({ systemId: "Selecione o sistema." });
    setBusy(true); setTop("");
    try {
      const r = await api<{ id: string }>(`/api/locations/${location!.id}/systems`, { body: { systemId, integratedSystemId: integ || null } });
      toast.ok("Sistema adicionado ao pavimento."); onSaved(r.id);
    } catch (x) { if (x instanceof ApiError) { setErr(x.fields); setTop(x.message); } setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={`Adicionar sistema — ${location?.name ?? ""}`} onSubmit={submit}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Adicionar"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        <div style={{ gridColumn: "span 12" }}><SelectField label="Sistema do catálogo (NH03)" name="systemId" required value={systemId} onChange={(v) => { setSystemId(v); setInteg(""); setErr({}); }} error={err.systemId}
          options={systems} placeholder={systems.length ? "Selecione" : "Nenhum sistema disponível no catálogo"} hint="O sistema passa a ser selecionado também no empreendimento." /></div>
        {systemId && <div style={{ gridColumn: "span 12" }}><SelectField label="Faz parte de um sistema integrado?" name="integratedSystemId" value={integ} onChange={setInteg} error={err.integratedSystemId}
          options={isOpts} placeholder="Não (pode vincular depois)" hint="Use para ligar este sistema ao mesmo sistema de outros pavimentos." /></div>}
      </div>
    </Modal>
  );
}

/** Detalhe dos níveis técnicos (NH03 sistema, NH04 tipo, NH05 componente) na árvore da estrutura. */
export function SystemDetail({ sel, tree, tech, projectId, editable, onChanged, onSelect, onNewComponent }: {
  sel: NonNullable<Sel>; tree: Tree; tech: TechTree; projectId: string; editable: boolean; onChanged: () => void; onSelect: (s: Sel) => void; onNewComponent: (lsId: string) => void;
}) {
  const locLabel = useLocLabel(tree); const confirm = useConfirm(); const toast = useToast(); const { busy, run } = useAction();
  const cat = new Map(tech.catalog.map((c) => [c.id, c]));
  const [newIS, setNewIS] = useState(false); const [isName, setIsName] = useState(""); const [isErr, setIsErr] = useState("");
  useEffect(() => { setNewIS(false); setIsName(""); setIsErr(""); }, [sel.id]);

  if (sel.kind === "c") {
    const c = tech.components.find((x) => x.id === sel.id); if (!c) return <p className="muted">Componente não encontrado.</p>;
    const ls = tech.locationSystems.find((x) => x.id === c.locationSystemId);
    return (<>
      <div className="path">{ls ? `${locLabel.get(ls.locationId)} › ${cat.get(ls.systemId)?.name} › ${cat.get(c.typeId)?.name}` : cat.get(c.typeId)?.name}</div>
      <h2>{c.name}</h2>
      <div className="tags"><span className="nh">NH05</span><span className="badge badge-plain mono">{c.publicCode}</span>{c.tag && <span className="badge badge-plain">Plaqueta {c.tag}</span>}<StatusBadge status={c.status} /></div>
      <p className="muted" style={{ marginBottom: 12 }}>A ficha do componente reúne a parametrização técnica, os critérios de inspeção, as fotos e o histórico.</p>
      <div className="actions"><Link className="btn btn-sm btn-primary" href={`/empreendimentos/${projectId}/componentes/${c.id}`}>Abrir ficha do componente</Link></div>
    </>);
  }

  const lsId = sel.kind === "t" ? sel.id.split("|")[0] : sel.id;
  const ls = tech.locationSystems.find((x) => x.id === lsId);
  if (!ls) return <p className="muted">Sistema não encontrado.</p>;
  const sys = cat.get(ls.systemId);
  const comps = tech.components.filter((c) => c.locationSystemId === ls.id);

  if (sel.kind === "t") {
    const typeId = sel.id.split("|")[1];
    const list = comps.filter((c) => c.typeId === typeId);
    return (<>
      <div className="path">{locLabel.get(ls.locationId)} › {sys?.name}</div>
      <h2>{cat.get(typeId)?.name}</h2>
      <div className="tags"><span className="nh">NH04</span><span className="badge badge-plain mono">{cat.get(typeId)?.code}</span><span className="badge badge-plain">{list.filter((c) => c.status === "ACTIVE").length} componente(s) ativo(s)</span></div>
      <ul className="rowlist">{list.map((c) => (
        <li key={c.id}><span><b>{c.name}</b> <span className="muted mono">{c.publicCode}</span></span>
          <span className="actions"><button className="btn btn-quiet btn-sm" onClick={() => onSelect({ kind: "c", id: c.id })}>Ver</button><Link className="btn btn-quiet btn-sm" href={`/empreendimentos/${projectId}/componentes/${c.id}`}>Ficha</Link></span></li>))}
      </ul>
      {editable && ls.status === "ACTIVE" && <div className="actions" style={{ marginTop: 12 }}><button className="btn btn-sm btn-primary" onClick={() => onNewComponent(ls.id)}>Novo componente</button></div>}
    </>);
  }

  const integ = tech.integratedSystems.find((i) => i.id === ls.integratedSystemId);
  const siblings = integ ? tech.locationSystems.filter((x) => x.integratedSystemId === integ.id && x.id !== ls.id) : [];
  const isOpts: [string, string][] = tech.integratedSystems.filter((i) => i.systemId === ls.systemId && (i.status === "ACTIVE" || i.id === ls.integratedSystemId)).map((i) => [i.id, i.status === "ACTIVE" ? i.name : `${i.name} (inativo)`]);
  const byType = [...new Set(comps.filter((c) => c.status === "ACTIVE").map((c) => c.typeId))].map((tid) => ({ tid, n: comps.filter((c) => c.typeId === tid && c.status === "ACTIVE").length }));

  async function link(v: string) {
    if (v === NEW) { setNewIS(true); return; }
    await run(() => api(`/api/location-systems/${ls!.id}`, { method: "PUT", body: { integratedSystemId: v || null, notes: ls!.notes } }), v ? "Sistema vinculado." : "Vínculo removido.");
    onChanged();
  }
  async function createIS() {
    if (!isName.trim()) return setIsErr("Informe o nome.");
    try {
      await api("/api/projects/" + projectId + "/integrated-systems", { body: { systemId: ls!.systemId, name: isName, memberIds: [ls!.id] } });
      toast.ok("Sistema integrado criado."); setNewIS(false); onChanged();
    } catch (x) { setIsErr(x instanceof ApiError ? (x.fields.name ?? x.message) : "Não foi possível salvar."); }
  }
  async function toggle() {
    if (ls!.status === "ACTIVE") {
      const r = await confirm({ title: `Remover ${sys?.name} deste local?`, danger: true, confirmLabel: "Remover", message: "O sistema deixa de aparecer neste pavimento. Só é possível remover quando não há componentes ativos nele. Nada é apagado." });
      if (!r.ok) return;
    }
    await run(() => api(`/api/location-systems/${ls!.id}/${ls!.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), ls!.status === "ACTIVE" ? "Sistema removido do local." : "Sistema reativado.");
    onChanged();
  }
  return (<>
    <div className="path">{locLabel.get(ls.locationId)}</div>
    <h2>{sys?.name}</h2>
    <div className="tags"><span className="nh">NH03</span><span className="badge badge-plain mono">{sys?.code}</span><StatusBadge status={ls.status} /></div>
    <dl className="kv">
      <dt>Componentes ativos</dt><dd>{byType.length ? byType.map((x) => `${cat.get(x.tid)?.name}: ${x.n}`).join(" · ") : "Nenhum"}</dd>
      <dt>Sistema integrado</dt><dd>{integ ? <>{integ.name}{siblings.length > 0 && <div className="sub muted">Continua em: {siblings.map((x) => locLabel.get(x.locationId)).join("; ")}</div>}</> : null}</dd>
    </dl>
    {editable && ls.status === "ACTIVE" && (<div style={{ margin: "12px 0" }}>
      <SelectField label="Vincular a um sistema integrado" name="integratedSystemId" value={newIS ? NEW : ls.integratedSystemId ?? ""} onChange={link} disabled={busy}
        options={[...isOpts, [NEW, "+ Novo sistema integrado…"]]} placeholder="Nenhum" hint="Reúne o mesmo sistema de vários pavimentos (ex.: Hidráulico Bloco 01)." />
      {newIS && <div className="panel" style={{ marginTop: 8, padding: 12, display: "grid", gap: 8 }}>
        <TextField label="Nome do sistema integrado" name="isName" value={isName} onChange={(v) => { setIsName(v); setIsErr(""); }} error={isErr} maxLength={200} autoFocus placeholder={`Ex.: ${sys?.name ?? "Hidráulico"} Bloco 01`} />
        <div className="actions"><button type="button" className="btn btn-sm btn-primary" onClick={createIS}>Criar e vincular</button><button type="button" className="btn btn-sm" onClick={() => setNewIS(false)}>Cancelar</button></div>
      </div>}
    </div>)}
    {editable && <div className="actions">
      {ls.status === "ACTIVE" && <button className="btn btn-sm btn-primary" onClick={() => onNewComponent(ls.id)}>Novo componente</button>}
      <button className={`btn btn-sm${ls.status === "ACTIVE" ? " btn-danger" : ""}`} disabled={busy} onClick={toggle}>{ls.status === "ACTIVE" ? "Remover do local" : "Reativar"}</button>
    </div>}
  </>);
}
