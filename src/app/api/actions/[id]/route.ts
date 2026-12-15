import { route, body } from "@/server/http";
import { getAction, updateAction } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getAction(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateAction(ctx, id, await body(req)));
