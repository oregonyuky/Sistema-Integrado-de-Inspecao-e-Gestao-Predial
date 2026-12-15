import { route } from "@/server/http";
import { setActivityStatus } from "@/server/services/maintenance";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setActivityStatus(ctx, id, "INACTIVE"));
