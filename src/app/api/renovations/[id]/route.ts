import { route, body } from "@/server/http";
import { getRenovation, updateRenovation } from "@/server/services/renovations";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getRenovation(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateRenovation(ctx, id, await body(req)));
