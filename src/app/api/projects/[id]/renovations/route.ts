import { route, body } from "@/server/http";
import { createRenovation, listRenovations } from "@/server/services/renovations";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => listRenovations(ctx, id));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createRenovation(ctx, id, await body(req)), { status: 201 });
