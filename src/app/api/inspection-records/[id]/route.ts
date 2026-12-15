import { route } from "@/server/http";
import { getRecord } from "@/server/services/campaigns";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getRecord(ctx, id));
