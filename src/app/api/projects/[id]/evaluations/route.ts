import { route, body, optBody, query } from "@/server/http";
import { listEvaluations, createEvaluation } from "@/server/services/evaluations";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listEvaluations(ctx, id, query(req)));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createEvaluation(ctx, id, await body(req)), { status: 201 });
