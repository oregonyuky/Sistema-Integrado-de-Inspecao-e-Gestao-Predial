import { route, body } from "@/server/http";
import { createInvestigation } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createInvestigation(ctx, id, await body(req)), { status: 201 });
