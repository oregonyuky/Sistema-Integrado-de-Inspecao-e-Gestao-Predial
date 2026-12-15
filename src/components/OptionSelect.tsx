"use client";
import { useState } from "react";
import { api, ApiError, qs } from "@/ui/api";
import { SelectField, TextField, useCan, useFetch, useToast } from "@/ui/kit";

export type Opt = { id: string; code: string; name: string; builtin: boolean; status: "ACTIVE" | "INACTIVE" };
const NEW = "__new__";

/**
 * Seletor de uma lista da organização: mostra os itens prontos e os do usuário,
 * com "+ Novo…" no fim para cadastrar um item sem sair do formulário.
 * `fixed` = opções fixas do sistema exibidas antes (ex.: tipos padrão de área); `prefix` = prefixo do valor dos itens da lista.
 */
export function OptionSelect(p: {
  list: "LOCATION_TYPE" | "AREA_CATEGORY" | "INTERVENTION_TYPE" | "IRREGULARITY_TYPE"; label: string; name: string; value: string; onChange: (v: string) => void;
  newLabel: string; error?: string; required?: boolean; placeholder?: string; hint?: string; fixed?: [string, string][]; prefix?: string;
  keep?: { id: string; name: string } | null; disabled?: boolean;
}) {
  const can = useCan(); const toast = useToast();
  const { data, reload } = useFetch<Opt[]>(`/api/options${qs({ list: p.list, status: "ACTIVE" })}`);
  const [adding, setAdding] = useState(false); const [name, setName] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const pre = p.prefix ?? "";
  const items: [string, string][] = (data ?? []).map((o) => [pre + o.id, o.builtin ? o.name : `${o.name} (personalizado)`]);
  if (p.keep && !(data ?? []).some((o) => o.id === p.keep!.id)) items.push([pre + p.keep.id, `${p.keep.name} (inativo)`]);
  const options: [string, string][] = [...(p.fixed ?? []), ...items, ...(can.write && !p.disabled ? [[NEW, `+ ${p.newLabel}…`] as [string, string]] : [])];
  async function save() {
    if (!name.trim()) return setErr("Informe o nome.");
    setBusy(true); setErr("");
    try {
      const o = await api<Opt>("/api/options", { body: { list: p.list, name } });
      toast.ok(`“${o.name}” cadastrado e disponível para todos os empreendimentos.`);
      reload(); p.onChange(pre + o.id); setAdding(false); setName("");
    } catch (x) { setErr(x instanceof ApiError ? (x.fields.name ?? x.message) : "Não foi possível salvar."); }
    setBusy(false);
  }
  return (
    <div>
      <SelectField label={p.label} name={p.name} required={p.required} value={adding ? NEW : p.value} disabled={p.disabled}
        onChange={(v) => { if (v === NEW) { setAdding(true); setErr(""); } else { setAdding(false); p.onChange(v); } }}
        error={p.error} placeholder={p.placeholder ?? "Selecione"} options={options} hint={p.hint} />
      {adding && (
        <div className="panel" style={{ marginTop: 8, padding: 12, display: "grid", gap: 8 }}>
          <TextField label={p.newLabel} name={`${p.name}-new`} value={name} onChange={(v) => { setName(v); setErr(""); }} error={err} maxLength={120} autoFocus
            hint="Os itens que já existem não mudam. O novo item fica disponível para todos os empreendimentos." />
          <div className="actions">
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>{busy ? "Salvando…" : "Salvar"}</button>
            <button type="button" className="btn btn-sm" onClick={() => { setAdding(false); setName(""); }}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
