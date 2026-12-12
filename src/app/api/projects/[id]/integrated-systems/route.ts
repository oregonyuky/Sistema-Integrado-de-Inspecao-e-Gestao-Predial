import { route, body, optBody, query } from "@/server/http";
import { createIntegratedSystem } from "@/server/services/tech-tree";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createIntegratedSystem(ctx, id, await body(req)), { status: 201 });
