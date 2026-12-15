import { route } from "@/server/http";
import { invalid } from "@/server/errors";
import { MAX_ATTACHMENT_BYTES } from "@/server/storage";
import { syncFile } from "@/server/services/field-sync";

/** RF-050: um arquivo por vez (foto, anotação ou áudio). multipart/form-data: "op" (JSON) + "file". */
export const POST = route<{ id: string }>(async (req, ctx, { id }) => {
  const form = await req.formData().catch(() => null);
  if (!form) throw invalid("Envie o formulário com o arquivo.");
  let op: unknown;
  try { op = JSON.parse(String(form.get("op") ?? "")); } catch { throw invalid("Operação inválida."); }
  const file = form.get("file");
  if (file instanceof File && file.size > MAX_ATTACHMENT_BYTES) throw invalid("O arquivo excede o limite de 15 MB.");
  return syncFile(ctx, id, op, file instanceof File ? { data: Buffer.from(await file.arrayBuffer()) } : null);
});
