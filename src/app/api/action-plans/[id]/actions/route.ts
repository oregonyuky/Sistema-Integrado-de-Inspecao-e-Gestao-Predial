import { route, body } from "@/server/http";
import { createAction } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createAction(ctx, id, await body(req)), { status: 201 });
