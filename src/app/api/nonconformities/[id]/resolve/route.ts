import { route, body } from "@/server/http";
import { resolveNonConformity } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => resolveNonConformity(ctx, id, await body(req)));
