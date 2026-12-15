import { route, body } from "@/server/http";
import { savePriorityCriterion } from "@/server/services/priorities";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => savePriorityCriterion(ctx, id, await body(req)));
