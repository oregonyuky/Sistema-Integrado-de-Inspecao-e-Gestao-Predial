import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { getMaintenanceEvidenceFile } from "@/server/services/maintenance";

/** Arquivo da comprovação: exige sessão e confere a organização. */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => {
  const f = await getMaintenanceEvidenceFile(ctx, id);
  const inline = /^(image\/(png|jpeg|webp)|application\/pdf)$/.test(f.mimeType);
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mimeType, "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store",
    },
  });
});
