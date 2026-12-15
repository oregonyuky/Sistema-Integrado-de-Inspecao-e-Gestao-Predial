import { route } from "@/server/http";
import { setMaintenancePlanStatus } from "@/server/services/maintenance";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setMaintenancePlanStatus(ctx, id, "INACTIVE"));
