import { route } from "@/server/http";
import { revisionContent } from "@/server/services/reports";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => revisionContent(ctx, id));
