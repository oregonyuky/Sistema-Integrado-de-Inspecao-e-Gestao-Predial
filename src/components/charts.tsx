"use client";
import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";

/**
 * Gráficos simples em SVG/HTML, sem biblioteca externa, nas cores do sistema.
 * Todos recebem dados prontos; nenhum faz requisição.
 *
 * Dinâmica (toda em CSS + estado local):
 * - entram animados quando aparecem na tela (barras crescem, rosca se desenha, linha se traça, números contam);
 * - dica ao passar o mouse (ou ao focar pelo teclado) com valor e porcentagem, destacando o item;
 * - legenda clicável para esconder/mostrar uma categoria ou série, recalculando o gráfico;
 * - ao mudar os dados (filtros), passam suavemente do valor antigo para o novo.
 * Quem pede "reduzir movimento" no sistema e a impressão recebem o gráfico pronto, sem animação.
 */

export const CH = {
  steel: "#2f5d74", ok: "#3c7a5a", warn: "#b7831f", bad: "#a33a2c", off: "#9aa6ad", sky: "#7fa3b5", ink: "#1b2730", rule: "#dfe4e1",
} as const;
export const PRIORITY_COLORS = { P1: CH.bad, P2: CH.warn, P3: CH.sky, NONE: CH.off } as const;
export const PRIORITY_LABELS = { P1: "Prioridade 1", P2: "Prioridade 2", P3: "Prioridade 3", NONE: "Sem prioridade validada" } as const;

export type Slice = { label: string; value: number; color: string };
const fmt = (n: number) => n.toLocaleString("pt-BR");
const pct = (v: number, t: number) => (t ? `${(Math.round((v / t) * 1000) / 10).toLocaleString("pt-BR")}%` : "0%");
const delay = (i: number, step = 60, cap = 700) => ({ "--d": `${Math.min(i * step, cap)}ms` }) as React.CSSProperties;

function reducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Tip = { x: number; y: number; content: ReactNode } | null;
type TipHandlers = {
  onMouseEnter: (e: MouseEvent<Element>) => void; onMouseMove: (e: MouseEvent<Element>) => void; onMouseLeave: () => void;
  onFocus: (e: FocusEvent<Element>) => void; onBlur: () => void;
};

/**
 * Base de todo gráfico: marca quando ele entra na tela (para as animações começarem ali)
 * e controla a dica flutuante. `ref` vai no elemento raiz; `cls` nas classes dele.
 */
export function useChart() {
  const box = useRef<HTMLElement | null>(null);
  const [el, setEl] = useState<HTMLElement | null>(null);
  const ref = useCallback((n: HTMLElement | null) => { box.current = n; setEl(n); }, []);
  const [inView, setInView] = useState(false);
  const [tip, setTip] = useState<Tip>(null);

  useEffect(() => {
    if (!el || inView) return;
    if (typeof IntersectionObserver === "undefined" || reducedMotion()) { setInView(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setInView(true); io.disconnect(); } }, { threshold: 0, rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    const onPrint = () => setInView(true);
    window.addEventListener("beforeprint", onPrint);
    return () => { io.disconnect(); window.removeEventListener("beforeprint", onPrint); };
  }, [el, inView]);

  const at = useCallback((cx: number, cy: number, content: ReactNode) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const half = Math.min(110, r.width / 2);
    setTip({ x: Math.min(Math.max(cx - r.left, half), r.width - half), y: cy - r.top, content });
  }, []);
  const hide = useCallback(() => setTip(null), []);
  const bind = (content: ReactNode, on?: { enter?: () => void; leave?: () => void }): TipHandlers => ({
    onMouseEnter: (e) => { at(e.clientX, e.clientY, content); on?.enter?.(); },
    onMouseMove: (e) => at(e.clientX, e.clientY, content),
    onMouseLeave: () => { hide(); on?.leave?.(); },
    onFocus: (e) => { const b = e.currentTarget.getBoundingClientRect(); at(b.left + b.width / 2, b.top, content); on?.enter?.(); },
    onBlur: () => { hide(); on?.leave?.(); },
  });
  const tipNode = tip ? <div className="ch-tip" aria-hidden="true" style={{ left: tip.x, top: tip.y }}>{tip.content}</div> : null;
  return { ref, inView, cls: `ch${inView ? " ch-in" : ""}`, bind, at, hide, tip: tipNode };
}

