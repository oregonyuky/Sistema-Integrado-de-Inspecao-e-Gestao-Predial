import { route, body, optBody, query } from "@/server/http";
import { updateRequirement } from "@/server/services/documents";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateRequirement(ctx, id, await body(req)));
