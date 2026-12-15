import { route, body, optBody, query } from "@/server/http";
import { applyDefaultChecklist } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => applyDefaultChecklist(ctx, id));
