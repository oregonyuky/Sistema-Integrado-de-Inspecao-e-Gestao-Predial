import { route, body } from "@/server/http";
import { newRevision } from "@/server/services/reports";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => newRevision(ctx, id, await body(req)), { status: 201 });
