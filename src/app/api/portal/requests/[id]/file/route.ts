import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { requestFile } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => {
  const f = await requestFile(ctx, id);
  return new NextResponse(new Uint8Array(f.data), { headers: { "Content-Type": f.mimeType, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.fileName)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store" } });
});
