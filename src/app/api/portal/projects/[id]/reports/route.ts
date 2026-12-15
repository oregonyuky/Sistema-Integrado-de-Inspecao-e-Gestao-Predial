import { route } from "@/server/http";
import { portalReports } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => portalReports(ctx, id));
