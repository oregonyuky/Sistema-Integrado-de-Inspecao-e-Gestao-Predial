import { route } from "@/server/http";
import { reportOptions } from "@/server/services/reports";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => reportOptions(ctx, id));
