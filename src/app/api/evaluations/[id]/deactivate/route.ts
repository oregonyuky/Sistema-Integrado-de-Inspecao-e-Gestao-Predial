import { route, body, optBody, query } from "@/server/http";
import { setEvaluationStatus } from "@/server/services/evaluations";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setEvaluationStatus(ctx, id, "INACTIVE"));
