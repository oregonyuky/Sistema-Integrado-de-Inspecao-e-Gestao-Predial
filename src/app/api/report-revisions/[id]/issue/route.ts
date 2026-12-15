import { route } from "@/server/http";
import { issueRevision } from "@/server/services/reports";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => issueRevision(ctx, id));
