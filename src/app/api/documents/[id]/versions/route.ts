import { route } from "@/server/http";
import { invalid } from "@/server/errors";
import { MAX_ATTACHMENT_BYTES } from "@/server/storage";
import { addDocumentVersion } from "@/server/services/documents";

/** multipart/form-data: "file" + "changeNote" (o que mudou). */
export const POST = route<{ id: string }>(
  async (req, ctx, { id }) => {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (file instanceof File && file.size > MAX_ATTACHMENT_BYTES) throw invalid("O arquivo excede o limite de 15 MB.", { file: "Máximo de 15 MB." });
    const note = form?.get("changeNote");
    return addDocumentVersion(ctx, id, file instanceof File ? { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) } : null, typeof note === "string" ? note : null);
  },
  { status: 201 },
);
