import { route, query } from "@/server/http";
import { invalid } from "@/server/errors";
import { addPhoto, listPhotos } from "@/server/services/component-tech";
import { MAX_ATTACHMENT_BYTES } from "@/server/storage";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listPhotos(ctx, id, query(req).status === "ALL"));
export const POST = route<{ id: string }>(
  async (req, ctx, { id }) => {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw invalid("Selecione uma imagem.");
    if (file.size > MAX_ATTACHMENT_BYTES) throw invalid("A imagem excede o limite de 15 MB.");
    const caption = form?.get("caption");
    return addPhoto(ctx, id, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) }, typeof caption === "string" ? caption : null);
  },
  { status: 201 },
);
