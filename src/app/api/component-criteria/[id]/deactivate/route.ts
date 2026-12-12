import { route, body, optBody, query } from "@/server/http";
import { setOwnCriterionStatus } from "@/server/services/component-tech";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setOwnCriterionStatus(ctx, id, "INACTIVE"));
