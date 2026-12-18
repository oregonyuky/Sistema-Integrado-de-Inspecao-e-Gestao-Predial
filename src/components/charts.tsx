"use client";
import type { ReactNode } from "react";
import Link from "next/link";

/**
 * Gráficos simples em SVG/HTML, sem biblioteca externa, nas cores do sistema.
 * Todos recebem dados prontos; nenhum faz requisição.
 */

export const CH = {
  steel: "#2f5d74", ok: "#3c7a5a", warn: "#b7831f", bad: "#a33a2c", off: "#9aa6ad", sky: "#7fa3b5", ink: "#1b2730", rule: "#dfe4e1",
} as const;
export const PRIORITY_COLORS = { P1: CH.bad, P2: CH.warn, P3: CH.sky, NONE: CH.off } as const;
export const PRIORITY_LABELS = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3", NONE: "Sem prioridade validada" } as const;

export type Slice = { label: string; value: number; color: string };
const fmt = (n: number) => n.toLocaleString("pt-BR");

export function ChartCard({ title, sub, children, wide }: { title: string; sub?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <section className="panel chartcard" style={{ padding: "14px 16px", minWidth: 0, ...(wide ? { gridColumn: "1 / -1" } : {}) }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>{title}</h2>
      {sub && <p className="sub" style={{ margin: "2px 0 0" }}>{sub}</p>}
      <div style={{ marginTop: 12 }}>{children}</div>
    </section>
  );
}

export function ChartGrid({ children, min = 320 }: { children: ReactNode; min?: number }) {
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))`, gap: 12 }}>{children}</div>;
}

export function Legend({ items, column }: { items: { label: string; color: string; value?: number | string }[]; column?: boolean }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: column ? "column" : "row", flexWrap: "wrap", gap: column ? 4 : "4px 14px", fontSize: 13 }}>
      {items.map((i) => (
        <li key={i.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: i.color, flex: "none" }} />
          <span>{i.label}{i.value !== undefined && <> <b>{typeof i.value === "number" ? fmt(i.value) : i.value}</b></>}</span>
        </li>))}
    </ul>
  );
}

export function Donut({ slices, center, centerSub, label, empty = "Sem dados." }: { slices: Slice[]; center?: string; centerSub?: string; label: string; empty?: string }) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (!total) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const r = 60; const c = 2 * Math.PI * r; let off = 0;
  const parts = slices.filter((s) => s.value > 0);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <svg width="150" height="150" viewBox="0 0 160 160" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
        {parts.map((s) => {
          const d = (c * s.value) / total; const gap = parts.length > 1 ? 2 : 0;
          const el = <circle key={s.label} cx="80" cy="80" r={r} fill="none" stroke={s.color} strokeWidth="22" strokeDasharray={`${Math.max(0, d - gap)} ${c - d + gap}`} strokeDashoffset={-off} transform="rotate(-90 80 80)"><title>{`${s.label}: ${s.value}`}</title></circle>;
          off += d; return el;
        })}
        <text x="80" y="82" textAnchor="middle" fontSize="26" fontWeight="600" fill={CH.ink}>{center ?? fmt(total)}</text>
        {centerSub && <text x="80" y="102" textAnchor="middle" fontSize="12" fill="#5f6e77">{centerSub}</text>}
      </svg>
      <div style={{ flex: 1, minWidth: 150 }}><Legend column items={slices.map((s) => ({ label: s.label, color: s.color, value: s.value }))} /></div>
    </div>
  );
}

export function HBars({ items, color = CH.steel, label, empty = "Sem dados.", labelWidth = "40%", linkHint = "Abrir" }: { items: { label: string; value: number; color?: string; href?: string }[]; color?: string; label: string; empty?: string; labelWidth?: string; linkHint?: string }) {
  if (!items.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  const linked = items.some((i) => i.href);
  const bar = (i: (typeof items)[number]) => (<>
    <span className="hbar-l" title={i.href ? undefined : i.label}>{i.label}</span>
    <span style={{ background: "var(--off-tint)", borderRadius: 3, height: 14 }}><span style={{ display: "block", width: `${(i.value / max) * 100}%`, minWidth: i.value ? 3 : 0, height: "100%", background: i.color ?? color, borderRadius: 3 }} /></span>
    <b style={{ textAlign: "right" }}>{fmt(i.value)}</b>
  </>);
  const cols = `minmax(90px, ${labelWidth}) 1fr 40px${linked ? " 12px" : ""}`;
  if (linked) return (
    <ul className="hbars-links" aria-label={label} style={{ display: "grid", gap: 2 }}>
      {items.map((i) => (
        <li key={i.href ?? i.label}>{i.href
          ? <Link href={i.href} className="hbar-row" style={{ gridTemplateColumns: cols }} data-tip={`${linkHint} ${i.label}`} aria-label={`${i.label}: ${fmt(i.value)}. ${linkHint} ${i.label}`}>{bar(i)}<span className="hbar-go" aria-hidden="true">›</span></Link>
          : <div className="hbar-row" style={{ gridTemplateColumns: cols }}>{bar(i)}<span /></div>}</li>))}
    </ul>
  );
  return (
    <div role="img" aria-label={`${label}: ${items.map((i) => `${i.label} ${i.value}`).join(", ")}`} style={{ display: "grid", gap: 6 }}>
      {items.map((i) => <div key={i.label} className="hbar-row" style={{ gridTemplateColumns: cols }}>{bar(i)}</div>)}
    </div>
  );
}

/** Barras empilhadas horizontais. `keys` define a ordem, rótulo e cor de cada parte. */
export function StackedBars({ rows, keys, label, empty = "Sem dados.", normalize }: { rows: { label: string; values: Record<string, number> }[]; keys: { key: string; label: string; color: string }[]; label: string; empty?: string; normalize?: boolean }) {
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const tot = (r: (typeof rows)[number]) => keys.reduce((s, k) => s + (r.values[k.key] ?? 0), 0);
  const max = Math.max(1, ...rows.map(tot));
  return (
    <div>
      <div role="img" aria-label={label} style={{ display: "grid", gap: 6 }}>
        {rows.map((r) => {
          const t = tot(r); const base = normalize ? Math.max(1, t) : max;
          return (
            <div key={r.label} style={{ display: "grid", gridTemplateColumns: "minmax(90px, 32%) 1fr 40px", gap: 8, alignItems: "center", fontSize: 13.5 }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.label}>{r.label}</span>
              <span style={{ display: "flex", gap: 1, height: 16, background: t ? undefined : "var(--off-tint)", borderRadius: 3, overflow: "hidden" }}>
                {keys.map((k) => (r.values[k.key] ? <span key={k.key} title={`${k.label}: ${r.values[k.key]}`} style={{ width: `${(r.values[k.key] / base) * 100}%`, background: k.color }} /> : null))}
              </span>
              <b style={{ textAlign: "right" }}>{fmt(t)}</b>
            </div>);
        })}
      </div>
      <div style={{ marginTop: 10 }}><Legend items={keys} /></div>
    </div>
  );
}

export function LineChart({ xs, series, label, height = 200, empty = "Sem dados." }: { xs: string[]; series: { label: string; values: number[]; color: string }[]; label: string; height?: number; empty?: string }) {
  if (!xs.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const W = 560; const H = height; const pl = 36; const pr = 24; const pb = 26; const pt = 10;
  const rawMax = Math.max(1, ...series.flatMap((s) => s.values));
  const step = Math.max(1, Math.ceil(rawMax / 4)); const max = step * 4;
  const sx = (i: number) => (xs.length === 1 ? (pl + W - pr) / 2 : pl + 12 + (i * (W - pl - pr - 24)) / (xs.length - 1));
  const sy = (v: number) => pt + (H - pb - pt) * (1 - v / max);
  const every = Math.ceil(xs.length / 8);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label={`${label}: ${series.map((s) => `${s.label} ${s.values.join(", ")}`).join("; ")}`}>
        {[0, 1, 2, 3, 4].map((t) => (<g key={t}><line x1={pl} x2={W - 8} y1={sy(t * step)} y2={sy(t * step)} stroke={CH.rule} /><text x={pl - 6} y={sy(t * step) + 4} textAnchor="end" fontSize="11" fill="#5f6e77">{t * step}</text></g>))}
        {xs.map((x, i) => (i % every === 0 || i === xs.length - 1 ? <text key={i} x={sx(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#5f6e77">{x}</text> : null))}
        {series.map((s) => (
          <g key={s.label}>
            {s.values.length > 1 && <polyline points={s.values.map((v, i) => `${sx(i)},${sy(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2.5" />}
            {s.values.map((v, i) => <circle key={i} cx={sx(i)} cy={sy(v)} r="3.5" fill={s.color}><title>{`${s.label} · ${xs[i]}: ${v}`}</title></circle>)}
          </g>))}
      </svg>
      <div style={{ marginTop: 6 }}><Legend items={series.map((s) => ({ label: s.label, color: s.color }))} /></div>
    </div>
  );
}

