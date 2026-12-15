import { route, body } from "@/server/http";
import { updateNonConformity } from "@/server/services/occurrences";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateNonConformity(ctx, id, await body(req)));
