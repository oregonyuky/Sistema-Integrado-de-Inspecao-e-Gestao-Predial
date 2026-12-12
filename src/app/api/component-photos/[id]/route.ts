import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { getPhotoFile } from "@/server/services/component-tech";

/** Imagem protegida: exige sessão e confere a organização. Exibida inline (somente PNG/JPG/WEBP). */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => {
  const f = await getPhotoFile(ctx, id);
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
});
