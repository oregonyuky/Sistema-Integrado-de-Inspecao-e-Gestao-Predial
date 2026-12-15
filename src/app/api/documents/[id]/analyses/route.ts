import { route, body, optBody, query } from "@/server/http";
import { addAnalysis } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addAnalysis(ctx, id, await body(req)), { status: 201 });
