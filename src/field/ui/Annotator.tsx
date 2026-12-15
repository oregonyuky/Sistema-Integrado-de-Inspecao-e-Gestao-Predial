"use client";
import { useEffect, useRef, useState } from "react";

/** RF-039: marcações sobre a foto. Gera uma imagem nova + o desenho em coordenadas relativas; a foto original não é tocada. */
export type Shape =
  | { t: "arrow" | "line" | "rect" | "ellipse"; x1: number; y1: number; x2: number; y2: number; color: string }
  | { t: "pen"; pts: [number, number][]; color: string }
  | { t: "text"; x: number; y: number; text: string; color: string };
type Tool = "arrow" | "ellipse" | "rect" | "pen" | "text";
const TOOLS: [Tool, string][] = [["arrow", "Seta"], ["ellipse", "Círculo"], ["rect", "Retângulo"], ["pen", "Traço livre"], ["text", "Texto"]];
const COLORS: [string, string][] = [["#e5372b", "Vermelho"], ["#f5c400", "Amarelo"], ["#ffffff", "Branco"]];
const MAX = 2560;

function draw(ctx: CanvasRenderingContext2D, img: HTMLImageElement, shapes: Shape[], w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const lw = Math.max(3, Math.round(Math.max(w, h) / 250));
  ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const s of shapes) {
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = lw;
    if (s.t === "pen") { ctx.beginPath(); s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h))); ctx.stroke(); continue; }
    if (s.t === "text") { ctx.font = `600 ${lw * 7}px sans-serif`; ctx.fillText(s.text, s.x * w, s.y * h); continue; }
    const [x1, y1, x2, y2] = [s.x1 * w, s.y1 * h, s.x2 * w, s.y2 * h];
    ctx.beginPath();
    if (s.t === "rect") ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    else if (s.t === "ellipse") { ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2 || 1, Math.abs(y2 - y1) / 2 || 1, 0, 0, Math.PI * 2); ctx.stroke(); }
    else {
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (s.t === "arrow") {
        const a = Math.atan2(y2 - y1, x2 - x1), L = lw * 5;
        ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - L * Math.cos(a - 0.45), y2 - L * Math.sin(a - 0.45)); ctx.lineTo(x2 - L * Math.cos(a + 0.45), y2 - L * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.shadowBlur = 0;
}

export function Annotator({ src, initial, onCancel, onSave }: { src: string; initial?: Shape[]; onCancel: () => void; onSave: (blob: Blob, shapes: Shape[]) => Promise<void> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [err, setErr] = useState("");
  const [shapes, setShapes] = useState<Shape[]>(initial ?? []);
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState(COLORS[0][0]);
  const [busy, setBusy] = useState(false);
  const drag = useRef<Shape | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setErr("Não foi possível abrir a foto (sem conexão e sem cópia no aparelho?).");
    i.src = src;
  }, [src]);
  const size = () => {
    if (!img) return { w: 1, h: 1 };
    const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    return { w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k) };
  };
  useEffect(() => {
    const c = canvas.current; if (!c || !img) return;
    const { w, h } = size(); c.width = w; c.height = h;
    draw(c.getContext("2d")!, img, drag.current ? [...shapes, drag.current] : shapes, w, h);
  });

  const pt = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const down = (e: React.PointerEvent) => {
    const [x, y] = pt(e);
    if (tool === "text") {
      const text = window.prompt("Texto da marcação:")?.trim();
      if (text) setShapes((s) => [...s, { t: "text", x, y, text: text.slice(0, 80), color }]);
      return;
    }
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = tool === "pen" ? { t: "pen", pts: [[x, y]], color } : { t: tool, x1: x, y1: y, x2: x, y2: y, color };
    force((n) => n + 1);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const [x, y] = pt(e);
    if (d.t === "pen") d.pts.push([Number(x.toFixed(4)), Number(y.toFixed(4))]);
    else if (d.t !== "text") { d.x2 = x; d.y2 = y; }
    force((n) => n + 1);
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (d && (d.t === "pen" ? d.pts.length > 1 : d.t !== "text" && (Math.abs(d.x2 - d.x1) > 0.005 || Math.abs(d.y2 - d.y1) > 0.005))) setShapes((s) => [...s, d]);
    else force((n) => n + 1);
  };
  async function save() {
    const c = canvas.current; if (!c || !img || !shapes.length) return;
    setBusy(true);
    const { w, h } = size(); draw(c.getContext("2d")!, img, shapes, w, h);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9));
    if (!blob) { setErr("Não foi possível gerar a imagem anotada."); setBusy(false); return; }
    await onSave(blob, shapes);
  }
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Anotar foto">
      <div className="bar">
        {TOOLS.map(([k, l]) => <button key={k} type="button" aria-pressed={tool === k} onClick={() => setTool(k)}>{l}</button>)}
        {COLORS.map(([k, l]) => <button key={k} type="button" aria-pressed={color === k} onClick={() => setColor(k)} aria-label={`Cor ${l}`}><span style={{ display: "inline-block", width: 16, height: 16, borderRadius: 3, background: k, verticalAlign: -3 }} /></button>)}
        <button type="button" disabled={!shapes.length} onClick={() => setShapes((s) => s.slice(0, -1))}>Desfazer</button>
      </div>
      <div className="stage">{err ? <p style={{ padding: 20 }}>{err}</p> : !img ? <p>Abrindo foto…</p> :
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Área de desenho sobre a foto" />}</div>
      <div className="bar" style={{ justifyContent: "space-between" }}>
        <span style={{ fontSize: "0.8rem", color: "#b9c6cc" }}>A foto original fica guardada sem alteração.</span>
        <span style={{ display: "flex", gap: 6 }}><button type="button" onClick={onCancel}>Cancelar</button><button type="button" disabled={busy || !shapes.length} onClick={save} style={{ background: "#2f6a4c", borderColor: "#2f6a4c" }}>{busy ? "Salvando…" : "Salvar marcações"}</button></span>
      </div>
    </div>
  );
}
