import { route, query } from "@/server/http";
import { listOccurrences } from "@/server/services/occurrences";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listOccurrences(ctx, id, query(req)));
