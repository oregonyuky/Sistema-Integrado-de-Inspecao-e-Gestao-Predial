import { route, body, optBody, query } from "@/server/http";
import { addLocationSystem } from "@/server/services/tech-tree";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addLocationSystem(ctx, id, await body(req)), { status: 201 });
