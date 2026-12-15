import { route, body, optBody, query } from "@/server/http";
import { getDocument, updateDocument } from "@/server/services/documents";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getDocument(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateDocument(ctx, id, await body(req)));
