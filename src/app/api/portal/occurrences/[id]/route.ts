import { route } from "@/server/http";
import { portalOccurrence } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => portalOccurrence(ctx, id));
