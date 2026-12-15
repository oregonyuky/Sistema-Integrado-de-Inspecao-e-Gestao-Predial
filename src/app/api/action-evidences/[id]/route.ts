import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { getEvidenceFile } from "@/server/services/actions";

/** Arquivo da evidência: exige sessão e confere a organização. Imagens e PDF abrem no navegador; o resto é baixado. */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => {
  const f = await getEvidenceFile(ctx, id);
  const inline = /^(image\/(png|jpeg|webp)|application\/pdf)$/.test(f.mimeType);
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
});
