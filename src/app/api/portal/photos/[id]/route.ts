import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { portalPhoto } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => {
  const f = await portalPhoto(ctx, id);
  return new NextResponse(new Uint8Array(f.data), { headers: { "Content-Type": f.mimeType, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
});
