"use client";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/ui/api";
import { Modal, SelectField, TextArea, TextField, opts, useFetch, useToast } from "@/ui/kit";
import { campaignRoleLabels } from "@/lib/field";

export type CampaignEdit = {
  id: string; title: string; scopeDescription: string; plannedStart: string; plannedEnd: string; notes: string | null;
  members: { userId: string; role: keyof typeof campaignRoleLabels }[];
  scopeAreas: { buildingId: string | null; locationId: string | null }[]; scopeSystems: { id: string }[];
};
type Tree = { buildings: { id: string; code: string; name: string; status: string }[]; locations: { id: string; buildingId: string | null; parentLocationId: string | null; name: string; locationType: string; floorOrder: number | null; status: string }[] };
type Sys = { systemId: string; code: string; name: string; selected: boolean };

/** RF-032: campanha com escopo (áreas e sistemas), datas e equipe. */
export function CampaignModal({ projectId, open, edit, onClose, onSaved }: { projectId: string; open: boolean; edit: CampaignEdit | null; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const users = useFetch<{ id: string; name: string; role: string }[]>(open ? "/api/users" : null);
  const tree = useFetch<Tree>(open ? `/api/projects/${projectId}/tree` : null);
  const systems = useFetch<Sys[]>(open ? `/api/projects/${projectId}/systems` : null);
  const [v, setV] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<{ userId: string; role: string }[]>([]);
  const [areas, setAreas] = useState<string[]>([]); // "b:<id>" ou "l:<id>"
  const [whole, setWhole] = useState(true);
  const [sys, setSys] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({}); const [top, setTop] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrs({}); setTop(""); setBusy(false);
    setV({ title: edit?.title ?? "", scopeDescription: edit?.scopeDescription ?? "", plannedStart: edit?.plannedStart ?? "", plannedEnd: edit?.plannedEnd ?? "", notes: edit?.notes ?? "" });
    setMembers(edit?.members.map((m) => ({ userId: m.userId, role: m.role })) ?? []);
    setAreas(edit?.scopeAreas.map((a) => (a.buildingId ? `b:${a.buildingId}` : `l:${a.locationId}`)) ?? []);
    setWhole(!edit || edit.scopeAreas.length === 0);
    setSys(edit?.scopeSystems.map((x) => x.id) ?? []);
    /* eslint-disable-next-line */
  }, [open]);
  // Nova campanha: todos os sistemas selecionados no empreendimento vêm marcados.
  useEffect(() => { if (open && !edit && systems.data) setSys(systems.data.filter((x) => x.selected).map((x) => x.systemId)); /* eslint-disable-next-line */ }, [open, systems.data]);
  useEffect(() => { if (open && !edit && users.data && !members.length) setMembers([{ userId: "", role: "LEAD" }]); /* eslint-disable-next-line */ }, [open, users.data]);

  const set = (k: string) => (x: string) => { setV((o) => ({ ...o, [k]: x })); setErrs((o) => ({ ...o, [k]: "" })); };
  const toggle = (arr: string[], fn: (x: string[]) => void, k: string) => fn(arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);
  const t = tree.data;
  const active = <T extends { status: string }>(x: T[] | undefined) => (x ?? []).filter((i) => i.status === "ACTIVE");
  const floorsOf = (bid: string) => active(t?.locations).filter((l) => l.buildingId === bid && !l.parentLocationId).sort((a, b) => (a.floorOrder ?? 0) - (b.floorOrder ?? 0));
  const topAreas = active(t?.locations).filter((l) => !l.buildingId && !l.parentLocationId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setTop("");
    const body = {
      ...v, members: members.filter((m) => m.userId),
      scopeAreas: whole ? [] : areas.map((a) => (a.startsWith("b:") ? { buildingId: a.slice(2) } : { locationId: a.slice(2) })),
      scopeSystemIds: sys,
    };
    if (!whole && !body.scopeAreas.length) { setBusy(false); setErrs({ scopeAreas: "Marque ao menos uma área ou escolha o empreendimento inteiro." }); return setTop("Revise os campos destacados."); }
    try {
      const r = edit ? await api<{ id: string }>(`/api/campaigns/${edit.id}`, { method: "PUT", body }) : await api<{ id: string }>(`/api/projects/${projectId}/campaigns`, { body });
      toast.ok(edit ? "Campanha atualizada. Gere o roteiro novamente se o escopo mudou." : "Campanha criada. Agora gere o roteiro.");
      onSaved(r.id);
    } catch (x) { if (x instanceof ApiError) { setErrs(x.fields); setTop(x.message); } else setTop("Não foi possível salvar."); setBusy(false); }
  }
  const userOpts = (users.data ?? []).map((u) => [u.id, u.name] as [string, string]);
  return (
    <Modal open={open} onClose={onClose} title={edit ? "Editar campanha" : "Nova campanha de inspeção"} onSubmit={submit} wide
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button></>}>
      {top && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}>{top}</div>}
      <div className="grid">
        <div style={{ gridColumn: "span 12" }}><TextField label="Título" name="title" required value={v.title ?? ""} onChange={set("title")} error={errs.title} maxLength={200} placeholder="Ex.: Inspeção predial 2026" /></div>
        <div className="c6"><TextField label="Início previsto" name="plannedStart" type="date" required value={v.plannedStart ?? ""} onChange={set("plannedStart")} error={errs.plannedStart} /></div>
        <div className="c6"><TextField label="Fim previsto" name="plannedEnd" type="date" required value={v.plannedEnd ?? ""} onChange={set("plannedEnd")} error={errs.plannedEnd} /></div>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Escopo" name="scopeDescription" required value={v.scopeDescription ?? ""} onChange={set("scopeDescription")} error={errs.scopeDescription} maxLength={4000} hint="O que será inspecionado, com que objetivo e o que fica de fora." /></div>

        <fieldset style={{ gridColumn: "span 12", border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Equipe (responsáveis) <span className="req">*</span></legend>
          {errs.members && <p className="err">{errs.members}</p>}
          {members.map((m, i) => (
            <div key={i} className="grid" style={{ alignItems: "end", marginBottom: 6 }}>
              <div className="c6"><SelectField label={`Pessoa ${i + 1}`} name={`member-${i}`} value={m.userId} placeholder="Selecione" options={userOpts}
                onChange={(x) => setMembers((a) => a.map((y, j) => (j === i ? { ...y, userId: x } : y)))} /></div>
              <div className="c4"><SelectField label="Função" name={`role-${i}`} value={m.role} options={opts(campaignRoleLabels)} onChange={(x) => setMembers((a) => a.map((y, j) => (j === i ? { ...y, role: x } : y)))} /></div>
              <div className="c2"><button type="button" className="btn btn-quiet btn-sm" onClick={() => setMembers((a) => a.filter((_, j) => j !== i))}>Remover</button></div>
            </div>))}
          <button type="button" className="btn btn-sm" onClick={() => setMembers((a) => [...a, { userId: "", role: "INSPECTOR" }])}>+ Adicionar pessoa</button>
          <p className="hint">Só a equipe registra dados no app de campo. Indique pelo menos um coordenador.</p>
        </fieldset>

        <fieldset className="c6" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Áreas</legend>
          {errs.scopeAreas && <p className="err">{errs.scopeAreas}</p>}
          <label className="checkline"><input type="radio" name="whole" checked={whole} onChange={() => setWhole(true)} /> Empreendimento inteiro</label>
          <label className="checkline"><input type="radio" name="whole" checked={!whole} onChange={() => setWhole(false)} /> Só as áreas marcadas</label>
          {!whole && <div className="scopebox">
            {active(t?.buildings).map((b) => (
              <div key={b.id}>
                <label className="checkline"><input type="checkbox" checked={areas.includes(`b:${b.id}`)} onChange={() => toggle(areas, setAreas, `b:${b.id}`)} /> <b>{b.name}</b> (inteiro)</label>
                {!areas.includes(`b:${b.id}`) && floorsOf(b.id).map((f) => (
                  <label key={f.id} className="checkline" style={{ marginLeft: 22 }}><input type="checkbox" checked={areas.includes(`l:${f.id}`)} onChange={() => toggle(areas, setAreas, `l:${f.id}`)} /> {f.name}</label>))}
              </div>))}
            {topAreas.map((l) => (
              <label key={l.id} className="checkline"><input type="checkbox" checked={areas.includes(`l:${l.id}`)} onChange={() => toggle(areas, setAreas, `l:${l.id}`)} /> {l.name}</label>))}
          </div>}
        </fieldset>
        <fieldset className="c6" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="lbl" style={{ fontWeight: 600, marginBottom: 6 }}>Sistemas <span className="req">*</span></legend>
          {errs.scopeSystemIds && <p className="err">{errs.scopeSystemIds}</p>}
          {!(systems.data ?? []).some((x) => x.selected) ? <p className="muted">Nenhum sistema selecionado no empreendimento (aba Sistemas).</p> :
            <div className="scopebox">{(systems.data ?? []).filter((x) => x.selected || sys.includes(x.systemId)).map((x) => (
              <label key={x.systemId} className="checkline"><input type="checkbox" checked={sys.includes(x.systemId)} onChange={() => toggle(sys, setSys, x.systemId)} /> {x.name}</label>))}</div>}
        </fieldset>
        <div style={{ gridColumn: "span 12" }}><TextArea label="Observações" name="notes" value={v.notes ?? ""} onChange={set("notes")} error={errs.notes} maxLength={4000} /></div>
      </div>
    </Modal>
  );
}
