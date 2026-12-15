import { route, body } from "@/server/http";
import { createMaintenancePlan, listMaintenancePlans } from "@/server/services/maintenance";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => listMaintenancePlans(ctx, id));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createMaintenancePlan(ctx, id, await body(req)), { status: 201 });
