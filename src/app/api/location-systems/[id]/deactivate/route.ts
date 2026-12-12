import { route, body, optBody, query } from "@/server/http";
import { setLocationSystemStatus } from "@/server/services/tech-tree";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setLocationSystemStatus(ctx, id, "INACTIVE"));
