import { route, body, optBody, query } from "@/server/http";
import { componentInspectionForm, createOwnCriterion } from "@/server/services/component-tech";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => componentInspectionForm(ctx, id));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createOwnCriterion(ctx, id, await body(req)), { status: 201 });
