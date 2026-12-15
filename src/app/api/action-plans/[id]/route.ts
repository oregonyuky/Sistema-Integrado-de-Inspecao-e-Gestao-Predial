import { route, body } from "@/server/http";
import { getPlan, updatePlan } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getPlan(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updatePlan(ctx, id, await body(req)));
