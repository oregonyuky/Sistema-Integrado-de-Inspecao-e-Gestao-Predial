import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { getVersionFile } from "@/server/services/documents";

/** Download protegido de uma versão do documento (exige sessão e confere a organização). */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => {
  const f = await getVersionFile(ctx, id);
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
