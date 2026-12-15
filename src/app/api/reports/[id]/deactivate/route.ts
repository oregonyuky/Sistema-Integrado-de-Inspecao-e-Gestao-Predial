import { route } from "@/server/http";
import { setReportStatus } from "@/server/services/reports";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setReportStatus(ctx, id, "INACTIVE"));
