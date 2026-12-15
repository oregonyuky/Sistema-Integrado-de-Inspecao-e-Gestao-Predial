import { NextResponse } from "next/server";
import { route, query } from "@/server/http";
import { exportRevision } from "@/server/services/reports";

export const runtime = "nodejs";

/** RF-101: PDF ou DOCX da revisão (?format=pdf|docx). */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => {
  const f = await exportRevision(ctx, id, query(req).format ?? "pdf");
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": `${query(req).inline === "1" && f.mime === "application/pdf" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