/** Gantt: cada linha tem barras (início → fim) e/ou marcos (datas). Datas ISO (AAAA-MM-DD). */
export type GanttRow = { label: string; href?: string; bars?: { start: string; end: string; color: string; title?: string }[]; marks?: { date: string; color: string; title?: string }[]; tag?: string };
const toT = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function Gantt({ rows, from, to, label, today, legend, empty = "Sem itens." }: { rows: GanttRow[]; from: string; to: string; label: string; today?: string; legend?: { label: string; color: string }[]; empty?: string }) {
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const W = 1100; const lw = 300; const top = 26; const rh = 26; const H = top + rh * rows.length + 16;
  const t0 = toT(from); const t1 = Math.max(toT(to), t0 + 864e5);
  const x = (iso: string) => lw + ((Math.min(Math.max(toT(iso), t0), t1) - t0) / (t1 - t0)) * (W - lw - 10);
  const months: string[] = [];
  const d = new Date(t0); d.setUTCDate(1);
  while (d.getTime() <= t1) { months.push(d.toISOString().slice(0, 10)); d.setUTCMonth(d.getUTCMonth() + 1); }
  const showYear = months.length > 12 || months.some((m) => m.slice(0, 4) !== months[0].slice(0, 4));
  const everyM = Math.ceil(months.length / 14);
  return (
    <div>
      <div style={{ overflowX: "auto" }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 720, height: "auto" }} role="img" aria-label={label}>
          {months.map((m, i) => (toT(m) >= t0 ? (
            <g key={m}><line x1={x(m)} x2={x(m)} y1={top - 6} y2={H - 14} stroke={CH.rule} />
              {i % everyM === 0 && <text x={x(m) + 4} y={14} fontSize="11.5" fill="#5f6e77">{MONTHS[Number(m.slice(5, 7)) - 1]}{showYear ? `/${m.slice(2, 4)}` : ""}</text>}</g>) : null))}
          {rows.map((r, j) => {
            const y = top + j * rh;
            const end = Math.max(0, ...(r.bars ?? []).map((b) => x(b.end)), ...(r.marks ?? []).map((m) => x(m.date) + 5));
            return (
              <g key={j}>
                <text x={0} y={y + 16} fontSize="12.5" fill={CH.ink}>{r.label.length > 44 ? `${r.label.slice(0, 43)}…` : r.label}<title>{r.label}</title></text>
                {(r.bars ?? []).map((b, k) => <rect key={k} x={x(b.start)} y={y + 4} width={Math.max(4, x(b.end) - x(b.start))} height={16} rx={3} fill={b.color}><title>{b.title ?? r.label}</title></rect>)}
                {(r.marks ?? []).map((m, k) => <circle key={`m${k}`} cx={x(m.date)} cy={y + 12} r={5} fill={m.color}><title>{m.title ?? m.date}</title></circle>)}
                {r.tag && (end + 6 + r.tag.length * 6.5 <= W ? <text x={end + 6} y={y + 16} fontSize="11.5" fill="#4a5a64">{r.tag}</text>
                  : <text x={end - 6} y={y + 16} fontSize="11.5" textAnchor="end" fill="#fafaf8" fontWeight="600">{r.tag}</text>)}
              </g>);
          })}
          {today && toT(today) >= t0 && toT(today) <= t1 && <g><line x1={x(today)} x2={x(today)} y1={top - 6} y2={H - 14} stroke={CH.bad} strokeWidth="2" strokeDasharray="4 3" /><text x={x(today) + 4} y={H - 2} fontSize="11" fill={CH.bad}>hoje</text></g>}
        </svg>
      </div>
      {legend && <div style={{ marginTop: 8 }}><Legend items={legend} /></div>}
    </div>
  );
}

