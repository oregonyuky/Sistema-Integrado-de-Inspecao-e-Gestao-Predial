import { route, query } from "@/server/http";
import { portalOccurrences } from "@/server/services/portal";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => portalOccurrences(ctx, id, query(req)));
