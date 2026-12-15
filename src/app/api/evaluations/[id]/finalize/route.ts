import { route, body, optBody, query } from "@/server/http";
import { finalizeEvaluation } from "@/server/services/evaluations";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => finalizeEvaluation(ctx, id));
