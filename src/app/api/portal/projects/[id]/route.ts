import { route } from "@/server/http";
import { portalDashboard } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => portalDashboard(ctx, id));
