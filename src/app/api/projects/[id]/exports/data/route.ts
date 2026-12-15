import { route, query } from "@/server/http";
import { download } from "@/server/download";
import { exportData } from "@/server/services/exports";

export const runtime = "nodejs";
/** RF-164: dados estruturados autorizados (JSON). ?download=1 entrega como arquivo. */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => {
  const d = await exportData(ctx, id);
  if (query(req).download !== "1") return d;
  const p = d.project as { code: string };
  return download({ data: Buffer.from(JSON.stringify(d, null, 2), "utf8"), name: `siigp-${p.code}.json`, mime: "application/json; charset=utf-8" });
});
