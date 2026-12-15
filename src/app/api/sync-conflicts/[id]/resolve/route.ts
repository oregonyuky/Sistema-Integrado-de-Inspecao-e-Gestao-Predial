import { route, body } from "@/server/http";
import { resolveConflict } from "@/server/services/field-sync";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => resolveConflict(ctx, id, await body(req)));
