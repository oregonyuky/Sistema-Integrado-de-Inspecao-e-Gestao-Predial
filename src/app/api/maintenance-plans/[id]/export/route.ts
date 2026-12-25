import { NextResponse } from "next/server";
import { route, query } from "@/server/http";
import { exportMaintenancePlan } from "@/server/services/maintenance";

export const runtime = "nodejs";

/** Programa de Manutenção Predial do plano em PDF ou DOCX (?format=pdf|docx). */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => {
  const f = await exportMaintenancePlan(ctx, id, query(req).format ?? "pdf");
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": `${query(req).inline === "1" && f.mime === "application/pdf" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