/** Número que conta do valor anterior (ou zero) até o atual quando `run` fica verdadeiro. */
export function CountUp({ value, run = true, format = fmt, decimals = 0 }: { value: number; run?: boolean; format?: (n: number) => string; decimals?: number }) {
  const [shown, setShown] = useState<number | null>(null);
  const prev = useRef(0);
  useEffect(() => {
    if (!run) return;
    if (reducedMotion()) { setShown(value); prev.current = value; return; }
    const from = prev.current; const t0 = performance.now(); const dur = 750; let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      setShown(from + (value - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step); else prev.current = value;
    };
    raf = requestAnimationFrame(step);
    const onPrint = () => { cancelAnimationFrame(raf); setShown(value); prev.current = value; };
    window.addEventListener("beforeprint", onPrint);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("beforeprint", onPrint); prev.current = value; };
  }, [value, run]);
  const v = shown ?? 0;
  const p = 10 ** decimals;
  return <>{format(Math.round(v * p) / p)}</>;
}

/** Anima os números de um texto pronto (ex.: "12 · 45,5%"), mantendo o resto igual. */
const NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g;
export function CountText({ text, run = true }: { text: string; run?: boolean }) {
  const parts = text.split(NUM); const nums = text.match(NUM) ?? [];
  const [k, setK] = useState(0);
  useEffect(() => {
    if (!run) return;
    if (reducedMotion()) { setK(1); return; }
    const t0 = performance.now(); let raf = 0;
    const step = (t: number) => { const x = Math.min(1, (t - t0) / 750); setK(1 - Math.pow(1 - x, 3)); if (x < 1) raf = requestAnimationFrame(step); };
    setK(0); raf = requestAnimationFrame(step);
    const onPrint = () => { cancelAnimationFrame(raf); setK(1); };
    window.addEventListener("beforeprint", onPrint);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("beforeprint", onPrint); };
  }, [text, run]);
  return (<>
    <span className="sr-only">{text}</span>
    <span aria-hidden="true">{parts.map((p, i) => {
      const raw = nums[i];
      if (raw === undefined) return <span key={i}>{p}</span>;
      const dec = raw.includes(",") ? raw.split(",")[1].length : 0;
      const n = Number(raw.replace(/\./g, "").replace(",", "."));
      const s = (n * k).toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: raw.includes(".") });
      return <span key={i}>{p}{k >= 1 ? raw : s}</span>;
    })}</span>
  </>);
}

/** Esconde/mostra um item, sem deixar o gráfico vazio. */
function useHidden() {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const toggle = (key: string, all: string[]) => setHidden((h) => {
    const n = new Set(h);
    if (n.has(key)) n.delete(key);
    else if (all.filter((k) => !n.has(k)).length > 1) n.add(key);
    return n;
  });
  return { hidden, toggle };
}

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

type LegendItem = { label: string; color: string; value?: number | string };
/**
 * Legenda. Com `onToggle`, cada item vira um botão que esconde/mostra a categoria;
 * `onHot` destaca o item no gráfico enquanto o mouse (ou o foco) está nele.
 */
export function Legend({ items, column, hidden, onToggle, onHot }: { items: LegendItem[]; column?: boolean; hidden?: Set<string>; onToggle?: (label: string) => void; onHot?: (label: string | null) => void }) {
  const text = (i: LegendItem) => <>{i.label}{i.value !== undefined && <> <b>{typeof i.value === "number" ? fmt(i.value) : i.value}</b></>}</>;
  return (
    <ul className="ch-legend" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: column ? "column" : "row", flexWrap: "wrap", gap: column ? 4 : "4px 14px", fontSize: 13 }}>
      {items.map((i) => {
        const off = hidden?.has(i.label) ?? false;
        const sw = <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: i.color, flex: "none" }} />;
        return (
          <li key={i.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {onToggle
              ? <button type="button" className="ch-leg" aria-pressed={!off} title={off ? "Clique para mostrar" : "Clique para esconder"}
                  onClick={() => onToggle(i.label)} onMouseEnter={() => onHot?.(i.label)} onMouseLeave={() => onHot?.(null)} onFocus={() => onHot?.(i.label)} onBlur={() => onHot?.(null)}>
                  {sw}<span className="ch-leg-l">{text(i)}</span></button>
              : <>{sw}<span>{text(i)}</span></>}
          </li>);
      })}
    </ul>
  );
}

