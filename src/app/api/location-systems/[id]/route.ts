import { route, body, optBody, query } from "@/server/http";
import { updateLocationSystem } from "@/server/services/tech-tree";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateLocationSystem(ctx, id, await body(req)));
