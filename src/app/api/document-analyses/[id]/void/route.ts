import { route, body, optBody, query } from "@/server/http";
import { voidAnalysis } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => voidAnalysis(ctx, id, await body(req)));
