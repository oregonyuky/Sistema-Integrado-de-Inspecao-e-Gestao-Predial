import { route, body } from "@/server/http";
import { getMaintenancePlan, updateMaintenancePlan } from "@/server/services/maintenance";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getMaintenancePlan(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateMaintenancePlan(ctx, id, await body(req)));
