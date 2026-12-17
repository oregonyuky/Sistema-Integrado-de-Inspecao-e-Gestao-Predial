import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { storageIsPersistent } from "@/server/storage";

/**
 * Verificação de saúde usada pela hospedagem (Railway: Healthcheck Path = /api/health).
 * Pública e sem dados: 200 quando o app e o banco respondem, 503 caso contrário.
 * "anexos" diz se as fotos e documentos ficam num disco permanente (volume) ou temporário.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const anexos = storageIsPersistent() ? "permanente" : "temporario";
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", anexos }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "erro", detalhe: "banco de dados indisponível", anexos }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
