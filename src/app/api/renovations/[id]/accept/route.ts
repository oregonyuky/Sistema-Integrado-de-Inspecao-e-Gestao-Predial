import { route, body } from "@/server/http";
import { acceptRenovation } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => acceptRenovation(ctx, id, await body(req)));
