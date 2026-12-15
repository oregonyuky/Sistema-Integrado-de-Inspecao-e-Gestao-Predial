import { route, body } from "@/server/http";
import { updateRecommendation } from "@/server/services/occurrences";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateRecommendation(ctx, id, await body(req)));
