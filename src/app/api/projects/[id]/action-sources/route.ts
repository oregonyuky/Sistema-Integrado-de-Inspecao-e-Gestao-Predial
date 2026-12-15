import { route } from "@/server/http";
import { planSources } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => planSources(ctx, id));
