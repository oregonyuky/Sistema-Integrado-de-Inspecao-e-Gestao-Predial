import { route, body, optBody, query } from "@/server/http";
import { getEvaluation, updateEvaluation } from "@/server/services/evaluations";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getEvaluation(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateEvaluation(ctx, id, await body(req)));
