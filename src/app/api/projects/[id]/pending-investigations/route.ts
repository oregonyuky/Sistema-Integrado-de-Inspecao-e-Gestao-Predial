import { route } from "@/server/http";
import { pendingInvestigations } from "@/server/services/occurrences";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => pendingInvestigations(ctx, id));
