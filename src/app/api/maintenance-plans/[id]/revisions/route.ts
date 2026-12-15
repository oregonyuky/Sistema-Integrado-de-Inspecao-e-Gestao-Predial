import { route, body } from "@/server/http";
import { publishRevision } from "@/server/services/maintenance";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => publishRevision(ctx, id, await body(req)), { status: 201 });
