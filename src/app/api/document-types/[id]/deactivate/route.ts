import { route, body, optBody, query } from "@/server/http";
import { setDocumentTypeStatus } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setDocumentTypeStatus(ctx, id, "INACTIVE"));
