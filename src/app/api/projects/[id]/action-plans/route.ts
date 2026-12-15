import { route, body, query } from "@/server/http";
import { createPlan, listPlans } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listPlans(ctx, id, query(req).status === "ALL"));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createPlan(ctx, id, await body(req)), { status: 201 });
