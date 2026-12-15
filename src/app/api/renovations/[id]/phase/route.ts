import { route, body } from "@/server/http";
import { setRenovationPhase } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => setRenovationPhase(ctx, id, await body(req)));
