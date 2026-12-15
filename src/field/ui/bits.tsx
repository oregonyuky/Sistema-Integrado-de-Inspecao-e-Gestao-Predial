"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { idb } from "../db";
import type { FieldStore } from "../store";

export function useStore(s: FieldStore) {
  useSyncExternalStore(s.subscribe, s.getVersion, s.getVersion);
  return s;
}

/** Arquivo guardado no aparelho (se houver) ou o do servidor. */
export function useBlobUrl(id: string | null | undefined, fallback: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoke: string | null = null; let alive = true;
    (async () => {
      const b = id ? await idb.getFile(id).catch(() => undefined) : undefined;
      if (!alive) return;
      if (b) { revoke = URL.createObjectURL(b); setUrl(revoke); } else setUrl(fallback || null);
    })();
    return () => { alive = false; if (revoke) URL.revokeObjectURL(revoke); };
  }, [id, fallback]);
  return url;
}

/** Campo de texto com salvamento automático: grava no aparelho ao parar de digitar e ao sair do campo (RF-048). */
export function AutoText({ label, value, onCommit, area, disabled, placeholder, hint, error, type = "text", inputMode, maxLength, id }: {
  label: string; value: string | number | null | undefined; onCommit: (v: string) => void; area?: boolean; disabled?: boolean; placeholder?: string; hint?: string; error?: string;
  type?: string; inputMode?: "decimal" | "text" | "numeric"; maxLength?: number; id?: string;
}) {
  const ext = value === null || value === undefined ? "" : String(value);
  const [v, setV] = useState(ext);
  const focused = useRef(false); const timer = useRef<ReturnType<typeof setTimeout> | null>(null); const last = useRef(ext);
  useEffect(() => { if (!focused.current) { setV(ext); last.current = ext; } }, [ext]);
  const commit = (x: string) => { if (timer.current) clearTimeout(timer.current); timer.current = null; if (x !== last.current) { last.current = x; onCommit(x); } };
  const change = (x: string) => { setV(x); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => commit(x), 700); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const fid = id ?? `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  const props = {
    id: fid, className: `input${error ? " invalid" : ""}`, value: v, disabled, placeholder, maxLength, "aria-invalid": !!error || undefined,
    onFocus: () => { focused.current = true; }, onBlur: () => { focused.current = false; commit(v); },
  };
  return (
    <div className="field">
      <label htmlFor={fid} className="lbl">{label}</label>
      {area ? <textarea {...props} rows={3} onChange={(e) => change(e.target.value)} /> : <input {...props} type={type} inputMode={inputMode} onChange={(e) => change(e.target.value)} />}
      {error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Seg<T extends string>({ label, options, value, onChange, disabled, className }: { label: string; options: [T, string][]; value: T | null | undefined; onChange: (v: T) => void; disabled?: boolean; className?: string }) {
  return (
    <div role="group" aria-label={label} className={`seg ${className ?? ""}`}>
      {options.map(([k, l]) => <button key={k} type="button" data-v={k} aria-pressed={value === k} disabled={disabled} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

export const hhmm = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
export const dtl = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
/** datetime-local ⇄ ISO */
export const toLocalInput = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : "");
