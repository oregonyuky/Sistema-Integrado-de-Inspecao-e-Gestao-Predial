import { route, body } from "@/server/http";
import { reviewAction } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => reviewAction(ctx, id, await body(req)));
