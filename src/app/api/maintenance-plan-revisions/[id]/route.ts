import { route } from "@/server/http";
import { getPlanRevision } from "@/server/services/maintenance";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getPlanRevision(ctx, id));
