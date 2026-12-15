import { route, query } from "@/server/http";
import { listRecords } from "@/server/services/campaigns";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listRecords(ctx, id, query(req)));
