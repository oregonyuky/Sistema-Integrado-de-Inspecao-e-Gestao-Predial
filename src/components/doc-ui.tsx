"use client";
import { validityBadge, validityLabels } from "@/lib/labels";

export type Validity = { state: keyof typeof validityLabels; daysLeft: number | null };
export const fdate = (d: string | null) => (d ? new Date(d.slice(0, 10) + "T00:00:00").toLocaleDateString("pt-BR") : "");
export const fsize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1).replace(".", ",")} MB`);

/** RF-028: situação de validade (texto + cor; a cor nunca é o único sinal). */
export function ValidityBadge({ v, expiry = null }: { v: Validity; expiry?: string | null }) {
  const extra = v.state === "EXPIRING" && v.daysLeft !== null ? ` (${v.daysLeft} dia${v.daysLeft === 1 ? "" : "s"})` : v.state === "EXPIRED" && v.daysLeft !== null ? ` há ${-v.daysLeft} dia${v.daysLeft === -1 ? "" : "s"}` : "";
  return <span><span className={`badge ${validityBadge[v.state]}`}>{validityLabels[v.state]}{extra}</span>{expiry && <div className="sub muted">até {fdate(expiry)}</div>}</span>;
}
