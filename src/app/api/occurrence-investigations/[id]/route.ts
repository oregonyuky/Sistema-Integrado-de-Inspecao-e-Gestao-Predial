import { route, body } from "@/server/http";
import { updateInvestigation } from "@/server/services/occurrences";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateInvestigation(ctx, id, await body(req)));
