import { route } from "@/server/http";
import { portalActions } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => portalActions(ctx, id));
