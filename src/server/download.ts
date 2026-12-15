import { NextResponse } from "next/server";

/** Resposta de download (anexo) sem cache. */
export function download(f: { data: Buffer; name: string; mime: string }) {
  return new NextResponse(new Uint8Array(f.data), {
    headers: { "Content-Type": f.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "Cache-Control": "private, no-store" },
  });
}