export function Donut({ slices, center, centerSub, label, empty = "Sem dados." }: { slices: Slice[]; center?: string; centerSub?: string; label: string; empty?: string }) {
  const ch = useChart();
  const { hidden, toggle } = useHidden();
  const [hot, setHot] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (!total) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const vis = slices.map((s) => (hidden.has(s.label) ? 0 : s.value));
  const vt = vis.reduce((a, b) => a + b, 0);
  const r = 60; const c = 2 * Math.PI * r; let off = 0;
  const gap = vis.filter((v) => v > 0).length > 1 ? 2 : 0;
  const tipOf = (s: Slice, v: number) => <><b>{s.label}</b>: {fmt(s.value)} <span className="ch-tip-sub">({pct(v, vt)})</span></>;
  return (
    <div ref={ch.ref} className={ch.cls} style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <svg width="150" height="150" viewBox="0 0 160 160" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--off-tint, #eef1ef)" strokeWidth="22" />
        {slices.map((s, i) => {
          const v = vis[i]; const d = vt ? (c * v) / vt : 0;
          const dash = v ? Math.max(0, d - gap) : 0;
          const el = (
            <circle key={s.label} className="ch-arc" cx="80" cy="80" r={r} fill="none" stroke={s.color}
              strokeWidth={hot === s.label ? 27 : 22} strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-off} transform="rotate(-90 80 80)"
              data-dim={hot && hot !== s.label ? 1 : undefined} style={delay(i, 110)}
              {...(v ? ch.bind(tipOf(s, v), { enter: () => setHot(s.label), leave: () => setHot(null) }) : {})} />);
          off += d; return el;
        })}
        <text pointerEvents="none" x="80" y="82" textAnchor="middle" fontSize="26" fontWeight="600" fill={CH.ink}>
          {hot && !hidden.has(hot) && !center ? fmt(vis[slices.findIndex((s) => s.label === hot)]) : center ?? <CountUp value={vt} run={ch.inView} />}
        </text>
        {(hot && !hidden.has(hot) && !center)
          ? <text pointerEvents="none" x="80" y="102" textAnchor="middle" fontSize="12" fill="#5f6e77">{pct(vis[slices.findIndex((s) => s.label === hot)], vt)}</text>
          : centerSub && <text pointerEvents="none" x="80" y="102" textAnchor="middle" fontSize="12" fill="#5f6e77">{centerSub}</text>}
      </svg>
      <div style={{ flex: 1, minWidth: 150 }}>
        <Legend column hidden={hidden} onToggle={(l) => toggle(l, slices.map((s) => s.label))} onHot={setHot}
          items={slices.map((s) => ({ label: s.label, color: s.color, value: s.value }))} />
      </div>
      {ch.tip}
    </div>
  );
}

