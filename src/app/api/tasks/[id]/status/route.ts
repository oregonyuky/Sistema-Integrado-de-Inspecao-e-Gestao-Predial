import { route, body } from "@/server/http";
import { setTaskStatus } from "@/server/services/users";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => setTaskStatus(ctx, id, await body(req)));
