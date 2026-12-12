import { route, body, optBody, query } from "@/server/http";
import { updateOwnCriterion } from "@/server/services/component-tech";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateOwnCriterion(ctx, id, await body(req)));
