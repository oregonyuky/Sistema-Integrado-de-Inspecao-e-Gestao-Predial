import { route, body } from "@/server/http";
import { adminUpdateUser } from "@/server/services/occurrences";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => adminUpdateUser(ctx, id, await body(req)));
