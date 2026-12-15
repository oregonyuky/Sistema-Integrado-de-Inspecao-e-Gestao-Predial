import { route, body, optBody, query } from "@/server/http";
import { setRequirementStatus } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => setRequirementStatus(ctx, id, await body(req)));
