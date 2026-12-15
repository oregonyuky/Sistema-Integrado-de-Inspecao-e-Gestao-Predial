import { route, body } from "@/server/http";
import { createReport, listReports } from "@/server/services/reports";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => listReports(ctx, id));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createReport(ctx, id, await body(req)), { status: 201 });
