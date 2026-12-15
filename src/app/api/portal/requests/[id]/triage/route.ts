import { route, body } from "@/server/http";
import { triageRequest } from "@/server/services/portal";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => triageRequest(ctx, id, await body(req)));