const HEAT = ["#e6e9e7", "#e3ecf0", "#b9cfda", "#7fa3b5", "#2f5d74"];
export function Heatmap({ rows, cols, values, label, empty = "Sem dados." }: { rows: string[]; cols: string[]; values: number[][]; label: string; empty?: string }) {
  if (!rows.length || !cols.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const max = Math.max(1, ...values.flat());
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  return (
    <div>
      <div style={{ overflowX: "auto" }}>
        <table aria-label={label} style={{ borderCollapse: "separate", borderSpacing: 4, fontSize: 13, width: cols.length > 4 ? "100%" : "auto", minWidth: Math.min(Math.max(360, 140 + cols.length * 110), 140 + cols.length * 160) }}>
          <thead><tr><th scope="col" /> {cols.map((c) => <th key={c} scope="col" style={{ fontWeight: 600, color: "var(--ink-2)", padding: 4 }}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r}><th scope="row" style={{ textAlign: "left", fontWeight: 600, color: "var(--ink-2)", paddingRight: 8, whiteSpace: "nowrap" }}>{r}</th>
              {cols.map((c, j) => { const v = values[i][j]; const l = level(v); return <td key={c} title={`${r} × ${c}: ${v}`} style={{ background: HEAT[l], color: l >= 4 ? "#fafaf8" : CH.ink, textAlign: "center", height: 36, borderRadius: 3, fontWeight: 600 }}>{v || "–"}</td>; })}</tr>))}</tbody>
        </table>
      </div>
      <div className="sub" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>Menos {HEAT.map((c) => <span key={c} aria-hidden="true" style={{ width: 22, height: 12, background: c, borderRadius: 2 }} />)} Mais</div>
    </div>
  );
}
