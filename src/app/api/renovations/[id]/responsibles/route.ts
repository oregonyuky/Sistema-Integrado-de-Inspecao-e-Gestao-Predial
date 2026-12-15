import { route, body } from "@/server/http";
import { addRenovationResponsible } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addRenovationResponsible(ctx, id, await body(req)));
