import { route, body, optBody, query } from "@/server/http";
import { updateOption } from "@/server/services/options";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateOption(ctx, id, await body(req)));
