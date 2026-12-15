import { route } from "@/server/http";
import { syncLog } from "@/server/services/campaigns";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => syncLog(ctx, id));
