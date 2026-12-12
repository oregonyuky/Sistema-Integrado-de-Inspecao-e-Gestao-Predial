import { route, body, optBody, query } from "@/server/http";
import { excludeCriterion, includeCriterion } from "@/server/services/component-tech";

export const POST = route<{ id: string; criterionId: string }>(async (req, ctx, { id, criterionId }) => excludeCriterion(ctx, id, criterionId, await optBody(req)));
export const DELETE = route<{ id: string; criterionId: string }>(async (_req, ctx, { id, criterionId }) => includeCriterion(ctx, id, criterionId));
