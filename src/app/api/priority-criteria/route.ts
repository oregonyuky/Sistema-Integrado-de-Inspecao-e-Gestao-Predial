import { route, body, query } from "@/server/http";
import { listPriorityCriteria, savePriorityCriterion } from "@/server/services/priorities";

export const GET = route(async (req, ctx) => listPriorityCriteria(ctx, query(req).status === "ALL"));
export const POST = route(async (req, ctx) => savePriorityCriterion(ctx, null, await body(req)), { status: 201 });
