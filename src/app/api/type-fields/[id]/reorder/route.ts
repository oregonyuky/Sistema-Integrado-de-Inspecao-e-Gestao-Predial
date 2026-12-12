import { route, body, optBody, query } from "@/server/http";
import { reorderTypeField } from "@/server/services/component-tech";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => reorderTypeField(ctx, id, await body(req)));
