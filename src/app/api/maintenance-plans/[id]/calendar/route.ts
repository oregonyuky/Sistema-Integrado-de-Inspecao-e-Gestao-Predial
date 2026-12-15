import { route, query } from "@/server/http";
import { maintenanceCalendar } from "@/server/services/maintenance";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => maintenanceCalendar(ctx, id, query(req)));
