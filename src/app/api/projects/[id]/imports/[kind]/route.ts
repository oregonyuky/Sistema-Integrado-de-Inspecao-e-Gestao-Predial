import { route, query } from "@/server/http";
import { invalid } from "@/server/errors";
import { importFile } from "@/server/services/imports";

export const runtime = "nodejs";
/** RF-167: importação (multipart com "file"). ?mode=check só confere; ?mode=apply grava as linhas válidas. */
export const POST = route<{ id: string; kind: string }>(async (req, ctx, { id, kind }) => {
  const form = await req.formData().catch(() => null);
  if (!form) throw invalid("Envie o arquivo.");
  const file = form.get("file");
  if (file instanceof File && file.size > 15 * 1024 * 1024) throw invalid("O arquivo excede o limite de 15 MB.");
  const f = file instanceof File && file.size > 0 ? { name: file.name, data: Buffer.from(await file.arrayBuffer()) } : null;
  return importFile(ctx, id, kind, query(req).mode ?? "check", f);
});
