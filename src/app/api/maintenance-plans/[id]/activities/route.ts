import { route, body } from "@/server/http";
import { createActivity } from "@/server/services/maintenance";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createActivity(ctx, id, await body(req)), { status: 201 });
