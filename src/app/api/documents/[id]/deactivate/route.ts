import { route, body, optBody, query } from "@/server/http";
import { setDocumentStatus } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setDocumentStatus(ctx, id, "INACTIVE"));
