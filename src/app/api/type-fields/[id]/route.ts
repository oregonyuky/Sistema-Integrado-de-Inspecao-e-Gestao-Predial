import { route, body, optBody, query } from "@/server/http";
import { updateTypeField } from "@/server/services/component-tech";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateTypeField(ctx, id, await body(req)));
