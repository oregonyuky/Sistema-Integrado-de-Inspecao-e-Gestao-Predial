import { route } from "@/server/http";
import { invalid } from "@/server/errors";
import { createRequest, listRequests } from "@/server/services/portal";
import { MAX_ATTACHMENT_BYTES } from "@/server/storage";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => listRequests(ctx, id));
/** RF-148: solicitação do cliente (multipart: title, description, locationText, file opcional). */
export const POST = route<{ id: string }>(
  async (req, ctx, { id }) => {
    const form = await req.formData().catch(() => null);
    if (!form) throw invalid("Envie o formulário da solicitação.");
    const file = form.get("file");
    if (file instanceof File && file.size > MAX_ATTACHMENT_BYTES) throw invalid("O arquivo excede o limite de 15 MB.");
    const f = file instanceof File && file.size > 0 ? { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) } : null;
    return createRequest(ctx, id, { title: form.get("title") ?? "", description: form.get("description") ?? "", locationText: form.get("locationText") || null }, f);
  },
  { status: 201 },
);
