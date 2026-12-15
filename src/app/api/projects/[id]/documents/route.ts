import { route, query } from "@/server/http";
import { invalid } from "@/server/errors";
import { MAX_ATTACHMENT_BYTES } from "@/server/storage";
import { createDocument, listDocuments } from "@/server/services/documents";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listDocuments(ctx, id, query(req)));
/** multipart/form-data: "file" (arquivo) + "meta" (JSON com os dados do documento). */
export const POST = route<{ id: string }>(
  async (req, ctx, { id }) => {
    const form = await req.formData().catch(() => null);
    if (!form) throw invalid("Envie o formulário com o arquivo.");
    let meta: unknown = {};
    try { meta = JSON.parse(String(form.get("meta") ?? "{}")); } catch { throw invalid("Dados do documento inválidos."); }
    const file = form.get("file");
    if (file instanceof File && file.size > MAX_ATTACHMENT_BYTES) throw invalid("O arquivo excede o limite de 15 MB.", { file: "Máximo de 15 MB." });
    return createDocument(ctx, id, meta, file instanceof File ? { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) } : null);
  },
  { status: 201 },
);
