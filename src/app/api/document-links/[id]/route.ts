import { route, body, optBody, query } from "@/server/http";
import { removeDocumentLink } from "@/server/services/documents";

export const DELETE = route<{ id: string }>(async (_req, ctx, { id }) => removeDocumentLink(ctx, id));
