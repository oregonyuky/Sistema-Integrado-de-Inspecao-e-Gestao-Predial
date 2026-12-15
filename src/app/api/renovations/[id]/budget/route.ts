import { route, body } from "@/server/http";
import { saveBudgetItem } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => saveBudgetItem(ctx, id, null, await body(req)));
