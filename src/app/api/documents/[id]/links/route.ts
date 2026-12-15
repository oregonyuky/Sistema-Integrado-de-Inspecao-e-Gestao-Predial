import { route, body, optBody, query } from "@/server/http";
import { addDocumentLink } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addDocumentLink(ctx, id, await body(req)), { status: 201 });
