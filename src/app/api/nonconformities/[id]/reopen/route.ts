import { route } from "@/server/http";
import { resolveNonConformity } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => resolveNonConformity(ctx, id, null, true));
