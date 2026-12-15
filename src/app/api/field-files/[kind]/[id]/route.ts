import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { getFieldFile } from "@/server/services/field-sync";

/** Foto original, anotação ou áudio de campo. Exige sessão e confere a organização. O tipo foi conferido pelo conteúdo no envio. */
export const GET = route<{ kind: string; id: string }>(async (_req, ctx, { kind, id }) => {
  const f = await getFieldFile(ctx, kind, id);
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Cache-Control": "private, max-age=86400",
    },
  });
});
