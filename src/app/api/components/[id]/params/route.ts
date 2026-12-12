import { route, body, optBody, query } from "@/server/http";
import { updateComponentParams } from "@/server/services/component-tech";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateComponentParams(ctx, id, await body(req)));
