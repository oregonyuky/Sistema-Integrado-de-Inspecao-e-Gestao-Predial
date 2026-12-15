import { route, body } from "@/server/http";
import { recordExecution } from "@/server/services/maintenance";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => recordExecution(ctx, id, await body(req)), { status: 201 });
