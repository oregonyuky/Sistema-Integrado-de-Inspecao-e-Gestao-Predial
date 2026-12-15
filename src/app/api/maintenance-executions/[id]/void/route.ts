import { route, body } from "@/server/http";
import { voidExecution } from "@/server/services/maintenance";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => voidExecution(ctx, id, await body(req)));
