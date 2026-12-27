import { route } from "@/server/http";
import { portalMaintenance } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => portalMaintenance(ctx, id));