export function HBars({ items, color = CH.steel, label, empty = "Sem dados.", labelWidth = "40%", linkHint = "Abrir" }: { items: { label: string; value: number; color?: string; href?: string }[]; color?: string; label: string; empty?: string; labelWidth?: string; linkHint?: string }) {
  const ch = useChart();
  const [hot, setHot] = useState<number | null>(null);
  if (!items.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + i.value, 0);
  const linked = items.some((i) => i.href);
  const tipOf = (i: (typeof items)[number]) => <><b>{i.label}</b>: {fmt(i.value)} <span className="ch-tip-sub">({pct(i.value, total)} do total)</span>{i.href && <><br /><span className="ch-tip-sub">Clique para {linkHint.toLowerCase()}</span></>}</>;
  const bar = (i: (typeof items)[number], k: number) => (<>
    <span className="hbar-l">{i.label}</span>
    <span style={{ background: "var(--off-tint)", borderRadius: 3, height: 14 }}>
      <span className="ch-bar ch-grow-x" style={{ display: "block", width: `${(i.value / max) * 100}%`, minWidth: i.value ? 3 : 0, height: "100%", background: i.color ?? color, borderRadius: 3, ...delay(k) }} />
    </span>
    <b style={{ textAlign: "right" }}><CountUp value={i.value} run={ch.inView} /></b>
  </>);
  const cols = `minmax(90px, ${labelWidth}) 1fr 40px${linked ? " 12px" : ""}`;
  const rowProps = (i: (typeof items)[number], k: number) => ({
    style: { gridTemplateColumns: cols }, "data-dim": hot !== null && hot !== k ? 1 : undefined,
    ...ch.bind(tipOf(i), { enter: () => setHot(k), leave: () => setHot(null) }),
  });
  if (linked) return (
    <div ref={ch.ref} className={ch.cls}><ul className="hbars-links" aria-label={label} style={{ display: "grid", gap: 2 }}>
      {items.map((i, k) => (
        <li key={i.href ?? i.label}>{i.href
          ? <Link href={i.href} className="hbar-row" aria-label={`${i.label}: ${fmt(i.value)}. ${linkHint} ${i.label}`} {...rowProps(i, k)}>{bar(i, k)}<span className="hbar-go" aria-hidden="true">›</span></Link>
          : <div className="hbar-row" {...rowProps(i, k)}>{bar(i, k)}<span /></div>}</li>))}
    </ul>{ch.tip}</div>
  );
  return (
    <div ref={ch.ref} className={ch.cls} role="img" aria-label={`${label}: ${items.map((i) => `${i.label} ${i.value}`).join(", ")}`} style={{ display: "grid", gap: 6 }}>
      {items.map((i, k) => <div key={i.label} className="hbar-row" {...rowProps(i, k)}>{bar(i, k)}</div>)}
      {ch.tip}
    </div>
  );
}

/** Barras empilhadas horizontais. `keys` define a ordem, rótulo e cor de cada parte. */
export function StackedBars({ rows, keys, label, empty = "Sem dados.", normalize }: { rows: { label: string; values: Record<string, number> }[]; keys: { key: string; label: string; color: string }[]; label: string; empty?: string; normalize?: boolean }) {
  const ch = useChart();
  const { hidden, toggle } = useHidden();
  const [hot, setHot] = useState<string | null>(null);
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const shown = keys.filter((k) => !hidden.has(k.label));
  const tot = (r: (typeof rows)[number]) => shown.reduce((s, k) => s + (r.values[k.key] ?? 0), 0);
  const max = Math.max(1, ...rows.map(tot));
  return (
    <div ref={ch.ref} className={ch.cls}>
      <div role="img" aria-label={label} style={{ display: "grid", gap: 6 }}>
        {rows.map((r, ri) => {
          const t = tot(r); const base = normalize ? Math.max(1, t) : max;
          return (
            <div key={r.label} style={{ display: "grid", gridTemplateColumns: "minmax(90px, 32%) 1fr 40px", gap: 8, alignItems: "center", fontSize: 13.5 }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.label}>{r.label}</span>
              <span style={{ display: "block", height: 16, background: "var(--off-tint)", borderRadius: 3, overflow: "hidden" }}>
                <span className="ch-grow-x" style={{ display: "flex", gap: 1, height: "100%", ...delay(ri) }}>
                  {keys.map((k) => {
                    const v = hidden.has(k.label) ? 0 : (r.values[k.key] ?? 0);
                    return <span key={k.key} className="ch-bar" data-dim={hot && hot !== k.label ? 1 : undefined}
                      style={{ width: `${(v / base) * 100}%`, background: k.color, display: v ? "block" : "none" }}
                      {...ch.bind(<><b>{r.label}</b> · {k.label}: {fmt(v)} <span className="ch-tip-sub">({pct(v, t)} da linha)</span></>, { enter: () => setHot(k.label), leave: () => setHot(null) })} />;
                  })}
                </span>
              </span>
              <b style={{ textAlign: "right" }}><CountUp value={t} run={ch.inView} /></b>
            </div>);
        })}
      </div>
      <div style={{ marginTop: 10 }}><Legend items={keys} hidden={hidden} onToggle={(l) => toggle(l, keys.map((k) => k.label))} onHot={setHot} /></div>
      {ch.tip}
    </div>
  );
}

