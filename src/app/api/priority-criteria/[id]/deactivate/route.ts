import { route } from "@/server/http";
import { setPriorityCriterionStatus } from "@/server/services/priorities";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setPriorityCriterionStatus(ctx, id, "INACTIVE"));
