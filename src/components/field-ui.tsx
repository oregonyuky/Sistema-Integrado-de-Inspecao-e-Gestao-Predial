"use client";
import { coverageLabels, type Coverage } from "@/lib/field";

export const fdt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");

/** RF-051: barra de cobertura com pendentes, vistoriados, parciais, inacessíveis e não aplicáveis. */
export function CoverageBar({ by, total, legend = true }: { by: Record<Coverage, number>; total: number; legend?: boolean }) {
  const order: Coverage[] = ["COMPLETE", "PARTIAL", "NOT_APPLICABLE", "INACCESSIBLE", "PENDING"];
  const label = order.map((k) => `${coverageLabels[k]}: ${by[k] ?? 0}`).join(", ");
  return (
    <div>
      <div className="covbar" role="img" aria-label={`Cobertura da vistoria — ${label}`}>
        {total > 0 && order.filter((k) => k !== "PENDING").map((k) => (by[k] ? <span key={k} className={`cov-${k}`} style={{ width: `${(100 * by[k]) / total}%` }} /> : null))}
      </div>
      {legend && <div className="covlegend">{order.map((k) => <span key={k}><i className={`cov-${k}`} />{coverageLabels[k]} <b>{by[k] ?? 0}</b></span>)}</div>}
    </div>
  );
}

/** RF-052/RF-053: quem registrou e quando (servidor e, se diferente, a hora no aparelho). */
export function Who({ label = "Registrado", w }: { label?: string; w: { by: string | null; at: string; deviceAt?: string | null } }) {
  return <span className="who">{label} por {w.by ?? "—"} em {fdt(w.at)}{w.deviceAt && Math.abs(Date.parse(w.deviceAt) - Date.parse(w.at)) > 60_000 ? ` (no aparelho: ${fdt(w.deviceAt)})` : ""}</span>;
}
