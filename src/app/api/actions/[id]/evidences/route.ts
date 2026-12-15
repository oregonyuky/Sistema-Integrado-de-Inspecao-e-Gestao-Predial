import { route } from "@/server/http";
import { invalid } from "@/server/errors";
import { addEvidence } from "@/server/services/actions";
import { MAX_ATTACHMENT_BYTES } from "@/server/storage";

/** RF-132: evidência da execução (descrição obrigatória e arquivo opcional), enviada como multipart/form-data. */
export const POST = route<{ id: string }>(
  async (req, ctx, { id }) => {
    const form = await req.formData().catch(() => null);
    if (!form) throw invalid("Envie o formulário da evidência.");
    const file = form.get("file");
    if (file instanceof File && file.size > MAX_ATTACHMENT_BYTES) throw invalid("O arquivo excede o limite de 15 MB.");
    const f = file instanceof File && file.size > 0 ? { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) } : null;
    return addEvidence(ctx, id, form.get("description"), f);
  },
  { status: 201 },
);
