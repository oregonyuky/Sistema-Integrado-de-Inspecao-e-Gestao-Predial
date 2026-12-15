import { route, body } from "@/server/http";
import { createRecommendation } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createRecommendation(ctx, id, await body(req)), { status: 201 });
