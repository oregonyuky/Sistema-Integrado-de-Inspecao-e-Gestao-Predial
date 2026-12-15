import { route, body } from "@/server/http";
import { addProgress } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addProgress(ctx, id, await body(req)), { status: 201 });
