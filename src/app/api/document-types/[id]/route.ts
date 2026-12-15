import { route, body, optBody, query } from "@/server/http";
import { updateDocumentType } from "@/server/services/documents";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateDocumentType(ctx, id, await body(req)));
