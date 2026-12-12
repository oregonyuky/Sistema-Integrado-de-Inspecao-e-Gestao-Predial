import { route, body, optBody, query } from "@/server/http";
import { setIntegratedSystemStatus } from "@/server/services/tech-tree";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setIntegratedSystemStatus(ctx, id, "INACTIVE"));
