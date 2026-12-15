import { route } from "@/server/http";
import { getReport } from "@/server/services/reports";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getReport(ctx, id));
