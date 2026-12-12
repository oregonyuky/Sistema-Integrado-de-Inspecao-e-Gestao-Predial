import { route, body, optBody, query } from "@/server/http";
import { updateIntegratedSystem } from "@/server/services/tech-tree";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateIntegratedSystem(ctx, id, await body(req)));
