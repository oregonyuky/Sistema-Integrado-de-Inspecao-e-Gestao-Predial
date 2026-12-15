import { route } from "@/server/http";
import { maintenanceOptions } from "@/server/services/maintenance";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => maintenanceOptions(ctx, id));
