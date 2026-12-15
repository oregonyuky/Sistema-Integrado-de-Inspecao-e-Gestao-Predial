"use client";
import { useState } from "react";
import { api, qs } from "@/ui/api";
import { FormModal, type Field, type FormState } from "@/components/FormModal";
import { fdate } from "@/components/doc-ui";
import { Empty, ErrorBox, Loading, StatusBadge, useAction, useCan, useFetch } from "@/ui/kit";

type Instrument = { id: string; code: string; name: string; manufacturer: string | null; model: string | null; serialNumber: string | null; calibratedOn: string | null; calibrationDueOn: string | null; certificateRef: string | null; notes: string | null; status: "ACTIVE" | "INACTIVE"; calibrationExpired: boolean };
const fields: Field[] = [
  { name: "code", label: "Código", required: true, maxLength: 40, span: 4, hint: "Ex.: TERM-01" },
  { name: "name", label: "Nome", required: true, maxLength: 200, span: 8, hint: "Ex.: Termovisor, Medidor de umidade, Trena laser" },
  { name: "manufacturer", label: "Fabricante", maxLength: 200, span: 4 },
  { name: "model", label: "Modelo", maxLength: 200, span: 4 },
  { name: "serialNumber", label: "Número de série", maxLength: 100, span: 4 },
  { name: "calibratedOn", label: "Calibrado em", kind: "date", span: 4 },
  { name: "calibrationDueOn", label: "Calibração válida até", kind: "date", span: 4 },
  { name: "certificateRef", label: "Certificado de calibração", maxLength: 200, span: 4 },
  { name: "notes", label: "Observações", kind: "area", maxLength: 2000 },
];
const s = (x: string | null) => x ?? "";

/** RF-043: instrumentos usados nas medições de campo. */
export default function InstrumentsPage() {
  const can = useCan(); const { busy, run } = useAction();
  const [inactive, setInactive] = useState(false);
  const { data, error, loading, reload } = useFetch<Instrument[]>(`/api/instruments${qs({ status: inactive ? "ALL" : undefined })}`);
  const [state, setState] = useState<FormState>(undefined);
  return (
    <>
      <div className="pagehead"><div><h1>Instrumentos</h1><p className="meta">Equipamentos de medição usados em campo. Cada medida registra o instrumento usado, e a calibração vencida aparece como alerta.</p></div>
        {can.write && <button className="btn btn-primary" onClick={() => setState({ values: Object.fromEntries(fields.map((f) => [f.name, ""])) })}>Novo instrumento</button>}</div>
      <div className="toolbar"><label className="checkline"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativos</label></div>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum instrumento">Cadastre os instrumentos para identificá-los nas medições de campo.</Empty> : (
        <div className="tablewrap"><table className="t stack">
          <thead><tr><th>Instrumento</th><th>Fabricante / modelo</th><th>Nº de série</th><th>Calibração</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{data.map((i) => (
            <tr key={i.id} style={i.status === "INACTIVE" ? { opacity: 0.65 } : undefined}>
              <td className="first"><b>{i.name}</b><div className="sub mono">{i.code}</div></td>
              <td data-label="Fabricante / modelo">{[i.manufacturer, i.model].filter(Boolean).join(" · ") || <span className="muted">—</span>}</td>
              <td data-label="Nº de série">{i.serialNumber ?? <span className="muted">—</span>}</td>
              <td data-label="Calibração"><div>{i.calibrationDueOn ? <span className={`badge ${i.calibrationExpired ? "badge-bad" : "badge-ok"}`}>{i.calibrationExpired ? "Vencida" : "Válida"} até {fdate(i.calibrationDueOn)}</span> : <span className="muted">Não informada</span>}
                {i.certificateRef && <div className="sub muted">Certificado {i.certificateRef}</div>}</div></td>
              <td data-label="Situação"><StatusBadge status={i.status} /></td>
              <td className="rowact">{can.write && <>{i.status === "ACTIVE" && <button className="btn btn-quiet btn-sm" onClick={() => setState({ id: i.id, values: { code: i.code, name: i.name, manufacturer: s(i.manufacturer), model: s(i.model), serialNumber: s(i.serialNumber), calibratedOn: s(i.calibratedOn), calibrationDueOn: s(i.calibrationDueOn), certificateRef: s(i.certificateRef), notes: s(i.notes) } })}>Editar</button>}
                <button className="btn btn-quiet btn-sm" disabled={busy} onClick={async () => { await run(() => api(`/api/instruments/${i.id}/${i.status === "ACTIVE" ? "deactivate" : "reactivate"}`, { method: "POST" }), i.status === "ACTIVE" ? "Instrumento desativado. As medições antigas continuam com ele." : "Instrumento reativado."); reload(); }}>{i.status === "ACTIVE" ? "Desativar" : "Reativar"}</button></>}</td>
            </tr>))}</tbody>
        </table></div>)}
      <FormModal title={state?.id ? "Editar instrumento" : "Novo instrumento"} fields={fields} state={state} okMsg="Instrumento salvo." wide
        onClose={() => setState(undefined)} onSaved={() => { setState(undefined); reload(); }}
        submit={(v, id) => (id ? api(`/api/instruments/${id}`, { method: "PUT", body: v }) : api("/api/instruments", { body: v }))} />
    </>
  );
}
