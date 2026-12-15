import { route, body, optBody, query } from "@/server/http";
import { listRequirements, createRequirement } from "@/server/services/documents";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listRequirements(ctx, id, query(req)));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createRequirement(ctx, id, await body(req)), { status: 201 });