export function LineChart({ xs, series, label, height = 200, empty = "Sem dados." }: { xs: string[]; series: { label: string; values: number[]; color: string }[]; label: string; height?: number; empty?: string }) {
  const ch = useChart();
  const { hidden, toggle } = useHidden();
  const [idx, setIdx] = useState<number | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  if (!xs.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const shown = series.filter((s) => !hidden.has(s.label));
  const W = 560; const H = height; const pl = 36; const pr = 24; const pb = 26; const pt = 10;
  const rawMax = Math.max(1, ...shown.flatMap((s) => s.values));
  const step = Math.max(1, Math.ceil(rawMax / 4)); const max = step * 4;
  const sx = (i: number) => (xs.length === 1 ? (pl + W - pr) / 2 : pl + 12 + (i * (W - pl - pr - 24)) / (xs.length - 1));
  const sy = (v: number) => pt + (H - pb - pt) * (1 - v / max);
  const every = Math.ceil(xs.length / 8);
  const half = xs.length > 1 ? (sx(1) - sx(0)) / 2 : (W - pl - pr) / 2;
  const tipAt = (i: number) => <><b>{xs[i]}</b>{shown.map((s) => <span key={s.label} style={{ display: "block" }}><span className="ch-tip-sw" style={{ background: s.color }} />{s.label}: <b>{fmt(s.values[i] ?? 0)}</b></span>)}</>;
  const showAt = (i: number, clientY?: number) => {
    setIdx(i);
    const b = svgRef.current?.getBoundingClientRect();
    if (!b) return;
    const top = Math.min(...shown.map((s) => sy(s.values[i] ?? 0)));
    ch.at(b.left + (sx(i) / W) * b.width, clientY ?? b.top + (top / H) * b.height, tipAt(i));
  };
  const leave = () => { setIdx(null); ch.hide(); };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = idx === null ? 0 : Math.min(xs.length - 1, Math.max(0, idx + (e.key === "ArrowRight" ? 1 : -1)));
    showAt(n);
  };
  const drawKey = shown.map((s) => s.label).join("|") + max;
  return (
    <div ref={ch.ref} className={ch.cls}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" tabIndex={0} className="ch-focus"
        aria-label={`${label}: ${series.map((s) => `${s.label} ${s.values.join(", ")}`).join("; ")}. Use as setas para percorrer os pontos.`}
        onKeyDown={onKey} onFocus={() => showAt(idx ?? xs.length - 1)} onBlur={leave} onMouseLeave={leave}>
        {[0, 1, 2, 3, 4].map((t) => (<g key={t}><line x1={pl} x2={W - 8} y1={sy(t * step)} y2={sy(t * step)} stroke={CH.rule} /><text className="ch-tick" x={pl - 6} y={sy(t * step) + 4} textAnchor="end" fontSize="11" fill="#5f6e77">{t * step}</text></g>))}
        {xs.map((x, i) => (i % every === 0 || i === xs.length - 1 ? <text key={i} x={sx(i)} y={H - 6} textAnchor="middle" fontSize="11" fill={idx === i ? CH.ink : "#5f6e77"} fontWeight={idx === i ? 600 : undefined}>{x}</text> : null))}
        {idx !== null && <line x1={sx(idx)} x2={sx(idx)} y1={pt} y2={H - pb} stroke="#0F2A4A" strokeOpacity="0.35" strokeDasharray="3 3" />}
        {shown.map((s) => (
          <g key={`${s.label}-${drawKey}`} data-dim={hot && hot !== s.label ? 1 : undefined} className="ch-series">
            {s.values.length > 1 && <polyline className="ch-draw" pathLength={1} points={s.values.map((v, i) => `${sx(i)},${sy(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={hot === s.label ? 3.5 : 2.5} strokeLinejoin="round" strokeLinecap="round" />}
            {s.values.map((v, i) => <circle key={i} className="ch-pop" cx={sx(i)} cy={sy(v)} r={idx === i ? 5.5 : 3.5} fill={s.color} stroke="#fff" strokeWidth={idx === i ? 2 : 0} style={delay(i, Math.max(20, 700 / Math.max(1, s.values.length)), 800)} />)}
          </g>))}
        {xs.map((_, i) => <rect key={`h${i}`} x={sx(i) - half} y={pt} width={half * 2} height={H - pb - pt} fill="transparent" onMouseMove={(e) => showAt(i, e.clientY)} />)}
      </svg>
      <div style={{ marginTop: 6 }}><Legend items={series.map((s) => ({ label: s.label, color: s.color }))} hidden={hidden} onToggle={(l) => toggle(l, series.map((s) => s.label))} onHot={setHot} /></div>
      {ch.tip}
    </div>
  );
}

/** Gantt: cada linha tem barras (início → fim) e/ou marcos (datas). Datas ISO (AAAA-MM-DD). */
export type GanttRow = { label: string; href?: string; bars?: { start: string; end: string; color: string; title?: string }[]; marks?: { date: string; color: string; title?: string }[]; tag?: string };
const toT = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function Gantt({ rows, from, to, label, today, legend, empty = "Sem itens." }: { rows: GanttRow[]; from: string; to: string; label: string; today?: string; legend?: { label: string; color: string }[]; empty?: string }) {
  const ch = useChart();
  const [hot, setHot] = useState<number | null>(null);
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const W = 1100; const lw = 300; const top = 26; const rh = 26; const H = top + rh * rows.length + 16;
  const t0 = toT(from); const t1 = Math.max(toT(to), t0 + 864e5);
  const x = (iso: string) => lw + ((Math.min(Math.max(toT(iso), t0), t1) - t0) / (t1 - t0)) * (W - lw - 10);
  const months: string[] = [];
  const d = new Date(t0); d.setUTCDate(1);
  while (d.getTime() <= t1) { months.push(d.toISOString().slice(0, 10)); d.setUTCMonth(d.getUTCMonth() + 1); }
  const showYear = months.length > 12 || months.some((m) => m.slice(0, 4) !== months[0].slice(0, 4));
  const everyM = Math.ceil(months.length / 14);
  const on = (j: number) => ({ enter: () => setHot(j), leave: () => setHot(null) });
  return (
    <div ref={ch.ref} className={ch.cls}>
      <div style={{ overflowX: "auto" }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 720, height: "auto" }} role="img" aria-label={label}>
          {hot !== null && <rect x={0} y={top + hot * rh} width={W} height={rh} rx={4} fill="#EEF4FB" />}
          {months.map((m, i) => (toT(m) >= t0 ? (
            <g key={m}><line x1={x(m)} x2={x(m)} y1={top - 6} y2={H - 14} stroke={CH.rule} />
              {i % everyM === 0 && <text x={x(m) + 4} y={14} fontSize="11.5" fill="#5f6e77">{MONTHS[Number(m.slice(5, 7)) - 1]}{showYear ? `/${m.slice(2, 4)}` : ""}</text>}</g>) : null))}
          {rows.map((r, j) => {
            const y = top + j * rh;
            const end = Math.max(0, ...(r.bars ?? []).map((b) => x(b.end)), ...(r.marks ?? []).map((m) => x(m.date) + 5));
            return (
              <g key={j} data-dim={hot !== null && hot !== j ? 1 : undefined} className="ch-series">
                <text x={0} y={y + 16} fontSize="12.5" fill={CH.ink} fontWeight={hot === j ? 600 : undefined} {...ch.bind(<b>{r.label}</b>, on(j))}>{r.label.length > 44 ? `${r.label.slice(0, 43)}…` : r.label}</text>
                {(r.bars ?? []).map((b, k) => <rect key={k} className="ch-grow-x" x={x(b.start)} y={y + 4} width={Math.max(4, x(b.end) - x(b.start))} height={16} rx={3} fill={b.color} style={delay(j, 35, 900)}
                  {...ch.bind(<><b>{r.label}</b><br /><span className="ch-tip-sub">{b.title ?? `${b.start} → ${b.end}`}{r.tag ? ` · ${r.tag}` : ""}</span></>, on(j))} />)}
                {(r.marks ?? []).map((m, k) => <circle key={`m${k}`} className="ch-pop" cx={x(m.date)} cy={y + 12} r={hot === j ? 6 : 5} fill={m.color} style={delay(j * 3 + k, 20, 900)}
                  {...ch.bind(<><b>{r.label}</b><br /><span className="ch-tip-sub">{m.title ?? m.date}</span></>, on(j))} />)}
                {r.tag && (end + 6 + r.tag.length * 6.5 <= W ? <text className="ch-fade" style={delay(j, 35, 900)} x={end + 6} y={y + 16} fontSize="11.5" fill="#4a5a64">{r.tag}</text>
                  : <text className="ch-fade" style={delay(j, 35, 900)} x={end - 6} y={y + 16} fontSize="11.5" textAnchor="end" fill="#fafaf8" fontWeight="600">{r.tag}</text>)}
              </g>);
          })}
          {today && toT(today) >= t0 && toT(today) <= t1 && <g className="ch-fade" style={delay(12)}><line x1={x(today)} x2={x(today)} y1={top - 6} y2={H - 14} stroke={CH.bad} strokeWidth="2" strokeDasharray="4 3" /><text x={x(today) + 4} y={H - 2} fontSize="11" fill={CH.bad}>hoje</text></g>}
        </svg>
      </div>
      {legend && <div style={{ marginTop: 8 }}><Legend items={legend} /></div>}
      {ch.tip}
    </div>
  );
}

const HEAT = ["#e6e9e7", "#e3ecf0", "#b9cfda", "#7fa3b5", "#2f5d74"];
export function Heatmap({ rows, cols, values, label, empty = "Sem dados." }: { rows: string[]; cols: string[]; values: number[][]; label: string; empty?: string }) {
  const ch = useChart();
  const [hot, setHot] = useState<[number, number] | null>(null);
  if (!rows.length || !cols.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  const max = Math.max(1, ...values.flat());
  const total = values.flat().reduce((a, b) => a + b, 0);
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  const lit = (i: number, j: number) => !hot || hot[0] === i || hot[1] === j;
  return (
    <div ref={ch.ref} className={ch.cls}>
      <div style={{ overflowX: "auto" }}>
        <table aria-label={label} style={{ borderCollapse: "separate", borderSpacing: 4, fontSize: 13, width: cols.length > 4 ? "100%" : "auto", minWidth: Math.min(Math.max(360, 140 + cols.length * 110), 140 + cols.length * 160) }}>
          <thead><tr><th scope="col" /> {cols.map((c, j) => <th key={c} scope="col" style={{ fontWeight: 600, color: hot?.[1] === j ? "var(--navy, #0F2A4A)" : "var(--ink-2)", padding: 4, transition: "color .2s" }}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r}><th scope="row" style={{ textAlign: "left", fontWeight: 600, color: hot?.[0] === i ? "var(--navy, #0F2A4A)" : "var(--ink-2)", paddingRight: 8, whiteSpace: "nowrap", transition: "color .2s" }}>{r}</th>
              {cols.map((c, j) => {
                const v = values[i][j]; const l = level(v);
                return <td key={c} className="ch-fade ch-cell" data-dim={lit(i, j) ? undefined : 1} data-hot={hot?.[0] === i && hot?.[1] === j ? 1 : undefined}
                  style={{ background: HEAT[l], color: l >= 4 ? "#fafaf8" : CH.ink, textAlign: "center", height: 36, borderRadius: 3, fontWeight: 600, ...delay(i * cols.length + j, 25, 800) }}
                  {...ch.bind(<><b>{r} × {c}</b>: {fmt(v)} <span className="ch-tip-sub">({pct(v, total)} do total)</span></>, { enter: () => setHot([i, j]), leave: () => setHot(null) })}>
                  {v ? <CountUp value={v} run={ch.inView} /> : "–"}</td>;
              })}</tr>))}</tbody>
        </table>
      </div>
      <div className="sub" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>Menos {HEAT.map((c) => <span key={c} aria-hidden="true" style={{ width: 22, height: 12, background: c, borderRadius: 2 }} />)} Mais</div>
      {ch.tip}
    </div>
  );
}
