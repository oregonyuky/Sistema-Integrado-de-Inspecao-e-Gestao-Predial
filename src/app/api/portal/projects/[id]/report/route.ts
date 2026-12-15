import { NextResponse } from "next/server";
import { route, query } from "@/server/http";
import { managementReport } from "@/server/services/portal";

export const runtime = "nodejs";
/** RF-150: relatório gerencial (?format=pdf|docx) só com dados publicados. */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => {
  const f = await managementReport(ctx, id, query(req).format ?? "pdf");
  return new NextResponse(new Uint8Array(f.data), { headers: { "Content-Type": f.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "Cache-Control": "private, no-store" } });
});
