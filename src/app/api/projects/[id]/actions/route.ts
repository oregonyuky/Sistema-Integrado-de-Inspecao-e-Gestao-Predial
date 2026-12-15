import { route, query } from "@/server/http";
import { listActions } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listActions(ctx, id, query(req)));
