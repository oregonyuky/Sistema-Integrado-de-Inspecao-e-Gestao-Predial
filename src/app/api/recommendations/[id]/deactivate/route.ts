import { route } from "@/server/http";
import { setRecommendationStatus } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setRecommendationStatus(ctx, id, "INACTIVE"));
