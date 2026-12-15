import { route, body } from "@/server/http";
import { updateInstrument } from "@/server/services/campaigns";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateInstrument(ctx, id, await body(req)));
