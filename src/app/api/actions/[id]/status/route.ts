import { route, body } from "@/server/http";
import { setActionStatus } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => setActionStatus(ctx, id, await body(req)));
